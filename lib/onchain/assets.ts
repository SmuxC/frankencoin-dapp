import { Address, erc20Abi, isAddressEqual, zeroAddress } from "viem";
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
} from "@frankencoin/zchf";
import { ERC4626ABI } from "../../abis/ERC4626";
import { AMPLIFIERS, Factory, MARGIN, nthContract, POSITION_FACTORIES, range } from "./addresses";
import { Read, Reader, ReadStats } from "./batch";
import { RpcSource } from "./rpc";

export interface Token {
	address: Address;
	symbol: string;
	decimals: number;
}

export interface PositionAsset {
	address: Address;
	version: 1 | 2;
	collateral: Token;
	collateralBalance: bigint;
	minimumCollateral: bigint;
	minted: bigint;
	/** ZCHF needed to repay everything: the debt minus the reserve that is returned */
	repayAmount: bigint;
	price: bigint;
	reservePPM: number;
	start: number;
	expiration: number;
	cooldown: number;
	challengedAmount: bigint;
	closed: boolean;
}

export interface SavingsAsset {
	module: Address;
	saved: bigint;
	/** collected on withdrawal, after the referrer's share */
	interest: bigint;
	/** 0 if the savings can be withdrawn now */
	lockedUntil: number;
}

export interface VaultAsset {
	vault: Address;
	shares: bigint;
	value: bigint;
}

export interface ShareAsset {
	symbol: "FPS" | "WFPS" | "FCS";
	token: Address;
	balance: bigint;
	/** ZCHF for selling all of it now */
	proceeds: bigint;
	canRedeem: boolean;
	/** FCS only: can be turned back into FPS */
	canUnwrap?: boolean;
}

export interface AmplifiedAsset {
	address: Address;
	amplifier: Address;
	liquidity: bigint;
	borrowed: bigint;
	tickLow: number;
	tickHigh: number;
}

export interface ChallengeAsset {
	hub: Address;
	number: number;
	position: Address;
	collateral?: Token;
	size: bigint;
	start: number;
}

export interface PendingReturnAsset {
	hub: Address;
	collateral: Token;
	amount: bigint;
}

export interface Assets {
	account: Address;
	stats: ReadStats;
	zchf: bigint;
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

