import { ChainId } from "@frankencoin/zchf";
import { ShareAsset } from "../../lib/onchain/assets";
import { useExit } from "../Exits/ExitContext";
import SharesExit from "../Exits/SharesExit";
import AssetTable, { Cell, TokenCell } from "./AssetTable";
import { amount, NOT_READABLE, timeTo, toNumber, until, zchf } from "./format";

const NAMES: Record<ShareAsset["symbol"], string> = {
	FPS: "Pool Shares",
	WFPS: "Wrapped Pool Shares",
	FCS: "Frankencoin Shares",
};

const averagePrice = ({ balance, proceeds }: ShareAsset) =>
	balance === undefined || proceeds === undefined ? undefined : balance > 0n ? (proceeds * 10n ** 18n) / balance : 0n;

/** Why shares cannot be sold now */
function shareNote({ symbol, canRedeem, canUnwrap, redeemableFrom }: ShareAsset, now: number) {
	if (canRedeem !== false) return undefined;
	if (symbol !== "FCS") return redeemableFrom ? `${symbol} cannot be sold yet, ${until(redeemableFrom, now)}.` : undefined;
	if (canUnwrap === undefined) return "FCS cannot be sold at the moment.";
	return canUnwrap
		? "FCS cannot be sold at the moment, only unwrapped to FPS."
		: "FCS cannot be sold at the moment, and yours cannot be unwrapped to FPS yet.";
}

export default function SharesTable({ chainId, shares, now }: { chainId: ChainId; shares: ShareAsset[]; now: number }) {
	const exit = useExit();

	return (
		<AssetTable
			rows={shares}
			rowKey={(s) => s.symbol}
			defaultTab="Proceeds"
			action={exit && ((s) => <SharesExit share={s} />)}
			note={(s) => shareNote(s, now)}
			columns={[
				{
					header: "Balance",
					subHeader: "Type",
					sortBy: (s) => toNumber(s.balance),
					cell: (s) => (
						<TokenCell
							chainId={chainId}
							symbol={s.symbol}
							address={s.token}
							value={amount(s.balance, 18, s.symbol)}
							sub={NAMES[s.symbol]}
						/>
					),
				},
				{
					header: "Proceeds",
					subHeader: "Per Share",
					sortBy: (s) => toNumber(s.proceeds),
					cell: (s) => <Cell value={zchf(s.proceeds)} sub={zchf(averagePrice(s))} />,
				},
				{
					header: "State",
					subHeader: "",
					sortBy: (s) => (s.canRedeem === undefined ? undefined : s.canRedeem ? 0 : 1),
					cell: (s) => <ShareState share={s} now={now} />,
				},
			]}
		/>
	);
}

function ShareState({ share, now }: { share: ShareAsset; now: number }) {
	const { symbol, canRedeem, canUnwrap, redeemableFrom } = share;
	if (canRedeem === undefined) return <Cell value={NOT_READABLE} />;
	if (canRedeem) return <Cell value="Redeemable" />;
	if (symbol === "FCS") {
		const sub = canUnwrap === undefined ? NOT_READABLE : canUnwrap ? "can be unwrapped to FPS" : "cannot be unwrapped yet";
		return <Cell value="Redemption Closed" sub={sub} isWarning />;
	}
	const time = redeemableFrom === undefined ? NOT_READABLE : timeTo("can be sold", redeemableFrom, now);
	// The holding period of WFPS is that of the wrapper contract. The wrapped FPS can be taken out at any time.
	return <Cell value="Holding Period" sub={symbol === "WFPS" ? <>{time}, can be unwrapped to FPS</> : time} isWarning />;
}
