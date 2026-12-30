import { Address, erc20Abi, isAddressEqual, parseAbi } from "viem";
import {
	ADDRESS,
	AmplifiedPositionABI,
	ChainId,
	EquityABI,
	FCSABI,
	FrankencoinABI,
	MintingHubV1ABI,
	MintingHubV2ABI,
	PositionV1ABI,
	PositionV2ABI,
	SavingsABI,
	SavingsV2ABI,
	UniswapAmplifierABI,
} from "@frankencoin/zchf";
import { ERC4626ABI } from "../../abis/ERC4626";
import { AMPLIFIERS, Factory, MARGIN, nthContract, POSITION_FACTORIES, range } from "./addresses";
import { Read, Reader, ReadStats } from "./batch";
import { getAmountsForLiquidity, getSqrtRatioAtTick } from "../../utils/uniswapV3Math";
import { RpcSource } from "./rpc";

const POOL_ABI = parseAbi(["function slot0() view returns (uint160 sqrtPriceX96, int24 tick)"]);
/** MIN_HOLDING_DURATION in Equity.sol */
const FPS_HOLDING_SECONDS = 90 * 86400;

// In all types below, undefined means that the value could not be read. It must never be shown as zero.

export interface Token {
	address: Address;
	symbol: string;
	decimals?: number;
}

export interface PositionAsset {
	address: Address;
	version: 1 | 2;
	collateral?: Token;
	collateralBalance?: bigint;
	minimumCollateral?: bigint;
	minted?: bigint;
	/** ZCHF needed to repay everything: the debt minus the reserve that is returned */
	repayAmount?: bigint;
	price?: bigint;
	reservePPM?: number;
	start?: number;
	expiration?: number;
	cooldown?: number;
	challengedAmount?: bigint;
	closed?: boolean;
}

export interface SavingsAsset {
	module: Address;
	saved?: bigint;
	/** collected on withdrawal, after the referrer's share */
	interest?: bigint;
	/** Only the old module locks deposits. 0 if the savings can be withdrawn now, Infinity if they stay locked at the current interest rate of 0% */
	lockedUntil?: number;
	/** the module may not pay out interest, so it refuses every withdrawal once there is some */
	isBlocked?: boolean;
}

export interface VaultAsset {
	vault: Address;
	shares?: bigint;
	value?: bigint;
}

export interface ShareAsset {
	symbol: "FPS" | "WFPS" | "FCS";
	token: Address;
	balance?: bigint;
	/** ZCHF for selling all of it now */
	proceeds?: bigint;
	canRedeem?: boolean;
	/** FPS and WFPS only: when the holding period ends. For WFPS, it can still move if others wrap FPS. */
	redeemableFrom?: number;
	/** FCS only: can be turned back into FPS */
	canUnwrap?: boolean;
}

export interface AmplifiedAsset {
	address: Address;
	amplifier: Address;
	usd: Token;
	/** what the liquidity consists of at the current pool price, without the fees that are paid out on top */
	usdAmount?: bigint;
	zchfAmount?: bigint;
	liquidity?: bigint;
	borrowed?: bigint;
	/** ZCHF per USD */
	priceRange?: { low: number; high: number };
	expiration?: number;
}

export interface ChallengeAsset {
	hub: Address;
	number: number;
	position: Address;
	collateral?: Token;
	size: bigint;
	start: number;
	/** until then, the challenger can cancel */
	cancellableUntil?: number;
}

export interface PendingReturnAsset {
	hub: Address;
	collateral: Token;
	amount: bigint;
}

export interface Assets {
	account: Address;
	stats: ReadStats;
	zchf?: bigint;
	positions: PositionAsset[];
	savings: SavingsAsset[];
	vault?: VaultAsset;
	shares: ShareAsset[];
	amplified: AmplifiedAsset[];
	challenges: ChallengeAsset[];
	pendingReturns: PendingReturnAsset[];
	/** Parts that could not be read. Must be shown, the lists above may be incomplete. */
	problems: string[];
}

