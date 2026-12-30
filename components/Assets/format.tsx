import { ReactNode } from "react";
import { formatUnits } from "viem";
import { formatCurrency, formatDate, formatDurationExact } from "@utils";
import { Token } from "../../lib/onchain/assets";

export const NOT_READABLE = <span className="font-bold text-text-warning">Not readable</span>;

/** Never turns a value that could not be read into zero. */
export function amount(value: bigint | undefined, decimals: number | undefined, unit: string): ReactNode {
	if (value === undefined || decimals === undefined) return NOT_READABLE;
	return (
		<>
			{formatCurrency(formatUnits(value, decimals), 2, 2)} <span className="text-[0.85em]">{unit}</span>
		</>
	);
}

export const zchf = (value: bigint | undefined) => amount(value, 18, "ZCHF");

export const tokenAmount = (value: bigint | undefined, token: Token | undefined) => amount(value, token?.decimals, token?.symbol ?? "");

/** For sorting only */
export const toNumber = (value: bigint | undefined, decimals: number | undefined = 18) =>
	value === undefined ? undefined : Number(formatUnits(value, decimals));

const MAX_SECONDS = 100 * 365 * 86400;

/** "2d 5h" or "33d", or undefined for a time that is so far away that it stands for "never" */
export const timeLeft = (until: number, now: number) =>
	until - now > MAX_SECONDS ? undefined : formatDurationExact(until - now).replace(/ 0[a-z]+$/, "");

/** "expires in 33d". Says what happens then, because some times are deadlines and others are waiting times. */
export function timeTo(event: string, time: number, now: number): string {
	const left = timeLeft(time, now);
	return left ? `${event} in ${left}` : "no end date";
}

/** "until 2027-01-31 (3d 2h)" */
export function until(time: number, now: number): string {
	const left = timeLeft(time, now);
	return left ? `until ${formatDate(time)} (${left})` : "no end date";
}
