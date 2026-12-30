import { formatDate } from "@utils";
import { PositionAsset } from "../../lib/onchain/assets";
import { timeTo } from "./format";

const SOON = 7 * 86400;

/** ZCHF at the liquidation price, which the owner sets. The app has no market prices. */
export const collateralValue = (p: PositionAsset) =>
	p.collateralBalance === undefined || p.price === undefined ? undefined : (p.collateralBalance * p.price) / 10n ** 18n;

export interface PositionState {
	label: string;
	detail: string;
	isWarning: boolean;
	/** the higher, the sooner the owner should act */
	urgency: number;
	/** anyone can buy the collateral, the price falls over time */
	isForSale?: boolean;
}

const state = (urgency: number, label: string, detail = "", isWarning = true): PositionState => ({ label, detail, isWarning, urgency });

/** `now` is the time of the block that was read, so a wrong clock on the user's computer does not matter. */
export function positionState(p: PositionAsset, now: number): PositionState {
	const { closed, challengedAmount, start, expiration, cooldown } = p;
	if (
		closed === undefined ||
		challengedAmount === undefined ||
		start === undefined ||
		expiration === undefined ||
		cooldown === undefined
	) {
		return state(8, "Not readable");
	}

	const isCoolingDown = cooldown > now;
	const lock = isCoolingDown ? timeTo("unlocks", cooldown, now) : "";

	if (challengedAmount > 0n) return state(7, "Challenged", closed ? "Closed" : "");
	// A closed V1 position has no cooldown, but may store one that never ends.
	if (closed) return state(1, "Closed", p.version === 1 ? "" : lock);
	if (expiration <= now) return { ...state(6, "Expired", lock || `since ${formatDate(expiration)}`), isForSale: p.version === 2 };
	if (expiration - now < SOON) return state(5, "Expiring Soon", timeTo("expires", expiration, now));
	if (start > now) return state(3, "New Request", timeTo("starts", start, now));
	if (isCoolingDown) return state(4, "Cooldown", lock);
	return state(2, "Open", timeTo("expires", expiration, now), false);
}
