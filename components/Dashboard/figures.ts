import { formatDate } from "@utils";
import { Assets, PositionAsset, SavingsAsset } from "../../lib/onchain/assets";
import { collateralValue, positionState } from "../Assets/positionState";
import { until } from "../Assets/format";
import { isKnownToken } from "../../lib/onchain/knownTokens";

/** undefined if a part could not be read, so that a total is never too low without a hint */
const sum = (values: (bigint | undefined)[]) =>
	values.reduce<bigint | undefined>((a, b) => (a === undefined || b === undefined ? undefined : a + b), 0n);

const above = (a: bigint | undefined, b: bigint | undefined) => (a === undefined || b === undefined ? undefined : a > b ? a - b : 0n);

export const countAssets = (a: Assets) =>
	a.positions.length +
	a.savings.length +
	(a.vault ? 1 : 0) +
	a.shares.length +
	a.amplified.length +
	a.challenges.length +
	a.pendingReturns.length;

export const isLocked = (s: SavingsAsset, now: number) => s.lockedUntil !== undefined && s.lockedUntil > now;

/** ZCHF that can be taken out right now, without repaying anything */
export const availableNow = (a: Assets, now: number) =>
	sum([
		...a.savings.filter((s) => !isLocked(s, now) && !s.isBlocked).flatMap((s) => [s.saved, s.interest]),
		...(a.vault ? [a.vault.value] : []),
		...a.shares.filter((s) => s.canRedeem !== false).map((s) => (s.canRedeem ? s.proceeds : undefined)),
	]);

/** ZCHF the wallet needs to take out everything that has debt */
export const totalToRepay = (a: Assets) =>
	sum([...a.positions.map((p) => p.repayAmount), ...a.amplified.map((x) => above(x.borrowed, x.zchfAmount))]);

export const savingsValue = (a: Assets) => sum([...a.savings.flatMap((s) => [s.saved, s.interest]), ...(a.vault ? [a.vault.value] : [])]);

export const sharesValue = (a: Assets) => sum(a.shares.map((s) => s.proceeds));

/**
 * The owner sets the price, so a worthless token could be "worth" anything. Left out are unknown tokens, and prices that
 * Frankencoin has not accepted: those of new requests, and of closed positions, which may have been denied.
 * Returns null if no price is left to count with.
 */
export function collateralTotal(a: Assets, now: number) {
	const counted = a.positions.filter((p) => !p.closed && !(p.start! > now) && (!p.collateral || isKnownToken(p.collateral.address)));
	return counted.length > 0 ? sum(counted.map(collateralValue)) : null;
}

export interface Notice {
	text: string;
	isUrgent?: boolean;
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** What the user should know before looking at the tables: what cannot wait, and what is blocked until when. */
export function notices(a: Assets, now: number): Notice[] {
	const found: Notice[] = [];
	const inState = (...labels: string[]) => a.positions.filter((p) => labels.includes(positionState(p, now).label));
	const first = (list: PositionAsset[], key: "expiration" | "cooldown") => Math.min(...list.map((p) => p[key]!));

	const expired = inState("Expired");
	const forSale = expired.filter((p) => p.collateralBalance !== 0n && positionState(p, now).isForSale);
	if (forSale.length > 0)
		found.push({
			text: `${count(
				forSale.length,
				"position has",
				"positions have"
			)} expired. Anyone can buy the collateral, at a price that falls over time. Take care of this first.`,
			isUrgent: true,
		});
	if (expired.length > forSale.length)
		found.push({
			text: `${count(expired.length - forSale.length, "older position has", "older positions have")} expired.`,
			isUrgent: true,
		});

	const challenged = inState("Challenged");
	if (challenged.length > 0)
		found.push({
			text: `${count(
				challenged.length,
				"position is",
				"positions are"
			)} being challenged. The collateral is locked until that has ended.`,
			isUrgent: true,
		});

	const expiring = inState("Expiring Soon");
	if (expiring.length > 0)
		found.push({
			text: `${count(expiring.length, "position expires", "positions expire")} soon, the first one on ${formatDate(
				first(expiring, "expiration")
			)}.`,
			isUrgent: true,
		});

	const unreadable = inState("Not readable");
	if (unreadable.length > 0)
		found.push({
			text: `${count(unreadable.length, "position", "positions")} could not be read completely. Refresh to try again.`,
			isUrgent: true,
		});

	const cooling = a.positions.filter((p) => !p.closed && p.cooldown !== undefined && p.cooldown > now);
	if (cooling.length > 0)
		found.push({
			text: `${count(cooling.length, "position is", "positions are")} in a cooldown period, ${
				cooling.length > 1 ? "the first one " : ""
			}${until(first(cooling, "cooldown"), now)}.`,
		});

	for (const s of a.savings) {
		if (s.isBlocked)
			found.push({
				text: "The savings module on this network has no permission to pay out interest, so it refuses withdrawals. Only Frankencoin can change that.",
				isUrgent: true,
			});
		else if (isLocked(s, now)) found.push({ text: `Savings are locked, ${until(s.lockedUntil!, now)}.` });
	}

	const cancellable = a.challenges.filter((c) => c.cancellableUntil !== undefined && c.cancellableUntil > now);
	if (cancellable.length > 0)
		found.push({
			text: `${count(cancellable.length, "challenge", "challenges")} of yours can still be cancelled, ${until(
				Math.min(...cancellable.map((c) => c.cancellableUntil!)),
				now
			)}.`,
		});
	if (a.pendingReturns.length > 0) found.push({ text: "Collateral from an ended challenge is waiting to be claimed." });
	return found;
}
