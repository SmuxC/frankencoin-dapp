import { Abi, Address, ContractFunctionArgs, ContractFunctionName, encodeFunctionData, Hex, maxUint192 } from "viem";
import {
	ADDRESS,
	AmplifiedPositionABI,
	EquityABI,
	FCSABI,
	FPSWrapperABI,
	MintingHubV2ABI,
	PositionV2ABI,
	SavingsV2ABI,
	UniswapAmplifierABI,
} from "@frankencoin/zchf";
import { ERC4626ABI } from "../../abis/ERC4626";
import { AmplifiedAsset, ChallengeAsset, PendingReturnAsset, PositionAsset, SavingsAsset, VaultAsset } from "./assets";
import { Reader } from "./batch";
import { RpcSource } from "./rpc";

/**
 * The transactions that take assets out. All of them pay out to the account that signs, and none needs an approval:
 * Frankencoin lets its own contracts take the ZCHF for a repayment.
 */
export interface Call {
	to: Address;
	data: Hex;
}

/** Something the user can understand and act on. */
export class ExitError extends Error {}

/** The contract would refuse the transaction. */
export class RefusedError extends ExitError {}

const ONE = 10n ** 18n;

function call<const abi extends Abi, name extends ContractFunctionName<abi, "nonpayable">>(
	to: Address,
	abi: abi,
	functionName: name,
	args: ContractFunctionArgs<abi, "nonpayable", name>
): Call {
	return { to, data: encodeFunctionData({ abi, functionName, args } as any) };
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

// ------------------------------------------------------------ positions

/** The values a withdrawal depends on, all of them readable. */
export type PositionState = Required<Pick<PositionAsset, "collateralBalance" | "minimumCollateral" | "minted" | "repayAmount" | "price">>;

export interface PositionPlan {
	newMinted: bigint;
	newCollateral: bigint;
	/** ZCHF taken from the wallet */
	cost: bigint;
	/** collateral would remain, but less than the position allows */
	isBelowMinimum: boolean;
}

/** Repays only as much as needed to withdraw this amount. */
export function planPosition(p: PositionState, withdraw: bigint): PositionPlan {
	const newCollateral = p.collateralBalance - withdraw;
	const newMinted = min(p.minted, (newCollateral * p.price) / ONE);
	const cost = p.minted === 0n ? 0n : ceilDiv((p.minted - newMinted) * p.repayAmount, p.minted);
	return { newMinted, newCollateral, cost, isBelowMinimum: newCollateral > 0n && newCollateral < p.minimumCollateral };
}

/** The most collateral that can be withdrawn with this much ZCHF. */
export function affordableCollateral(p: PositionState, zchf: bigint): bigint {
	if (p.repayAmount <= zchf) return p.collateralBalance;
	if (p.price === 0n) return 0n;
	const repaid = (zchf * p.minted) / p.repayAmount;
	const needed = ceilDiv((p.minted - repaid) * ONE, p.price);
	const remaining = needed > p.minimumCollateral ? needed : p.minimumCollateral;
	return remaining < p.collateralBalance ? p.collateralBalance - remaining : 0n;
}

/** Both versions have the same function. The price stays as it is. */
export async function exitPosition(address: Address, p: PositionState, withdraw: bigint, chainId: number, sources: RpcSource[]) {
	// The new values are absolute. If the position changed since it was read, they would mean something else.
	const reader = new Reader(chainId, sources);
	const minted = reader.add(address, PositionV2ABI, "minted");
	const price = reader.add(address, PositionV2ABI, "price");
	await reader.run();
	if (minted.status !== "ok" || price.status !== "ok") throw new ExitError("The position could not be read again. Try later.");
	if (minted.value !== p.minted || price.value !== p.price) {
		throw new ExitError("The position has changed in the meantime. Close this window and refresh the list.");
	}
	const { newMinted, newCollateral } = planPosition(p, withdraw);
	return call(address, PositionV2ABI, "adjust", [newMinted, newCollateral, p.price]);
}

// ------------------------------------------------------------ savings

/** `amount` undefined takes out everything, including the interest up to that moment. */
export const exitSavings = ({ module }: SavingsAsset, account: Address, amount?: bigint) =>
	call(module, SavingsV2ABI, "withdraw", [account, amount ?? maxUint192]);

const REDEEM_ABI = [
	{
		type: "function",
		name: "redeem",
		stateMutability: "nonpayable",
		inputs: [
			{ name: "shares", type: "uint256" },
			{ name: "receiver", type: "address" },
			{ name: "owner", type: "address" },
		],
		outputs: [{ name: "assets", type: "uint256" }],
	},
] as const;

export const exitVault = ({ vault }: VaultAsset, account: Address, shares: bigint) =>
	call(vault, REDEEM_ABI, "redeem", [shares, account, account]);

// ------------------------------------------------------------ equity

export type ShareSymbol = "FPS" | "WFPS" | "FCS";

const { equity, wFPS, fcs } = ADDRESS[1];

/** ZCHF for selling this amount now */
export async function shareProceeds(symbol: ShareSymbol, shares: bigint, chainId: number, sources: RpcSource[]): Promise<bigint> {
	const reader = new Reader(chainId, sources);
	const read =
		symbol === "FCS"
			? reader.add(fcs, FCSABI, "previewRedeem", [shares])
			: reader.add(equity, EquityABI, "calculateProceeds", [shares]);
	await reader.run();
	if (read.status !== "ok") throw new ExitError("The proceeds could not be read.");
	return read.value;
}

/** Fails instead of paying out less than 99% of what was shown. WFPS has no such protection. */
export function sellShares(symbol: ShareSymbol, account: Address, shares: bigint, proceeds: bigint): Call {
	const minimum = (proceeds * 99n) / 100n;
	if (symbol === "FPS") return call(equity, EquityABI, "redeemExpected", [account, shares, minimum]);
	if (symbol === "FCS") return call(fcs, FCSABI, "redeemExpected", [account, shares, minimum]);
	return call(wFPS, FPSWrapperABI, "unwrapAndSell", [shares]);
}

export const unwrapShares = (symbol: "WFPS" | "FCS", shares: bigint) =>
	symbol === "WFPS" ? call(wFPS, FPSWrapperABI, "unwrap", [shares]) : call(fcs, FCSABI, "unwrap", [shares]);

// ------------------------------------------------------------ other claims

/** Reads the pool price first: the contract refuses if it differs by more than 0.1% from the given one. */
export async function exitAmplified({ address, amplifier }: AmplifiedAsset, liquidity: bigint, chainId: number, sources: RpcSource[]) {
	const reader = new Reader(chainId, sources);
	const price = reader.add(amplifier, UniswapAmplifierABI, "getPrice");
	await reader.run();
	if (price.status !== "ok") throw new ExitError("The pool price could not be read. Try later.");
	return call(address, AmplifiedPositionABI, "burn", [liquidity, price.value]);
}

/**
 * After the first phase, the same transaction is a bid: it would buy the collateral of the position with the user's
 * ZCHF. A transaction can take a while to be included, so it is not offered shortly before.
 */
export const CANCEL_MARGIN_SECONDS = 3600;

export async function cancelChallenge(c: ChallengeAsset, chainId: number, sources: RpcSource[]): Promise<Call> {
	const stats = await new Reader(chainId, sources).run();
	if (c.cancellableUntil === undefined || Number(stats.timestamp) > c.cancellableUntil - CANCEL_MARGIN_SECONDS) {
		throw new ExitError("It is too late to cancel this challenge safely.");
	}
	return call(c.hub, MintingHubV2ABI, "bid", [c.number, c.size, false]);
}

export const claimReturn = ({ hub, collateral }: PendingReturnAsset, account: Address) =>
	call(hub, MintingHubV2ABI, "returnPostponedCollateral", [collateral.address, account]);
