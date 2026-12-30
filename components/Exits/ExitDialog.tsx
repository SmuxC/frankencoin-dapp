import { ReactNode, useEffect, useRef, useState } from "react";
import { Hash } from "viem";
import { sendTransaction } from "@wagmi/core";
import { toast } from "react-toastify";
import AppButton from "@components/AppButton";
import AppButtonSecondary from "@components/AppButtonSecondary";
import AppDialog from "@components/AppDialog";
import GuardSupportedChain from "@components/Guards/GuardSupportedChain";
import { TxToast } from "@components/TxToast";
import { useSources } from "@hooks";
import { getChain, shortenHash, transactionLink } from "@utils";
import { WAGMI_CONFIG } from "../../app.config";
import { Call, ExitError, RefusedError } from "../../lib/onchain/exits";
import { RpcSource } from "../../lib/onchain/rpc";
import { contractStartBlock, gasLimit, isTokenRefusing, Payout, simulate, waitForResult } from "../../lib/onchain/send";
import { useExit } from "./ExitContext";

type Step = "idle" | "checking" | "signing" | "waiting";

const LABELS: Record<Step, string | undefined> = {
	idle: undefined,
	checking: "Checking...",
	signing: "Confirm in your wallet...",
	waiting: "Waiting for confirmation...",
};

function errorText(e: any): string {
	if (e instanceof ExitError) return e.message;
	const message = String(e?.shortMessage ?? e?.message ?? "Unknown error").split("\n")[0];
	if (/expired/i.test(message)) return "No answer from the wallet. Check there that nothing is waiting before you try again.";
	return /reject|denied/i.test(message) ? "Cancelled in the wallet." : message;
}

interface Props {
	title: string;
	/** text of the button that sends the transaction */
	label: string;
	/** what the toast says when it is done */
	success: string;
	onClose: () => void;
	/** Reads what is needed and returns the transaction. An ExitError is shown to the user. */
	prepare: (sources: RpcSource[]) => Promise<Call>;
	/** explains why it is not possible at the moment, `problem` says it in short */
	blocked?: string;
	disabled?: boolean;
	/** what is wrong with the input, or a short reason why it is not possible now. Shown in the button. */
	problem?: string;
	/** token that is paid out, to find out if it is the one that refuses */
	payout?: Payout;
	children?: ReactNode;
}

/** Every withdrawal goes through here: read again, simulate, sign, wait, and then refresh the list. */
export default function ExitDialog({ title, label, success, onClose, prepare, blocked, disabled, problem, payout, children }: Props) {
	const { chainId, account, refresh } = useExit()!;
	const sources = useSources(chainId);
	const [step, setStep] = useState<Step>("idle");
	const [error, setErrorText] = useState("");
	const isOpen = useRef(true);
	useEffect(() => {
		isOpen.current = true;
		return () => void (isOpen.current = false);
	}, []);
	// The dialog disappears if the wallet changes its network meanwhile. The result must not get lost with it.
	const setError = (text: string) => (isOpen.current || !text ? setErrorText(text) : void toast.error(`${title}: ${text}`));
	const [hash, setHash] = useState<Hash>();
	const [isContract, setIsContract] = useState(false);

	const handleClick = async () => {
		setError("");
		try {
			setStep("checking");
			const current = await sources();
			const call = await prepare(current);
			await simulate(call, account, chainId, current).catch(async (e) => {
				if (payout && e instanceof RefusedError && (await isTokenRefusing(payout, account, chainId, current))) {
					throw new ExitError("The token itself refuses this transfer. This is not caused by Frankencoin or this app.");
				}
				throw e;
			});
			const startBlock = await contractStartBlock(account, chainId, current);
			setIsContract(startBlock !== undefined);
			const gas = startBlock === undefined ? await gasLimit(call, account, chainId, current) : undefined;

			setStep("signing");
			const sent = await sendTransaction(WAGMI_CONFIG, { ...call, account, chainId: chainId as number, gas });
			setHash(sent);

			setStep("waiting");
			const result = await waitForResult(sent, account, chainId, current, startBlock);
			if (!result) {
				// Sending it again could withdraw twice, so the button stays disabled.
				return setError("There is no confirmation yet. Follow the transaction in your wallet, then refresh the list.");
			}
			refresh();
			if (result.status === "reverted") {
				setHash(undefined);
				setStep("idle");
				return setError("The transaction failed. Nothing was withdrawn.");
			}
			toast.success(<TxToast title={success} chainId={chainId} rows={[{ title: "Transaction: ", hash: result.hash }]} />);
			onClose();
		} catch (e) {
			setError(errorText(e));
			setStep("idle");
		}
	};

	return (
		<AppDialog title={title} isOpen onClose={onClose} preventClose={step === "checking" || step === "signing"}>
			{children}
			{blocked && <div className="text-sm text-text-secondary">{blocked}</div>}
			{(blocked || problem) && step === "idle" ? (
				// before asking to switch the network, which would not help
				<AppButton disabled>{problem ?? "Not possible at the moment"}</AppButton>
			) : (
				<GuardSupportedChain chainId={chainId}>
					<AppButton disabled={disabled} isLoading={step !== "idle" && !(hash && error)} onClick={() => !hash && handleClick()}>
						{LABELS[step] ?? label}
					</AppButton>
				</GuardSupportedChain>
			)}
			{hash && isContract && !error && (
				<div className="text-sm text-text-secondary">
					The transaction is in your Safe. It is confirmed here once enough owners have signed and it was executed. You can close
					this window, but keep the page open to see the result.
				</div>
			)}
			{/* a Safe may have answered with a hash of its own, which no explorer knows */}
			{hash && !isContract && (
				<a
					className="text-sm text-text-active underline"
					href={transactionLink(getChain(chainId).blockExplorers?.default.url, hash)}
					target="_blank"
					rel="noreferrer"
				>
					Transaction {shortenHash(hash)}
				</a>
			)}
			{error && <div className="break-words text-text-warning">{error}</div>}
		</AppDialog>
	);
}

interface ExitButtonProps {
	label?: string;
	disabled?: boolean;
	/** nothing can be withdrawn at the moment, the dialog says why */
	isBlocked?: boolean;
	/** the dialog */
	children: (close: () => void) => ReactNode;
}

/** Button for a table row that opens a dialog. */
export function ExitButton({ label = "Withdraw", disabled, isBlocked, children }: ExitButtonProps) {
	const [isOpen, setIsOpen] = useState(false);
	return (
		<>
			{isBlocked && !disabled ? (
				<AppButtonSecondary className="h-10 !px-2 text-sm" onClick={() => setIsOpen(true)}>
					Details
				</AppButtonSecondary>
			) : (
				<AppButton className="h-10 !px-2 text-sm" disabled={disabled} onClick={() => setIsOpen(true)}>
					{label}
				</AppButton>
			)}
			{isOpen && children(() => setIsOpen(false))}
		</>
	);
}

/** One line of a summary: what it is, and how much. */
export function Line({ label, children, isWarning }: { label: string; children: ReactNode; isWarning?: boolean }) {
	return (
		<div className="flex justify-between gap-4">
			<span className="text-text-secondary">{label}</span>
			<span className={`text-right ${isWarning ? "font-bold text-text-warning" : "text-text-primary"}`}>{children}</span>
		</div>
	);
}
