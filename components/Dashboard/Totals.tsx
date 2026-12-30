import { ReactNode } from "react";
import { Assets } from "../../lib/onchain/assets";
import { zchf } from "../Assets/format";
import { availableNow, collateralTotal, savingsValue, sharesValue, totalToRepay } from "./figures";

function Total({ label, value }: { label: string; value: ReactNode }) {
	return (
		<div className="flex flex-col items-center gap-1 rounded-lg bg-top-card/80 px-2 py-6 text-center md:w-[310px] max-md:last:odd:col-span-2">
			<div className="font-bold text-top-text">{label}</div>
			<div className="text-xl font-bold md:text-2xl">{value}</div>
		</div>
	);
}

/**
 * What can be taken out now, what is locked, and what it takes to unlock it, for one network. Without debt, there is
 * nothing to unlock, so the savings and shares are shown instead.
 */
export default function Totals({ assets, now }: { assets?: Assets; now: number }) {
	const hasPositions = !assets || assets.positions.length > 0;
	const hasDebt = hasPositions || assets.amplified.length > 0;
	const hasSavings = !!assets && (assets.savings.length > 0 || !!assets.vault);
	const hasShares = !!assets && assets.shares.length > 0;
	const debt = assets && totalToRepay(assets);
	const collateral = assets && collateralTotal(assets, now);

	return (
		<div className="grid grid-cols-2 justify-center gap-4 md:flex md:gap-5">
			{(hasDebt || (!hasSavings && !hasShares)) && (
				<Total label="Withdrawable" value={assets ? zchf(availableNow(assets, now)) : "–"} />
			)}
			{!hasDebt && hasSavings && <Total label="Savings" value={zchf(savingsValue(assets))} />}
			{!hasDebt && hasShares && <Total label="Shares" value={zchf(sharesValue(assets))} />}
			{hasPositions && (
				// Without debt, nothing has to be repaid to get it.
				<Total
					label={debt === 0n ? "Collateral" : "Locked Collateral"}
					value={!assets || collateral === null ? "–" : zchf(collateral)}
				/>
			)}
			{hasDebt && <Total label="To Repay" value={assets ? zchf(debt) : "–"} />}
			{!hasPositions && <Total label="In the Wallet" value={zchf(assets.zchf)} />}
		</div>
	);
}
