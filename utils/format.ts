import dayjs from "dayjs";
import { Address, Hash, getAddress } from "viem";

export enum FormatType {
	"us",
	"tiny",
	"symbol",
}

export const formatCurrency = (value: string | number, minimumFractionDigits = 0, maximumFractionDigits = 2, format = FormatType.tiny) => {
	const amount = typeof value === "string" ? parseFloat(value) : value;

	// exceptions
	if (amount === null || !!isNaN(amount)) return null;
	if (amount < 0.01 && amount > 0 && maximumFractionDigits) {
		return "< 0.01";
	}

	// us
	if (format === FormatType.us) {
		const formatter = new Intl.NumberFormat("en-US", {
			maximumFractionDigits,
			minimumFractionDigits,
		});
		return formatter.format(amount);
	}

	// tiny
	if (format === FormatType.tiny) {
		const formatter = new Intl.NumberFormat("en-US", {
			maximumFractionDigits: amount < 1000 && amount > -1000 ? 2 : 0,
			minimumFractionDigits: amount < 1000 && amount > -1000 ? 2 : 0,
		});
		return formatter.format(amount).split(",").join(" ");
	}

	// symbol (k, M, B, T)
	if (format === FormatType.symbol) {
		const absAmount = Math.abs(amount);
		let scaledAmount: number;
		let suffix: string;

		if (absAmount >= 1_000_000_000_000) {
			scaledAmount = amount / 1_000_000_000_000;
			suffix = "T";
		} else if (absAmount >= 1_000_000_000) {
			scaledAmount = amount / 1_000_000_000;
			suffix = "B";
		} else if (absAmount >= 1_000_000) {
			scaledAmount = amount / 1_000_000;
			suffix = "M";
		} else if (absAmount >= 1_000) {
			scaledAmount = amount / 1_000;
			suffix = "k";
		} else {
			scaledAmount = amount;
			suffix = "";
		}

		const formatter = new Intl.NumberFormat("en-US", {
			minimumFractionDigits,
			maximumFractionDigits,
		});
		return formatter.format(scaledAmount).split(",").join(" ") + suffix;
	}
};

export const shortenString = (str: string) => {
	return str.substring(0, 6) + "..." + str.substring(str.length - 4);
};

export const shortenAddress = (address: Address): string => {
	try {
		const formattedAddress = getAddress(address);
		return shortenString(formattedAddress);
	} catch {
		throw new TypeError("Invalid input, address can't be parsed");
	}
};

export const transactionLink = (explorerUrl: string | undefined, hash: Hash): string => {
	try {
		return explorerUrl + "/tx/" + hash;
	} catch {
		throw new TypeError("Invalid input, Hash can't be parsed");
	}
};

export const shortenHash = (hash: Hash): string => {
	try {
		return shortenString(hash);
	} catch {
		throw new TypeError("Invalid input, Hash can't be parsed");
	}
};

export const formatDate = (timestamp: number | bigint): string => {
	const date = dayjs(Number(timestamp) * 1000);
	return date.format("YYYY-MM-DD");
};

// exact duration using the two most significant units, e.g. "9h 36min" or "17s"
export const formatDurationExact = (seconds: number | bigint): string => {
	let rest = Math.max(0, Math.floor(Number(seconds)));
	const units: [string, number][] = [
		["d", 86400],
		["h", 3600],
		["min", 60],
		["s", 1],
	];
	const parts: string[] = [];
	for (const [label, size] of units) {
		const count = Math.floor(rest / size);
		rest -= count * size;
		if (count > 0 || parts.length > 0) parts.push(`${count}${label}`);
		if (parts.length == 2) break;
	}
	return parts.length > 0 ? parts.join(" ") : "0s";
};