const isUser = (read: Read<Address>, account: Address) => read.status === "ok" && isAddressEqual(read.value, account);

/** Reads the owners of all contracts of a factory. Call `more` until it returns false. */
class OwnerScan {
	readonly found: { n: number; address: Address; owner: Read<Address> }[] = [];
	private end: number;

	constructor(private reader: Reader, readonly factory: Factory) {
		this.end = factory.first - 1;
		this.extendTo(factory.known + MARGIN);
	}

	private extendTo(end: number) {
		for (const n of range(this.end + 1, end)) {
			const address = nthContract(this.factory.address, n);
			this.found.push({ n, address, owner: this.reader.add(address, PositionV2ABI, "owner") });
		}
		this.end = end;
	}

	get highest(): number {
		return this.found.reduce((max, f) => (f.owner.status === "ok" || f.owner.status === "failed" ? Math.max(max, f.n) : max), 0);
	}

	/** Schedules further reads if the contracts reach close to the end of what was checked. */
	more(): boolean {
		if (this.highest <= this.end - MARGIN / 2) return false;
		this.extendTo(this.end + 2 * MARGIN);
		return true;
	}
}

/**
 * Finds everything the account can take out on one chain. Usually two eth_call requests on Ethereum and on chains
 * where the account owns vault shares or amplified positions, one elsewhere.
 */