	/** Value of a read, or a fallback plus an entry in `problems`. */
	const need = <T>(read: Read<T>, what: string, fallback: T): T => {
		if (read.status === "ok") return read.value;
		if (!problems.includes(what)) problems.push(what);
		return fallback;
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
		interest: reader.add(s.module, SavingsV2ABI, "accruedInterest", [account]),
		ticks: reader.add(s.module, SavingsV2ABI, "currentTicks"),
		rate: reader.add(s.module, SavingsV2ABI, "currentRatePPM"),
	}));

	const vault = "svZCHF" in local ? local.svZCHF : undefined;
	const vaultShares = vault && reader.add(vault, erc20Abi, "balanceOf", [account]);

	const amplifier = AMPLIFIERS[chainId];
	const amplifierScan = amplifier && new OwnerScan(reader, amplifier);

	const equity = isMainnet
		? {
				fps: reader.add(main.equity, erc20Abi, "balanceOf", [account]),
				fpsRedeem: reader.add(main.equity, EquityABI, "canRedeem", [account]),
				wfps: reader.add(main.wFPS, erc20Abi, "balanceOf", [account]),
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
		scan.found.filter((f) => f.n <= highest).forEach((f) => need(f.owner, "Owner of some positions", zeroAddress));
	}

	// ------------------------------------------------------------ second request: details
	const tokens = new Map<Address, { symbol: Read<string>; decimals: Read<number> }>();
	for (const read of collaterals.values()) {
		const address = need(read, "Collateral of some positions", zeroAddress);
		if (address === zeroAddress || tokens.has(address)) continue;
		tokens.set(address, {
			symbol: reader.add(address, erc20Abi, "symbol"),
			decimals: reader.add(address, erc20Abi, "decimals"),
		});
	}
	const token = (address: Address): Token => {
		const t = tokens.get(address);
		return {
			address,
			symbol: t?.symbol.status === "ok" ? t.symbol.value : `${address.slice(0, 6)}...${address.slice(-4)}`,
			decimals: t ? need(t.decimals, `Decimals of the token ${address}`, 18) : 18,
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

	const shares = vaultShares ? need(vaultShares, "Savings vault", 0n) : 0n;
	const vaultValue = vault && shares > 0n ? reader.add(vault, ERC4626ABI, "convertToAssets", [shares]) : undefined;

	const fps = equity ? need(equity.fps, "FPS balance", 0n) : 0n;
	const wfps = equity ? need(equity.wfps, "WFPS balance", 0n) : 0n;
	const fcs = equity ? need(equity.fcs, "FCS balance", 0n) : 0n;
	const fpsProceeds = fps > 0n ? reader.add(main.equity, EquityABI, "calculateProceeds", [fps]) : undefined;
	const wfpsProceeds = wfps > 0n ? reader.add(main.equity, EquityABI, "calculateProceeds", [wfps]) : undefined;
	const fcsProceeds = fcs > 0n ? reader.add(main.fcs, FCSABI, "previewRedeem", [fcs]) : undefined;

	const amplified = (amplifierScan?.found ?? [])
		.filter((f) => isUser(f.owner, account))
		.map(({ address }) => ({
			address,
			liquidity: reader.add(address, AmplifiedPositionABI, "totalLiquidity"),
			borrowed: reader.add(address, AmplifiedPositionABI, "borrowed"),
			tickLow: reader.add(address, AmplifiedPositionABI, "tickLow"),
			tickHigh: reader.add(address, AmplifiedPositionABI, "tickHigh"),
		}));

	if (tokens.size > 0 || vaultValue || amplified.length > 0) await reader.run();

	// ------------------------------------------------------------ result
	const stats = reader.stats!;
	const now = Number(stats.timestamp);

	const minterReserve = equity ? need(equity.minterReserve, "Frankencoin reserve", 0n) : 0n;
	const reserve = equity ? need(equity.reserve, "Frankencoin reserve", 0n) : 0n;
	// Same as calculateAssignedReserve in Frankencoin.sol: after large losses, less than the full reserve is returned.
	const assignedReserve = (minted: bigint, reservePPM: number) => {
		const theoretical = (BigInt(reservePPM) * minted) / 1_000_000n;
		return reserve < minterReserve ? (theoretical * reserve) / minterReserve : theoretical;
	};

	const shareAssets: ShareAsset[] = [];
	if (equity && fps > 0n) {
		shareAssets.push({
			symbol: "FPS",
			token: main.equity,
			balance: fps,
			proceeds: need(fpsProceeds!, "Value of FPS", 0n),
			canRedeem: need(equity.fpsRedeem, "Holding period of FPS", false),
		});
	}
	if (equity && wfps > 0n) {
		shareAssets.push({
			symbol: "WFPS",
			token: main.wFPS,
			balance: wfps,
			proceeds: need(wfpsProceeds!, "Value of WFPS", 0n),
			canRedeem: need(equity.wfpsRedeem, "Holding period of WFPS", false),
		});
	}
	if (equity && fcs > 0n) {
		shareAssets.push({
			symbol: "FCS",
			token: main.fcs,
			balance: fcs,
			proceeds: need(fcsProceeds!, "Value of FCS", 0n),
			canRedeem: need(equity.fcsMaxRedeem, "Redemption of FCS", 0n) > 0n,
			canUnwrap: need(equity.fcsHolding, "Holding period of FCS", 0n) >= need(equity.fcsAverage, "Holding period of FCS", 0n),
		});
	}

	return {
		account,
		zchf: need(zchfBalance, "ZCHF balance", 0n),
		positions: positions
			.map((p) => {
				const what = `Details of position ${p.address}`;
				const minted = need(p.minted, what, 0n);
				const reservePPM = Number(need<number>(p.reserve, what, 0));
				return {
					address: p.address,
					version: p.version,
					collateral: token(p.collateralAddress ?? zeroAddress),
					collateralBalance: p.balance ? need(p.balance, what, 0n) : 0n,
					minimumCollateral: need(p.minimumCollateral, what, 0n),
					minted,
					repayAmount: minted - assignedReserve(minted, reservePPM),
					price: need(p.price, what, 0n),
					reservePPM,
					start: Number(need(p.start, what, 0)),
					expiration: Number(need(p.expiration, what, 0)),
					cooldown: Number(need(p.cooldown, what, 0)),
					challengedAmount: need(p.challengedAmount, what, 0n),
					closed: need(p.closed, what, false),
				};
			})
			// Emptied positions are of no use. One that could not be read is kept.
			.filter((p) => p.collateralBalance > 0n || p.minted > 0n || problems.includes(`Details of position ${p.address}`)),
		savings: savings.flatMap(({ module, account: read, interest, ticks, rate }) => {
			const what = `Savings in ${module}`;
			const data = need<readonly [bigint, bigint, ...unknown[]]>(read, what, [0n, 0n]);
			const gross = need(interest, what, 0n);
			if (data[0] === 0n && gross === 0n) return [];
			const referralFeePPM = BigInt((data[3] as number | undefined) ?? 0);
			const ahead = data[1] - need(ticks, what, 0n);
			const ratePPM = BigInt(need(rate, what, 0));
			return [
				{
					module,
					saved: data[0],
					interest: gross - (gross * referralFeePPM) / 1_000_000n,
					// The balance is locked until the clock of the module, which runs at the interest rate, has caught up.
					lockedUntil: ahead <= 0n ? 0 : ratePPM > 0n ? now + Number(ahead / ratePPM) + 1 : Number.MAX_SAFE_INTEGER,
				},
			];
		}),
		vault: vault && shares > 0n ? { vault, shares, value: need(vaultValue!, "Value of the savings vault", 0n) } : undefined,
		shares: shareAssets,
		amplified: amplified
			.map((a) => {
				const what = `Details of amplified position ${a.address}`;
				return {
					address: a.address,
					amplifier: amplifier.address,
					liquidity: need(a.liquidity, what, 0n),
					borrowed: need(a.borrowed, what, 0n),
					tickLow: need(a.tickLow, what, 0),
					tickHigh: need(a.tickHigh, what, 0),
				};
			})
			.filter((a) => a.liquidity > 0n || a.borrowed > 0n || problems.includes(`Details of amplified position ${a.address}`)),
		challenges: hubs.flatMap(({ hub, challenges }) =>
			challenges.flatMap(({ n, read }) => {
				if (read.status !== "ok") return []; // beyond the last challenge
				const [challenger, start, position, size] = read.value;
				if (!isAddressEqual(challenger, account)) return [];
				const collateral = collaterals.get(position);
				return [
					{
						hub,
						number: n,
						position,
						collateral: collateral?.status === "ok" ? token(collateral.value) : undefined,
						size,
						start: Number(start),
					},
				];
			})
		),
		pendingReturns: returns.flatMap(({ hub, address, amount }) => {
			const value = need(amount, "Postponed collateral returns", 0n);
			return value > 0n ? [{ hub, collateral: token(address), amount: value }] : [];
		}),
		problems,
		stats,
	};
}
