import { Abi, Address, decodeErrorResult, encodeFunctionData, erc20Abi, Hash, Hex, isHex, toEventSelector } from "viem";
import {
	AmplifiedPositionABI,
	EquityABI,
	FCSABI,
	FPSWrapperABI,
	FrankencoinABI,
	MintingHubV1ABI,
	MintingHubV2ABI,
	PositionV1ABI,
	PositionV2ABI,
	SavingsABI,
	UniswapAmplifierABI,
} from "@frankencoin/zchf";
import { Call, ExitError, RefusedError } from "./exits";
import { ethCall, RpcSource } from "./rpc";

const ERRORS = [
	PositionV1ABI,
	PositionV2ABI,
	SavingsABI,
	EquityABI,
	FPSWrapperABI,
	FCSABI,
	MintingHubV1ABI,
	MintingHubV2ABI,
	AmplifiedPositionABI,
	UniswapAmplifierABI,
	FrankencoinABI,
].flatMap((abi) => (abi as Abi).filter((x) => x.type === "error"));

const REASONS: Record<string, string> = {
	Hot: "The position is in its cooldown period. Try again when it has ended.",
	Challenged: "The position is being challenged. Collateral cannot be withdrawn until the challenge has ended.",
	InsufficientCollateral: "The remaining collateral would not cover the remaining debt.",
	FundsLocked: "The savings are still locked.",
	RedemptionsDisabled: "FCS cannot be redeemed at the moment.",
	RedemptionLimitExceeded: "This is more FCS than can be redeemed at once. Try a smaller amount.",
	NotFIFO: "You have not held your FCS for long enough to unwrap them.",
	PriceChangedTooMuch: "The pool price has just moved. Try again.",
	ERC20InsufficientBalance: "There is not enough ZCHF in your wallet.",
	NotMinter: "The savings module on this network has no permission to pay out interest, so it refuses every withdrawal.",
	NotOwner: "This account is not the owner.",
};

/** Wallets nest the data of the original error in different ways. */
function revertData(error: any, depth = 0): Hex | undefined {
	if (depth > 5 || !error) return undefined;
	if (typeof error === "string") {
		const data = error.replace(/^Reverted /, "");
		return isHex(data) && data.length >= 10 ? data : undefined;
	}
	if (typeof error !== "object") return undefined;
	for (const key of ["data", "originalError", "error", "info", "cause"]) {
		const data = revertData(error[key], depth + 1);
		if (data) return data;
	}
	return undefined;
}

const NO_REASON = "The contract refused without giving a reason.";

/** Why the contract refused, or undefined if the error is about something else, such as the connection. */
export function revertReason(error: any): string | undefined {
	const data = revertData(error);
	if (data) {
		try {
			const { errorName, args } = decodeErrorResult({ abi: ERRORS, data });
			// ZCHF is burned without a check of its own. The other exits do not get to a calculation that can fail.
			if (errorName === "Panic" && args?.[0] === 17n) return "There is probably not enough ZCHF in your wallet.";
			if (errorName === "Error" || errorName === "Panic") return `The contract refused: ${args?.[0]}`;
			return REASONS[errorName] ?? `The contract refused: ${errorName}`;
		} catch {
			return "The contract refused without a known reason.";
		}
	}
	const message = String(error?.message ?? "");
	return error?.code === 3 || /revert/i.test(message) ? NO_REASON : undefined;
}

const chainMatches = async (source: RpcSource, chainId: number) =>
	source.isReady ? source.isReady() : Number(await source.request("eth_chainId", [])) === chainId;

/** Tries the transaction without sending it. Throws an ExitError if it would fail, or if nobody could tell. */
export async function simulate({ to, data }: Call, account: Address, chainId: number, sources: RpcSource[]): Promise<Hex> {
	let isRefused = false;
	for (const source of sources) {
		try {
			if (!(await chainMatches(source, chainId))) continue;
			return await ethCall(source, to, data, account);
		} catch (e) {
			const reason = revertReason(e);
			// Some wallets drop the reason, the next source may know it.
			if (reason === NO_REASON) isRefused = true;
			else if (reason) throw new RefusedError(reason);
		}
	}
	if (isRefused) throw new RefusedError(NO_REASON);
	throw new ExitError("The transaction could not be checked, so it was not sent. Set your own RPC or try again.");
}

/** The token transfer that a withdrawal ends with. */
export interface Payout {
	token: Address;
	from: Address;
	amount: bigint;
}

/** Whether the token itself refuses the transfer: some are fake, restricted or paused. */
export async function isTokenRefusing({ token, from, amount }: Payout, to: Address, chainId: number, sources: RpcSource[]) {
	const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] });
	return simulate({ to: token, data }, from, chainId, sources).then(
		() => false,
		(e) => e instanceof RefusedError
	);
}

/** Paying out interest costs up to about 100,000 gas. The estimate is without it if there was none at that moment. */
const GAS_RESERVE = 150_000n;

/** Start of the code of a normal account that uses a contract (EIP-7702). It still signs and pays by itself. */
const DELEGATED = "0xef0100";

/**
 * Gas limit with a margin. Interest and fees that build up until the transaction is included make it more expensive than
 * the estimate, and not every wallet adds a margin. Undefined leaves it to the wallet.
 *
 * A Safe must not get one: with its own gas limit, its transaction counts as successful even if the withdrawal in it fails.
 */
export async function gasLimit({ to, data }: Call, account: Address, chainId: number, sources: RpcSource[]): Promise<bigint | undefined> {
	for (const source of sources) {
		try {
			if (!(await chainMatches(source, chainId))) continue;
			const code = (await source.request("eth_getCode", [account, "latest"])) as string;
			if (code !== "0x" && !code.startsWith(DELEGATED)) return undefined;
			const estimate = BigInt((await source.request("eth_estimateGas", [{ from: account, to, data }])) as string);
			return (estimate * 3n) / 2n + GAS_RESERVE;
		} catch {
			// ask the next one
		}
	}
	return undefined;
}

const POLL_MS = 4000;

/** A Safe reports a failed withdrawal with this event, while the transaction around it succeeds. */
const SAFE_FAILURE = toEventSelector("ExecutionFailure(bytes32,uint256)");

interface Receipt {
	status?: string;
	logs?: { address: string; topics: string[] }[];
}

/** Resolves to undefined if there is no result in time. The transaction may still go through later. */
export async function waitForResult(
	hash: Hash,
	account: Address,
	chainId: number,
	sources: RpcSource[],
	timeoutMs = 300_000
): Promise<"success" | "reverted" | undefined> {
	const end = Date.now() + timeoutMs;
	let current = 0;
	while (Date.now() < end) {
		const source = sources[current % sources.length];
		try {
			if (!(await chainMatches(source, chainId))) throw new Error("another network");
			const receipt = (await source.request("eth_getTransactionReceipt", [hash])) as Receipt | null;
			if (receipt?.status) {
				const isFailedSafe = receipt.logs?.some(
					(l) => l.address.toLowerCase() === account.toLowerCase() && l.topics[0] === SAFE_FAILURE
				);
				return Number(receipt.status) === 1 && !isFailedSafe ? "success" : "reverted";
			}
		} catch {
			current++; // ask the next one
		}
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	return undefined;
}
