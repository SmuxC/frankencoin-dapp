import { useEffect, useState } from "react";
import { Connector, useConnect, useConnection, useConnectors, useDisconnect } from "wagmi";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCaretDown, faWallet } from "@fortawesome/free-solid-svg-icons";
import { shortenAddress } from "@utils";
import { CONFIG, getWalletConnect } from "../app.config";
import AppButton from "./AppButton";
import AppDialog from "./AppDialog";
import Dropdown, { DropdownItem } from "./Dropdown";
import PairingLink from "./PairingLink";

export default function WalletConnect() {
	const [isOpen, setIsOpen] = useState(false);
	const [isPairing, setIsPairing] = useState(false);
	const { address } = useConnection();
	const { mutate: disconnect } = useDisconnect();

	if (address) {
		return (
			<Dropdown
				ariaLabel={`Wallet ${address}`}
				buttonClass="flex h-10 items-center gap-2 rounded-lg bg-top-card px-3 font-medium text-white hover:bg-top-hover"
				label={
					<>
						{shortenAddress(address)}
						<FontAwesomeIcon icon={faCaretDown} className="h-3 w-3" />
					</>
				}
			>
				{(close) => (
					<>
						<DropdownItem
							onClick={() => {
								navigator.clipboard?.writeText(address);
								close();
							}}
						>
							Copy address
						</DropdownItem>
						<DropdownItem onClick={() => disconnect({})}>Disconnect</DropdownItem>
					</>
				)}
			</Dropdown>
		);
	}

	const close = () => {
		setIsOpen(false);
		setIsPairing(false);
	};

	return (
		<>
			<AppButton className="h-10" width="w-auto" onClick={() => setIsOpen(true)}>
				Connect Wallet
			</AppButton>
			<AppDialog title={isPairing ? "WalletConnect" : "Connect Wallet"} isOpen={isOpen} onClose={close} isNarrow>
				{isPairing ? <Pairing onConnected={close} /> : <WalletList onConnected={close} onPairing={() => setIsPairing(true)} />}
			</AppDialog>
		</>
	);
}

/** Connects through WalletConnect. Closing the dialog does not stop it, the wallet can still accept. */
function Pairing({ onConnected }: { onConnected: () => void }) {
	const { mutate: connect, error } = useConnect();
	const [uri, setUri] = useState<string>();
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		let isCurrent = true;
		const connector = getWalletConnect();
		const handleMessage = ({ type, data }: { type: string; data?: unknown }) => {
			if (type === "display_uri") setUri(data as string);
		};
		connector.emitter.on("message", handleMessage);
		// React mounts twice during development, which would ask for two links
		const timer = setTimeout(() => connect({ connector }, { onSuccess: () => isCurrent && onConnected() }));
		return () => {
			isCurrent = false;
			clearTimeout(timer);
			connector.emitter.off("message", handleMessage);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [attempt]);

	if (error) {
		const isExpired = /expired/i.test(error.message);
		return (
			<>
				<div className="break-words text-sm text-text-warning">
					{isExpired ? "The link has expired." : `WalletConnect did not work: ${error.message.split("\n")[0]}`}
				</div>
				<AppButton
					onClick={() => {
						setUri(undefined);
						setAttempt(attempt + 1);
					}}
				>
					Try again
				</AppButton>
			</>
		);
	}
	return <PairingLink uri={uri} />;
}

function WalletList({ onConnected, onPairing }: { onConnected: () => void; onPairing: () => void }) {
	const connectors = useConnectors();
	const { mutate: connect, isPending, error, reset } = useConnect();

	const isFramed = window.self !== window.top;
	const announced = connectors.filter((c) => c.type === "injected" && c.id !== "injected");
	const hasUnannounced = announced.length === 0 && "ethereum" in window;
	const wallets = [...announced, ...connectors.filter((c) => (c.id === "injected" && hasUnannounced) || (c.id === "safe" && isFramed))];

	const handleConnect = (connector: Connector) => {
		reset();
		connect({ connector }, { onSuccess: onConnected });
	};

	return (
		<div className="-mx-3 -mb-2">
			{wallets.map((c) => (
				<WalletRow
					key={c.uid}
					icon={c.icon}
					name={c.id === "injected" ? "Browser wallet" : c.name}
					disabled={isPending}
					onClick={() => handleConnect(c)}
				/>
			))}
			{wallets.length === 0 && (
				<div className="px-3 py-2 text-sm text-text-secondary">
					No browser wallet found. Install one, or open this page in the browser of your wallet app.
				</div>
			)}
			{CONFIG.walletConnectId && (
				<WalletRow icon="/icons/wallet-connect.svg" name="WalletConnect" disabled={isPending} onClick={onPairing} />
			)}
			{isPending && <div className="px-3 py-2 text-sm text-text-secondary">Confirm the connection in your wallet.</div>}
			{error && <div className="break-words px-3 py-2 text-sm text-text-warning">{error.message.split("\n")[0]}</div>}
		</div>
	);
}

interface WalletRowProps {
	/** wallets without one get a general icon */
	icon?: string;
	name: string;
	disabled?: boolean;
	onClick: () => void;
}

export function WalletRow({ icon, name, disabled, onClick }: WalletRowProps) {
	return (
		<DropdownItem isLight disabled={disabled} onClick={onClick}>
			{icon ? (
				<picture className="flex-shrink-0">
					<img src={icon.trim()} alt="" className="h-6 w-6 object-contain" />
				</picture>
			) : (
				<span className="flex h-6 w-6 flex-shrink-0 items-center justify-center">
					<FontAwesomeIcon icon={faWallet} className="h-5 w-5 text-text-secondary" />
				</span>
			)}
			<span className="min-w-0 flex-1 break-words font-semibold">{name}</span>
		</DropdownItem>
	);
}
