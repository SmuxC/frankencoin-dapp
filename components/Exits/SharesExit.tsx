import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import TokenInput from "@components/Input/TokenInput";
import { useSources } from "@hooks";
import { ShareAsset } from "../../lib/onchain/assets";
import { ExitError, sellShares, shareProceeds, unwrapShares } from "../../lib/onchain/exits";
import { until, zchf } from "../Assets/format";
import { useExit } from "./ExitContext";
import ExitDialog, { ExitButton, Line } from "./ExitDialog";

export default function SharesExit({ share }: { share: ShareAsset }) {
	const canUnwrap = share.symbol === "WFPS" || !!share.canUnwrap;
	return (
		<ExitButton
			label={share.canRedeem ? "Sell" : "Unwrap"}
			disabled={share.balance === undefined}
			isBlocked={!share.canRedeem && !canUnwrap}
		>
			{(close) => <SharesDialog share={share} onClose={close} />}
		</ExitButton>
	);
}

/** The value, once it has not changed for a moment. */
function useSettled<T>(value: T, delayMs = 500): T {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), delayMs);
		return () => clearTimeout(timer);
	}, [value, delayMs]);
	return settled;
}

interface Reason {
	/** in short, for the button */
	problem: string;
	blocked: string;
}

function sellBlocked({ symbol, canRedeem, redeemableFrom }: ShareAsset, now: number): Reason | undefined {
	if (canRedeem) return undefined;
	if (canRedeem === undefined)
		return { problem: "Not readable", blocked: "It could not be read whether these shares can be sold. Refresh the list." };
	if (symbol === "FCS") return { problem: "Redemption closed", blocked: "FCS cannot be redeemed at the moment." };
	return {
		problem: redeemableFrom ? `Locked, ${until(redeemableFrom, now)}` : "Cannot be sold yet",
		blocked: "Shares can be sold after a holding period of 90 days.",
	};
}

function SharesDialog({ share, onClose }: { share: ShareAsset; onClose: () => void }) {
	const { chainId, account, now } = useExit()!;
	const sources = useSources(chainId);
	const { symbol, balance, canRedeem, canUnwrap } = share;
	const [isUnwrapping, setIsUnwrapping] = useState(symbol !== "FPS" && !canRedeem);
	const [input, setInput] = useState(balance!.toString());
	const amount = BigInt(input || 0);
	const isTooMuch = amount > balance!;

	// The price depends on the amount, so it is read once per amount.
	const settled = useSettled(amount);
	const { data: proceeds, error } = useQuery({
		queryKey: ["proceeds", chainId, symbol, settled.toString(), now],
		enabled: !isUnwrapping && !!canRedeem && settled > 0n && settled <= balance!,
		staleTime: Infinity,
		retry: false,
		networkMode: "always",
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		queryFn: async () => shareProceeds(symbol, settled, chainId, await sources()),
	});
	const isKnown = settled === amount && proceeds !== undefined;

	const reason: Reason | undefined = !isUnwrapping
		? sellBlocked(share, now)
		: symbol === "FCS" && !canUnwrap
		? {
				problem: "Cannot be unwrapped yet",
				blocked: "FCS can be unwrapped once you have held them for longer than the average holder. This is not the case yet.",
		  }
		: undefined;

	return (
		<ExitDialog
			key={String(isUnwrapping)}
			title={isUnwrapping ? `Unwrap ${symbol}` : `Sell ${symbol}`}
			label={isUnwrapping ? "Unwrap to FPS" : "Sell for ZCHF"}
			success={isUnwrapping ? `${symbol} unwrapped` : `${symbol} sold`}
			onClose={onClose}
			blocked={reason?.blocked}
			problem={reason?.problem ?? (isTooMuch ? "You do not have that much" : undefined)}
			disabled={amount === 0n || (!isUnwrapping && !isKnown)}
			prepare={async (current) => {
				if (isUnwrapping && symbol !== "FPS") return unwrapShares(symbol, amount);
				const latest = await shareProceeds(symbol, amount, chainId, current);
				if (latest < (proceeds! * 99n) / 100n)
					throw new ExitError("The price has fallen since. Close this window and refresh the list.");
				return sellShares(symbol, account, amount, proceeds!);
			}}
		>
			{symbol !== "FPS" && (
				<div className="grid grid-cols-2 gap-1 rounded-lg bg-card-body-primary p-1">
					{[false, true].map((unwrap) => (
						<button
							key={String(unwrap)}
							type="button"
							aria-pressed={unwrap === isUnwrapping}
							className={`rounded-lg px-1 py-2 font-semibold max-md:text-sm ${
								unwrap === isUnwrapping ? "bg-white shadow-sm" : "text-text-secondary hover:text-text-primary"
							}`}
							onClick={() => setIsUnwrapping(unwrap)}
						>
							{unwrap ? "Unwrap to FPS" : "Sell for ZCHF"}
						</button>
					))}
				</div>
			)}
			<TokenInput
				label={isUnwrapping ? "Shares to unwrap" : "Shares to sell"}
				symbol={symbol}
				value={input}
				onChange={setInput}
				max={balance}
				limit={balance}
				limitLabel="Available:"
			/>
			{isUnwrapping ? (
				<>
					<Line label="You receive">{isTooMuch ? "-" : `the same number of FPS`}</Line>
					{!reason && (
						<div className="text-sm text-text-warning">
							FPS can only be sold after a holding period of 90 days, which starts again for the FPS you receive. If you
							already have FPS, their holding period becomes longer as well.
						</div>
					)}
				</>
			) : (
				!reason && <Line label="You receive">{isKnown ? zchf(proceeds) : error ? "Not readable" : isTooMuch ? "-" : "..."}</Line>
			)}
		</ExitDialog>
	);
}
