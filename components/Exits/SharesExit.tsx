import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import AppButtonSecondary from "@components/AppButtonSecondary";
import TokenInput from "@components/Input/TokenInput";
import { useSources } from "@hooks";
import { ShareAsset } from "../../lib/onchain/assets";
import { ExitError, sellShares, shareProceeds, unwrapShares } from "../../lib/onchain/exits";
import { until, zchf } from "../Assets/format";
import { useExit } from "./ExitContext";
import ExitDialog, { ExitButton, Line } from "./ExitDialog";

export default function SharesExit({ share }: { share: ShareAsset }) {
	return <ExitButton disabled={share.balance === undefined}>{(close) => <SharesDialog share={share} onClose={close} />}</ExitButton>;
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

function sellBlocked({ symbol, canRedeem, redeemableFrom }: ShareAsset, now: number): string | undefined {
	if (canRedeem) return undefined;
	if (canRedeem === undefined) return "It could not be read whether these shares can be sold. Refresh the list.";
	if (symbol === "FCS") return "FCS cannot be redeemed at the moment.";
	return `Shares can be sold after a holding period of 90 days${redeemableFrom ? `, here ${until(redeemableFrom, now)}` : ""}.`;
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

	const blocked = !isUnwrapping
		? sellBlocked(share, now)
		: symbol === "FCS" && !canUnwrap
		? "FCS can be unwrapped once you have held them for longer than the average holder. This is not the case yet."
		: undefined;

	return (
		<ExitDialog
			key={String(isUnwrapping)}
			title={isUnwrapping ? `Unwrap ${symbol}` : `Sell ${symbol}`}
			label={isUnwrapping ? "Unwrap to FPS" : "Sell for ZCHF"}
			success={isUnwrapping ? `${symbol} unwrapped` : `${symbol} sold`}
			onClose={onClose}
			blocked={blocked}
			disabled={amount === 0n || isTooMuch || (!isUnwrapping && !isKnown)}
			prepare={async (current) => {
				if (isUnwrapping && symbol !== "FPS") return unwrapShares(symbol, amount);
				const latest = await shareProceeds(symbol, amount, chainId, current);
				if (latest < (proceeds! * 99n) / 100n)
					throw new ExitError("The price has fallen since. Close this window and refresh the list.");
				return sellShares(symbol, account, amount, proceeds!);
			}}
		>
			{symbol !== "FPS" && (
				<div className="grid grid-cols-2 gap-3">
					<AppButtonSecondary active={!isUnwrapping} onClick={() => setIsUnwrapping(false)}>
						Sell for ZCHF
					</AppButtonSecondary>
					<AppButtonSecondary active={isUnwrapping} onClick={() => setIsUnwrapping(true)}>
						Unwrap to FPS
					</AppButtonSecondary>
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
				error={isTooMuch ? "You do not have that much." : undefined}
			/>
			{isUnwrapping ? (
				<>
					<Line label="You receive">{isTooMuch ? "-" : `the same number of FPS`}</Line>
					<div className="text-sm text-text-warning">
						FPS can only be sold after a holding period of 90 days, which starts again for the FPS you receive. If you already
						have FPS, their holding period becomes longer as well.
					</div>
				</>
			) : (
				!blocked && <Line label="You receive">{isKnown ? zchf(proceeds) : error ? "Not readable" : isTooMuch ? "-" : "..."}</Line>
			)}
		</ExitDialog>
	);
}