export async function findAssets(chainId: ChainId, account: Address, sources: RpcSource[]): Promise<Assets> {
	const reader = new Reader(chainId, sources);
	const problems: string[] = [];
	const isMainnet = chainId === 1;
	const main = ADDRESS[1];
	const local = ADDRESS[chainId];

	/** Value of a read, or undefined plus an entry in `problems`. */
	const need = <T>(read: Read<T>, what: string): T | undefined => {
		if (read.status === "ok") return read.value;
		if (!problems.includes(what)) problems.push(what);
		return undefined;
	};

	// ------------------------------------------------------------ first request
	const zchf = "frankencoin" in local ? local.frankencoin : local.ccipBridgedFrankencoin;
	const zchfBalance = reader.add(zchf, erc20Abi, "balanceOf", [account]);

	const savings = [
		...(isMainnet ? [{ module: main.savingsV2, account: reader.add(main.savingsV2, SavingsV2ABI, "savings", [account]) }] : []),
		...["savingsReferral" in local ? local.savingsReferral : local.ccipBridgedSavings].map((module) => ({
			module,
			account: reader.add(module, SavingsABI, "savings", [account]),
		})),
	].map((s) => ({
		...s,
		isMinter: reader.add(zchf, FrankencoinABI, "isMinter", [s.module]),
		interest: reader.add(s.module, SavingsV2ABI, "accruedInterest", [account]),
		ticks: reader.add(s.module, SavingsV2ABI, "currentTicks"),
		rate: reader.add(s.module, SavingsV2ABI, "currentRatePPM"),
	}));

	const vault = "svZCHF" in local ? local.svZCHF : undefined;
	const vaultShares = vault && reader.add(vault, erc20Abi, "balanceOf", [account]);

	const amplifier = AMPLIFIERS[chainId];
	const amplifierScan = amplifier && new OwnerScan(reader, amplifier);
	const amplifierInfo = amplifier && {
		pool: reader.add(amplifier.address, UniswapAmplifierABI, "UNISWAP_POOL"),
		usd: reader.add(amplifier.address, UniswapAmplifierABI, "USD"),
		zchfIsToken0: reader.add(amplifier.address, UniswapAmplifierABI, "ZCHF_IS_TOKEN0"),
		expiration: reader.add(amplifier.address, UniswapAmplifierABI, "EXPIRATION"),
	};

	const equity = isMainnet
		? {
				fps: reader.add(main.equity, erc20Abi, "balanceOf", [account]),
				fpsRedeem: reader.add(main.equity, EquityABI, "canRedeem", [account]),
				wfps: reader.add(main.wFPS, erc20Abi, "balanceOf", [account]),
				fpsHolding: reader.add(main.equity, EquityABI, "holdingDuration", [account]),
				wfpsHolding: reader.add(main.equity, EquityABI, "holdingDuration", [main.wFPS]),
				wfpsRedeem: reader.add(main.equity, EquityABI, "canRedeem", [main.wFPS]),
				fcs: reader.add(main.fcs, erc20Abi, "balanceOf", [account]),
				fcsMaxRedeem: reader.add(main.fcs, FCSABI, "maxRedeem", [account]),
				fcsHolding: reader.add(main.fcs, FCSABI, "holdingDuration", [account]),
				fcsAverage: reader.add(main.fcs, FCSABI, "averageHoldingDuration"),
				minterReserve: reader.add(main.frankencoin, FrankencoinABI, "minterReserve"),
				reserve: reader.add(main.frankencoin, erc20Abi, "balanceOf", [main.equity]),
		  }
		: undefined;

	const collaterals = new Map<Address, Read<Address>>();
	const hubs = (isMainnet ? POSITION_FACTORIES : []).map((factory) => {
		const readChallenge = (n: number) =>
			({
				n,
				read: reader.add(factory.hub, factory.version === 1 ? MintingHubV1ABI : MintingHubV2ABI, "challenges", [BigInt(n)]),
			} as const);
		const scan = new OwnerScan(reader, factory);
		// The collateral of all positions is needed to find postponed returns.
		for (const { n, address } of scan.found) {
			if (n <= factory.known) collaterals.set(address, reader.add(address, PositionV2ABI, "collateral"));
		}
		return { ...factory, scan, readChallenge, challenges: range(0, factory.knownChallenges + MARGIN / 2).map(readChallenge) };
	});

	await reader.run();

	// ------------------------------------------------------------ only if this list of contracts has become outdated
	const scans = [...hubs.map((h) => h.scan), ...(amplifierScan ? [amplifierScan] : [])];
	for (;;) {
		const pending = scans.map((s) => s.more()).some(Boolean);
		const pendingChallenges = hubs.map((h) => {
			if (h.challenges[h.challenges.length - 1].read.status !== "ok") return false;
			h.challenges.push(...range(h.challenges.length, h.challenges.length + MARGIN).map(h.readChallenge));
			return true;
		});
		if (!pending && !pendingChallenges.some(Boolean)) break;
		await reader.run();
	}
	const newPositions = hubs.flatMap((h) => h.scan.found.filter((f) => f.n > h.known && f.owner.status === "ok"));
	if (newPositions.length > 0) {
		newPositions.forEach(({ address }) => collaterals.set(address, reader.add(address, PositionV2ABI, "collateral")));
		await reader.run();
	}
	for (const scan of scans) {
		const highest = scan.highest;
		scan.found.filter((f) => f.n <= highest).forEach((f) => need(f.owner, "Owner of some positions"));
	}

	// ------------------------------------------------------------ second request: details
	const tokens = new Map<Address, { symbol: Read<string>; decimals: Read<number> }>();
	const readToken = (address: Address) =>
		tokens.set(address, {
			symbol: reader.add(address, erc20Abi, "symbol"),
			decimals: reader.add(address, erc20Abi, "decimals"),
		});
	for (const read of collaterals.values()) {
		const address = need(read, "Collateral of some positions");
		if (!address || tokens.has(address)) continue;
		readToken(address);
	}
	const token = (address: Address): Token => {
		const t = tokens.get(address);
		return {
			address,
			symbol: t?.symbol.status === "ok" ? t.symbol.value : `${address.slice(0, 6)}...${address.slice(-4)}`,
			decimals: t && need(t.decimals, `Decimals of the token ${address}`),
		};
	};

	const positions = hubs.flatMap(({ version, scan }) =>
		scan.found
			.filter((f) => isUser(f.owner, account))
			.map(({ address }) => {
				// Both versions share these getters. Their number types differ, so each is read with its own ABI.
				const get = <N extends "minted" | "price" | "minimumCollateral" | "challengedAmount">(name: N) =>
					reader.add(address, PositionV2ABI, name) as Read<bigint>;
				const time = (name: "start" | "expiration" | "cooldown") =>
					(version === 1 ? reader.add(address, PositionV1ABI, name) : reader.add(address, PositionV2ABI, name)) as Read<
						bigint | number
					>;
				const collateral = collaterals.get(address);
				const collateralAddress = collateral?.status === "ok" ? collateral.value : undefined;
				return {
					address,
					version,
					collateralAddress,
					balance: collateralAddress && reader.add(collateralAddress, erc20Abi, "balanceOf", [address]),
					minted: get("minted"),
					price: get("price"),
					minimumCollateral: get("minimumCollateral"),
					challengedAmount: get("challengedAmount"),
					start: time("start"),
					expiration: time("expiration"),
					cooldown: time("cooldown"),
					closed: reader.add(address, PositionV2ABI, "isClosed"),
					reserve:
						version === 1
							? reader.add(address, PositionV1ABI, "reserveContribution")
							: reader.add(address, PositionV2ABI, "reserveContribution"),
				};
			})
	);

	const returns = hubs.flatMap(({ hub }) =>
		[...tokens.keys()].map((address) => ({
			hub,
			address,
			amount: reader.add(hub, MintingHubV2ABI, "pendingReturns", [address, account]),
		}))
	);

	const ownChallenges = hubs.flatMap(({ hub, version, challenges }) =>
		challenges.flatMap(({ n, read }) => {
			if (read.status !== "ok") return []; // beyond the last challenge
			const [challenger, start, position, size] = read.value;
			if (!isAddressEqual(challenger, account)) return [];
			const phases = (
				version === 1
					? reader.add(position, PositionV1ABI, "challengeData", [BigInt(start)])
					: reader.add(position, PositionV2ABI, "challengeData")
			) as Read<readonly [bigint, bigint | number, ...unknown[]]>;
			return [{ hub, number: n, position, size, start: Number(start), phases }];
		})
	);

	const shares = vaultShares && need(vaultShares, "Savings vault");
	const vaultValue = vault && shares ? reader.add(vault, ERC4626ABI, "convertToAssets", [shares]) : undefined;

	const fps = equity ? need(equity.fps, "FPS balance") : 0n;
	const wfps = equity ? need(equity.wfps, "WFPS balance") : 0n;
	const fcs = equity ? need(equity.fcs, "FCS balance") : 0n;
	const fpsProceeds = fps ? reader.add(main.equity, EquityABI, "calculateProceeds", [fps]) : undefined;
	const wfpsProceeds = wfps ? reader.add(main.equity, EquityABI, "calculateProceeds", [wfps]) : undefined;
	const fcsProceeds = fcs ? reader.add(main.fcs, FCSABI, "previewRedeem", [fcs]) : undefined;

	const amplified = (amplifierScan?.found ?? [])
		.filter((f) => isUser(f.owner, account))
		.map(({ address }) => ({
			address,
			liquidity: reader.add(address, AmplifiedPositionABI, "totalLiquidity"),
			borrowed: reader.add(address, AmplifiedPositionABI, "borrowed"),
			tickLow: reader.add(address, AmplifiedPositionABI, "tickLow"),
			tickHigh: reader.add(address, AmplifiedPositionABI, "tickHigh"),
		}));

	const pool = amplifierInfo?.pool.status === "ok" ? amplifierInfo.pool.value : undefined;
	const usdAddress = amplifierInfo?.usd.status === "ok" ? amplifierInfo.usd.value : undefined;
	const poolPrice = amplified.length > 0 && pool ? reader.add(pool, POOL_ABI, "slot0") : undefined;

	const hasDetails = tokens.size > 0 || !!vaultValue || amplified.length > 0;
	if (amplified.length > 0 && usdAddress && !tokens.has(usdAddress)) readToken(usdAddress);
	if (hasDetails) await reader.run();

	// ------------------------------------------------------------ result
	const stats = reader.stats!;
	const now = Number(stats.timestamp);

	// Same as calculateAssignedReserve in Frankencoin.sol: after large losses, less than the full reserve is returned.
	const assignedReserve = (minted: bigint, reservePPM: number) => {
		const minterReserve = equity && need(equity.minterReserve, "Frankencoin reserve");
		const reserve = equity && need(equity.reserve, "Frankencoin reserve");
		if (minterReserve === undefined || reserve === undefined) return undefined;
		const theoretical = (BigInt(reservePPM) * minted) / 1_000_000n;
		return reserve < minterReserve ? (theoretical * reserve) / minterReserve : theoretical;
	};
	const holdingEnd = (holding: Read<bigint>, what: string) => {
		const seconds = need(holding, what);
		return seconds === undefined ? undefined : now + Math.max(0, FPS_HOLDING_SECONDS - Number(seconds));
	};

	// A balance that could not be read stays in the list, only a real zero is left out.
	const shareAssets: ShareAsset[] = [];
	if (equity && fps !== 0n) {
		shareAssets.push({
			symbol: "FPS",
			token: main.equity,
			balance: fps,
			proceeds: fpsProceeds && need(fpsProceeds, "Value of FPS"),
			canRedeem: need(equity.fpsRedeem, "Holding period of FPS"),
			redeemableFrom: holdingEnd(equity.fpsHolding, "Holding period of FPS"),
		});
	}
	if (equity && wfps !== 0n) {
		shareAssets.push({
			symbol: "WFPS",
			token: main.wFPS,
			balance: wfps,
			proceeds: wfpsProceeds && need(wfpsProceeds, "Value of WFPS"),
			canRedeem: need(equity.wfpsRedeem, "Holding period of WFPS"),
			redeemableFrom: holdingEnd(equity.wfpsHolding, "Holding period of WFPS"),
		});
	}
	if (equity && fcs !== 0n) {
		const maxRedeem = need(equity.fcsMaxRedeem, "Redemption of FCS");
		const holding = need(equity.fcsHolding, "Holding period of FCS");
		const average = need(equity.fcsAverage, "Holding period of FCS");
		shareAssets.push({
			symbol: "FCS",
			token: main.fcs,
			balance: fcs,
			proceeds: fcsProceeds && need(fcsProceeds, "Value of FCS"),
			canRedeem: maxRedeem === undefined ? undefined : maxRedeem > 0n,
			canUnwrap: holding === undefined || average === undefined ? undefined : holding >= average,
		});
	}

	const seconds = (value: bigint | number | undefined) => (value === undefined ? undefined : Number(value));

	return {
		account,
		zchf: need(zchfBalance, "ZCHF balance"),
		positions: positions
			.map((p) => {
				const what = `Details of position ${p.address}`;
				const minted = need(p.minted, what);
				const reservePPM = seconds(need<number>(p.reserve, what));
				const reserve = minted === undefined || reservePPM === undefined ? undefined : assignedReserve(minted, reservePPM);
				return {
					address: p.address,
					version: p.version,
					collateral: p.collateralAddress && token(p.collateralAddress),
					collateralBalance: p.balance && need(p.balance, what),
					minimumCollateral: need(p.minimumCollateral, what),
					minted,
					repayAmount: minted === undefined || reserve === undefined ? undefined : minted - reserve,
					price: need(p.price, what),
					reservePPM,
					start: seconds(need(p.start, what)),
					expiration: seconds(need(p.expiration, what)),
					cooldown: seconds(need(p.cooldown, what)),
					challengedAmount: need(p.challengedAmount, what),
					closed: need(p.closed, what),
				};
			})
			// Emptied positions are of no use. One that could not be read is kept.
			.filter((p) => p.collateralBalance !== 0n || p.minted !== 0n),
		savings: savings.flatMap(({ module, account: read, interest, ticks, rate, isMinter }) => {
			const what = `Savings in ${module}`;
			const data = need<readonly [bigint, bigint, ...unknown[]]>(read, what);
			const gross = need(interest, what);
			if (data?.[0] === 0n && gross === 0n) return [];
			const currentTicks = need(ticks, what);
			const ratePPM = need(rate, what);
			const referralFeePPM = BigInt((data?.[3] as number | undefined) ?? 0);

			// Deposits in the old module are locked until the clock of the module, which runs at the interest rate, has caught up.
			let lockedUntil: number | undefined;
			if (!isMainnet || module !== main.savingsV2) lockedUntil = 0;
			else if (data && currentTicks !== undefined) {
				const ahead = data[1] - currentTicks;
				if (ahead <= 0n) lockedUntil = 0;
				else if (ratePPM !== undefined) lockedUntil = ratePPM > 0 ? now + Number(ahead / BigInt(ratePPM)) + 1 : Infinity;
			}
			return [
				{
					module,
					saved: data?.[0],
					interest: data && gross !== undefined ? gross - (gross * referralFeePPM) / 1_000_000n : undefined,
					lockedUntil,
					isBlocked: isMinter.value === false && gross !== 0n,
				},
			];
		}),
		vault: vault && shares !== 0n ? { vault, shares, value: vaultValue && need(vaultValue, "Value of the savings vault") } : undefined,
		shares: shareAssets,
		amplified: amplified
			.map((a) => {
				const what = `Details of amplified position ${a.address}`;
				const usd: Token = usdAddress ? token(usdAddress) : { address: amplifier.address, symbol: "USD" };
				const liquidity = need(a.liquidity, what);
				const low = need(a.tickLow, what);
				const high = need(a.tickHigh, what);
				const price = poolPrice && need(poolPrice, what)?.[0];
				const zchfIsToken0 = need(amplifierInfo.zchfIsToken0, what);
				const hasRange = low !== undefined && high !== undefined && zchfIsToken0 !== undefined;
				need(amplifierInfo.usd, what);
				need(amplifierInfo.pool, what);

				const amounts =
					hasRange && liquidity !== undefined && price
						? getAmountsForLiquidity(price, getSqrtRatioAtTick(low), getSqrtRatioAtTick(high), liquidity, false)
						: undefined;
				const zchfPerUsd = (tick: number, usdDecimals: number) =>
					1.0001 ** (zchfIsToken0 ? -tick : tick) * 10 ** (usdDecimals - 18);
				const prices =
					hasRange && usd.decimals !== undefined ? [low, high].map((tick) => zchfPerUsd(tick, usd.decimals!)) : undefined;
				return {
					address: a.address,
					amplifier: amplifier.address,
					usd,
					usdAmount: amounts && (zchfIsToken0 ? amounts.amount1 : amounts.amount0),
					zchfAmount: amounts && (zchfIsToken0 ? amounts.amount0 : amounts.amount1),
					liquidity,
					borrowed: need(a.borrowed, what),
					priceRange: prices && { low: Math.min(...prices), high: Math.max(...prices) },
					expiration: seconds(need(amplifierInfo.expiration, what)),
				};
			})
			.filter((a) => a.liquidity !== 0n || a.borrowed !== 0n),
		challenges: ownChallenges.map(({ phases, ...c }) => {
			const collateral = collaterals.get(c.position);
			const phase = need(phases, `Details of challenge ${c.number}`)?.[1];
			return {
				...c,
				collateral: collateral?.status === "ok" ? token(collateral.value) : undefined,
				cancellableUntil: phase === undefined ? undefined : c.start + Number(phase),
			};
		}),
		pendingReturns: returns.flatMap(({ hub, address, amount }) => {
			const value = need(amount, "Postponed collateral returns");
			return !value ? [] : [{ hub, collateral: token(address), amount: value }];
		}),
		problems,
		stats,
	};
}
