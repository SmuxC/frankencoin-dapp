/**
 * Runs every withdrawal on local copies of the chains and compares the balances. Nothing is sent to a real chain.
 * Needs internet and anvil (https://getfoundry.sh). Run with `yarn check:exits`.
 */
import { AsyncLocalStorage } from "async_hooks";
import { ChildProcess, spawn } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import {
	Address,
	decodeFunctionData,
	decodeFunctionResult,
	encodeFunctionData,
	encodeFunctionResult,
	erc20Abi,
	Hash,
	multicall3Abi,
	numberToHex,
	parseAbi,
	toFunctionSelector,
} from "viem";
import { ADDRESS, ChainId, FPSWrapperABI, MintingHubV2ABI, SavingsABI } from "@frankencoin/zchf";
import { AMPLIFIERS, nthContract, range } from "../lib/onchain/addresses";
import { Assets, ChallengeAsset, findAssets, PositionAsset } from "../lib/onchain/assets";
import { Reader } from "../lib/onchain/batch";
import {
	affordableCollateral,
	Call,
	cancelChallenge,
	claimReturn,
	exitAmplified,
	exitPosition,
	exitSavings,
	exitVault,
	planPosition,
	PositionState,
	sellShares,
	shareProceeds,
	unwrapShares,
} from "../lib/onchain/exits";
import { isKnownToken } from "../lib/onchain/knownTokens";
import { ethCall, getSources, httpSource, publicRpcUrls, RpcSource } from "../lib/onchain/rpc";
import { gasLimit, isTokenRefusing, simulate, waitForResult } from "../lib/onchain/send";

const API = "https://api.frankencoin.com";
const DAY = 86400;
const main = ADDRESS[1];
/** counts the failures of each scenario, several run at the same time */
const scope = new AsyncLocalStorage<{ failures: number }>();
let failures = 0;
let passed = 0;

const check = (ok: boolean, what: string) => {
	ok ? passed++ : failures++;
	if (ok) return;
	const current = scope.getStore();
	if (current) current.failures++;
	console.log(`  FAIL ${what}`);
};
const near = (a: bigint, b: bigint, ppm = 0n) => (a > b ? a - b : b - a) <= 2n + (b * ppm) / 1_000_000n;
const api = async (path: string) => (await fetch(API + path, { signal: AbortSignal.timeout(20_000) })).json();
const reason = (p: Promise<unknown>) =>
	p.then(
		() => "",
		(e) => String(e.message)
	);

/** A local copy of a chain, on which any account can sign. */
class Fork {
	private constructor(readonly chainId: ChainId, readonly source: RpcSource, private process: ChildProcess) {}

	static async start(chainId: ChainId, port: number, url = publicRpcUrls(chainId)[0]): Promise<Fork> {
		const local = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
		const args = ["--fork-url", url, "--port", String(port), "--silent", "--disable-block-gas-limit"];
		const child = spawn(existsSync(local) ? local : "anvil", args, { stdio: "ignore" });
		child.on("error", () => (console.log("anvil could not be started, see https://getfoundry.sh"), process.exit(1)));
		process.on("exit", () => child.kill());
		const source = httpSource(`http://127.0.0.1:${port}`, "custom");
		for (let i = 0; i < 60; i++) {
			if (await source.request("eth_chainId", []).catch(() => undefined)) return new Fork(chainId, source, child);
			await new Promise((r) => setTimeout(r, 500));
		}
		throw new Error(`fork of chain ${chainId} did not start`);
	}

	stop = () => this.process.kill();
	rpc = (method: string, ...params: unknown[]) => this.source.request(method, params);

	/**
	 * The lookup of the app. A fork fetches every value one by one, which takes too long for the ones of all positions,
	 * so those that the tests do not change come from the real chain.
	 */
	async lookup(account: Address): Promise<Assets> {
		const real = getSources(this.chainId)[0];
		const same = ["owner", "collateral", "symbol", "decimals"].map((name) => toFunctionSelector(`function ${name}()`));
		const aggregate = async (source: RpcSource, to: Address, calls: readonly any[]) => {
			const data = encodeFunctionData({ abi: multicall3Abi, functionName: "aggregate3", args: [calls] });
			return decodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", data: await ethCall(source, to, data) });
		};
		const request = async (_: string, [{ to, data }]: any) => {
			const calls = decodeFunctionData({ abi: multicall3Abi, data }).args![0] as readonly any[];
			const isSame = (c: any) => same.includes(c.callData.slice(0, 10));
			const [a, b] = await Promise.all([
				aggregate(real, to, calls.filter(isSame)),
				aggregate(
					this.source,
					to,
					calls.filter((c) => !isSame(c))
				),
			]);
			const [x, y] = [[...a], [...b]];
			const result = calls.map((c) => (isSame(c) ? x : y).shift()!);
			return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result });
		};
		return findAssets(this.chainId, account, [{ ...this.source, request }]);
	}

	/** Undoes everything that happens in `fn`. */
	async isolated(name: string, fn: () => Promise<void>) {
		const snapshot = await this.rpc("evm_snapshot");
		const own = { failures: 0 };
		await scope.run(own, () => fn().catch((e) => check(false, `${name}: ${e.message}`)));
		await this.rpc("evm_revert", snapshot);
		console.log(`${own.failures === 0 ? "ok  " : "FAIL"} ${name}`);
	}

	/** Same steps as in the app: simulate, send, wait. */
	async send(account: Address, call: Call) {
		await simulate(call, account, this.chainId, [this.source]);
		await this.rpc("anvil_impersonateAccount", account);
		await this.rpc("anvil_setBalance", account, numberToHex(10n ** 19n));
		const gas = await gasLimit(call, account, this.chainId, [this.source]);
		const hash = (await this.rpc("eth_sendTransaction", { from: account, ...call, gas: numberToHex(gas!) })) as Hash;
		const result = await waitForResult(hash, this.chainId, [this.source]);
		if (result === "success") return check(true, "sent");
		const [tx, receipt] = (await Promise.all([
			this.rpc("eth_getTransactionByHash", hash),
			this.rpc("eth_getTransactionReceipt", hash),
		])) as any[];
		check(false, `transaction of ${account}: ${result}, used ${Number(receipt?.gasUsed)} of ${Number(tx?.gas)} gas`);
	}

	async balance(token: Address, account: Address): Promise<bigint> {
		const reader = new Reader(this.chainId, [this.source]);
		const read = reader.add(token, erc20Abi, "balanceOf", [account]);
		await reader.run();
		return read.value!;
	}

	/** Runs the call and returns how much of each token the account gained. */
	async gains(account: Address, tokens: Address[], call: Call): Promise<bigint[]> {
		const before = await Promise.all(tokens.map((t) => this.balance(t, account)));
		await this.send(account, call);
		const after = await Promise.all(tokens.map((t) => this.balance(t, account)));
		return after.map((a, i) => a - before[i]);
	}

	/** Takes ZCHF from the savings module, which holds enough. */
	give = (to: Address, amount: bigint) => this.transfer(main.savingsReferral, main.frankencoin, to, amount);

	transfer(from: Address, token: Address, to: Address, amount: bigint) {
		return this.send(from, { to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }) });
	}

	async wait(seconds: number) {
		await this.rpc("evm_increaseTime", seconds);
		await this.rpc("evm_mine");
	}
}

const isExitable = (p: PositionAsset, now: number) =>
	p.collateralBalance! > 0n && p.challengedAmount === 0n && (p.cooldown! < now || (p.closed && p.version === 1));

/** Asks the real chain whether each position can be emptied, and compares that with what the app would say. */
async function allPositions(assets: Assets[]) {
	const queue = assets.flatMap((a) => a.positions.map((p) => ({ a, p })));
	const counts: Record<string, number> = {};
	await Promise.all(
		Array.from({ length: 5 }, async () => {
			for (let item = queue.shift(); item; item = queue.shift()) {
				const { a, p } = item;
				if (p.collateralBalance === 0n) continue;
				const state = p as PositionState;
				const zchf = a.zchf!;
				const expected = !isExitable(p, Number(a.stats.timestamp)) ? "blocked" : p.repayAmount! > zchf ? "short of ZCHF" : "ok";
				const run = (amount: bigint) =>
					exitPosition(p.address, state, amount, 1, getSources(1)).then((c) => simulate(c, a.account, 1, getSources(1)));
				const why = await reason(run(p.collateralBalance!));
				if (
					why &&
					expected === "ok" &&
					(await isTokenRefusing(
						{ token: p.collateral!.address, from: p.address, amount: p.collateralBalance! },
						a.account,
						1,
						getSources(1)
					))
				) {
					counts["token refuses"] = (counts["token refuses"] ?? 0) + 1;
					continue;
				}
				check((why === "") === (expected === "ok"), `${p.address} expected "${expected}", got "${why}"`);
				counts[expected] = (counts[expected] ?? 0) + 1;
				if (expected !== "short of ZCHF") continue;
				const part = affordableCollateral(state, zchf);
				if (part === 0n) continue;
				check((await reason(run(part))) === "", `${p.address} should allow to withdraw ${part}`);
				counts["part affordable"] = (counts["part affordable"] ?? 0) + 1;
			}
		})
	);
	console.log("all positions on the real chain:", JSON.stringify(counts));
}

async function positionExits(fork: Fork, assets: Assets[]) {
	const all = assets.flatMap((a) => a.positions.map((p) => ({ a, p, s: p as PositionState })));
	const now = Number(assets[0].stats.timestamp);
	// not the fake or restricted tokens, those are part of allPositions
	const usable = all.filter(({ p }) => isExitable(p, now) && isKnownToken(p.collateral!.address));
	const samples = {
		"open position": usable.find(({ p }) => !p.closed && p.expiration! > now && p.minted! > 0n),
		"expired position": usable.find(({ p }) => !p.closed && p.expiration! <= now && p.minted! > 0n),
		"closed V1 position": usable.find(({ p }) => p.closed && p.version === 1),
		"closed V2 position": usable.find(({ p }) => p.closed && p.version === 2),
		"open V1 position": usable.find(({ p }) => !p.closed && p.version === 1),
	};
	for (const [name, sample] of Object.entries(samples)) {
		if (!sample) {
			console.log(`none ${name}`);
			continue;
		}
		const { a, p, s } = sample;
		await fork.isolated(`${name}: everything`, async () => {
			await fork.give(a.account, s.repayAmount + 1n);
			const call = await exitPosition(p.address, s, s.collateralBalance, 1, [fork.source]);
			const [coll, zchf] = await fork.gains(a.account, [p.collateral!.address, main.frankencoin], call);
			check(near(coll, s.collateralBalance), `${name}: collateral ${coll}, expected ${s.collateralBalance}`);
			check(near(-zchf, s.repayAmount), `${name}: paid ${-zchf}, expected ${s.repayAmount}`);
		});
	}
	const { a, p, s } = samples["open position"]!;
	await fork.isolated("open position: only what the ZCHF allows", async () => {
		const funds = s.repayAmount / 3n;
		const own = await fork.balance(main.frankencoin, a.account);
		if (own > 0n) await fork.transfer(a.account, main.frankencoin, main.savingsReferral, own);
		const all = await exitPosition(p.address, s, s.collateralBalance, 1, [fork.source]);
		check((await reason(simulate(all, a.account, 1, [fork.source]))).includes("not enough ZCHF"), "missing ZCHF should be named");
		await fork.give(a.account, funds);
		const amount = affordableCollateral(s, funds);
		const { cost } = planPosition(s, amount);
		check(amount > 0n && cost <= funds, `cost ${cost} exceeds the funds ${funds}`);
		const call = await exitPosition(p.address, s, amount, 1, [fork.source]);
		const [coll, zchf] = await fork.gains(a.account, [p.collateral!.address, main.frankencoin], call);
		check(near(coll, amount) && near(-zchf, cost), `partial: got ${coll} for ${-zchf}, expected ${amount} for ${cost}`);
		check(
			(await reason(exitPosition(p.address, s, amount, 1, [fork.source]))).includes("has changed"),
			"outdated values should be refused"
		);
	});
}

async function challengeExits(fork: Fork, assets: Assets[]) {
	const now = Number(assets[0].stats.timestamp);
	const usable = assets.flatMap((a) => a.positions.map((p) => ({ a, p, s: p as PositionState }))).filter(({ p }) => isExitable(p, now));

	// The challenger gets collateral from the owner of the challenged position.
	const target = usable.find(
		({ p }) =>
			!p.closed && p.version === 2 && p.expiration! > now + 30 * DAY && p.minted! > 0n && p.collateralBalance! >= p.minimumCollateral!
	)!;
	const hub = main.mintingHubV2;
	const challenger: Address = "0x000000000000000000000000000000000000c4a1";
	const collateral = target.p.collateral!;
	const size = target.s.minimumCollateral;
	const startChallenge = async (): Promise<ChallengeAsset> => {
		await fork.give(target.a.account, target.s.repayAmount);
		const spare = (await fork.balance(collateral.address, target.a.account)) + target.s.collateralBalance - size;
		check(spare >= size, "test needs a larger position");
		const extra = target.s.collateralBalance - size;
		await fork.send(target.a.account, await exitPosition(target.p.address, target.s, extra, 1, [fork.source]));
		await fork.transfer(target.a.account, collateral.address, challenger, size);
		await fork.send(challenger, {
			to: collateral.address,
			data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [hub, size] }),
		});
		const reader = new Reader(1, [fork.source]);
		const next = range(20, 200).map((n) => reader.add(hub, MintingHubV2ABI, "challenges", [BigInt(n)]));
		await reader.run();
		const number = 20 + next.filter((r) => r.status === "ok").length;
		const data = encodeFunctionData({
			abi: MintingHubV2ABI,
			functionName: "challenge",
			args: [target.p.address, size, target.s.price],
		});
		await fork.send(challenger, { to: hub, data });
		await fork.wait(60);
		const found = await fork.lookup(challenger);
		check(found.challenges.length === 1 && found.challenges[0].number === number, "the challenge should be found");
		return found.challenges[0];
	};
	await fork.isolated("challenge: cancel in time, blocked position, too late", async () => {
		const c = await startChallenge();
		const blocked = parseAbi(["function withdrawCollateral(address,uint256)"]);
		const call = {
			to: target.p.address,
			data: encodeFunctionData({ abi: blocked, functionName: "withdrawCollateral", args: [target.a.account, 1n] }),
		};
		check(
			(await reason(simulate(call, target.a.account, 1, [fork.source]))).includes("being challenged"),
			"a challenged position should be blocked"
		);
		const cancel = await cancelChallenge(c, 1, [fork.source]);
		const [coll, zchf] = await fork.gains(challenger, [collateral.address, main.frankencoin], cancel);
		check(near(coll, size) && zchf === 0n, `cancelled: got ${coll}, expected ${size}`);
	});
	await fork.isolated("postponed return", async () => {
		const c = await startChallenge();
		await fork.wait(c.cancellableUntil! - c.start);
		check((await reason(cancelChallenge(c, 1, [fork.source]))).includes("too late"), "a late cancel should be refused");
		const bidder: Address = "0x000000000000000000000000000000000000b1d0";
		await fork.give(bidder, (size * target.s.price * 2n) / 10n ** 18n);
		const data = encodeFunctionData({ abi: MintingHubV2ABI, functionName: "bid", args: [c.number, size, true] });
		await fork.send(bidder, { to: hub, data });
		const { pendingReturns } = await fork.lookup(challenger);
		check(pendingReturns.length === 1 && pendingReturns[0].amount === size, "the postponed return should be found");
		const [coll] = await fork.gains(challenger, [collateral.address], claimReturn(pendingReturns[0], challenger));
		check(near(coll, size), `claimed ${coll}, expected ${size}`);
	});
}

async function savingsExits(fork: Fork, ranked: any[]) {
	for (const module of [main.savingsV2, main.savingsReferral]) {
		const name = module === main.savingsV2 ? "old savings" : "savings";
		const saver: Address | undefined = ranked.find(
			(r) => r.chainId === 1 && r.module.toLowerCase() === module.toLowerCase() && BigInt(r.balance) > 10n ** 18n
		)?.account;
		if (saver) {
			const { savings } = await findAssets(1, saver, getSources(1));
			const s = savings.find((x) => x.module === module)!;
			const total = s.saved! + s.interest!;
			await fork.isolated(`${name}: part, then everything`, async () => {
				const half = total / 2n;
				const [first] = await fork.gains(saver, [main.frankencoin], exitSavings(s, saver, half));
				await fork.wait(60);
				const [rest] = await fork.gains(saver, [main.frankencoin], exitSavings(s, saver));
				check(first === half, `${name}: got ${first}, expected ${half}`);
				check(near(first + rest, total, 100n), `${name}: got ${first + rest}, expected ${total}`);
			});
		} else console.log(`none ${name}`);
		await fork.isolated(`${name}: right after a deposit`, async () => {
			const user: Address = "0x000000000000000000000000000000000000a11c";
			const amount = 100n * 10n ** 18n;
			await fork.give(user, amount);
			for (const [to, data] of [
				[main.frankencoin, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [module, amount] })],
				[module, encodeFunctionData({ abi: SavingsABI, functionName: "save", args: [amount] })],
			] as const) {
				const why = await reason(fork.send(user, { to, data }));
				if (why) return console.log(`     deposit not possible: ${why}`);
			}
			const why = await reason(simulate(exitSavings({ module }, user), user, 1, [fork.source]));
			console.log(`     withdrawal: ${why || "possible"}`);
			check(why.includes("locked") === (module === main.savingsV2), `${name}: lock is not as expected: "${why}"`);
		});
	}
}

async function equityExits(fork: Fork, accounts: Address[]) {
	const holder = async (token: Address) => {
		const reader = new Reader(1, getSources(1));
		const reads = accounts.map((a) => reader.add(token, erc20Abi, "balanceOf", [a]));
		await reader.run();
		return accounts.filter((_, i) => (reads[i].value ?? 0n) > 1000n);
	};
	const [fps, fcs, vault] = await Promise.all([main.equity, main.fcs, main.svZCHF].map(holder));
	const share = async (account: Address, symbol: string) =>
		(await findAssets(1, account, getSources(1))).shares.find((s) => s.symbol === symbol)!;

	const sellers = await Promise.all(fps.map((a) => share(a, "FPS")));
	const index = sellers.findIndex((s) => s.canRedeem);
	await fork.isolated("FPS: sell half", async () => {
		const amount = sellers[index].balance! / 2n;
		const expected = await shareProceeds("FPS", amount, 1, [fork.source]);
		const [zchf, shares] = await fork.gains(
			fps[index],
			[main.frankencoin, main.equity],
			sellShares("FPS", fps[index], amount, expected)
		);
		check(near(zchf, expected, 10n) && -shares === amount, `FPS: got ${zchf}, expected ${expected}`);
		check(
			(await reason(simulate(sellShares("FPS", fps[index], amount, expected * 2n), fps[index], 1, [fork.source]))) !== "",
			"minimum"
		);
	});
	await fork.isolated("WFPS: unwrap half, sell the rest after the holding period", async () => {
		const account = fps[index];
		const balance = sellers[index].balance!;
		const approve = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [main.wFPS, balance] });
		await fork.send(account, { to: main.equity, data: approve });
		const wrap = encodeFunctionData({ abi: FPSWrapperABI, functionName: "wrap", args: [balance] });
		await fork.send(account, { to: main.wFPS, data: wrap });

		const half = balance / 2n;
		const [got] = await fork.gains(account, [main.equity], unwrapShares("WFPS", half));
		check(got === half, `WFPS: unwrapped ${got}, expected ${half}`);
		await fork.wait(91 * DAY);
		const expected = await shareProceeds("WFPS", balance - half, 1, [fork.source]);
		const [zchf] = await fork.gains(account, [main.frankencoin], sellShares("WFPS", account, balance - half, expected));
		check(near(zchf, expected, 10n), `WFPS: got ${zchf}, expected ${expected}`);
	});
	const unwrappable = await Promise.all(fcs.map((a) => share(a, "FCS")));
	const i = unwrappable.findIndex((s) => s.canUnwrap);
	await fork.isolated("FCS: unwrap; redeem", async () => {
		const amount = unwrappable[i].balance!;
		const why = await reason(simulate(sellShares("FCS", fcs[i], amount, 0n), fcs[i], 1, [fork.source]));
		console.log(`     redemption: ${why || "possible"}`);
		check((why === "") === unwrappable[i].canRedeem, "FCS: redemption is not as expected");
		const [got] = await fork.gains(fcs[i], [main.equity], unwrapShares("FCS", amount));
		check(got === amount, `FCS: unwrapped ${got}, expected ${amount}`);
	});
	await fork.isolated("savings vault: everything", async () => {
		const v = (await findAssets(1, vault[0], getSources(1))).vault!;
		const [zchf, shares] = await fork.gains(vault[0], [main.frankencoin, v.vault], exitVault(v, vault[0], v.shares!));
		check(near(zchf, v.value!, 100n) && -shares === v.shares, `vault: got ${zchf}, expected ${v.value}`);
	});
}

async function amplifiedExits(fork: Fork) {
	const { chainId, source } = fork;
	const factory = AMPLIFIERS[chainId];
	const reader = new Reader(chainId, getSources(chainId));
	const owners = range(factory.first, factory.known).map((n) =>
		reader.add(nthContract(factory.address, n), parseAbi(["function owner() view returns (address)"]), "owner")
	);
	await reader.run();
	const accounts = [...new Set(owners.flatMap((o) => (o.status === "ok" ? [o.value] : [])))];
	const found = await Promise.all(accounts.map((o) => findAssets(chainId, o, getSources(chainId))));
	const { account, amplified } = found.find((x) => x.amplified.some((y) => y.borrowed! > 0n))!;
	const a = amplified.find((x) => x.borrowed! > 0n)!;
	const zchf = chainId === 1 ? main.frankencoin : ADDRESS[10].ccipBridgedFrankencoin;
	await fork.isolated(`amplified liquidity on chain ${chainId}: half, then the rest`, async () => {
		const missing = a.borrowed! > a.zchfAmount! ? a.borrowed! - a.zchfAmount! : 0n;
		const own = await fork.balance(zchf, account);
		if (missing > own)
			await fork.transfer(chainId === 1 ? main.savingsReferral : ADDRESS[10].ccipBridgedSavings, zchf, account, missing - own);
		const half = await fork.gains(account, [a.usd.address, zchf], await exitAmplified(a, a.liquidity! / 2n, chainId, [source]));
		const rest = await fork.gains(
			account,
			[a.usd.address, zchf],
			await exitAmplified(a, a.liquidity! - a.liquidity! / 2n, chainId, [source])
		);
		const [usd, net] = [half[0] + rest[0], half[1] + rest[1]];
		// fees come on top, and the price may have moved since the real chain was read
		check(near(usd, a.usdAmount!, 20_000n), `amplified: got ${usd} USD, expected ${a.usdAmount}`);
		check(near(net + a.borrowed!, a.zchfAmount!, 20_000n), `amplified: got ${net + a.borrowed!} ZCHF, expected ${a.zchfAmount}`);
	});
}

(async () => {
	const started = Date.now();
	const ports = [18545, 18546, 18547, 18548, 18549];
	const [{ list }, ranked, optimism, ...forks] = await Promise.all([
		api("/positions/list"),
		api("/savings/core/ranked"),
		Fork.start(10, 18550),
		// spread over two providers, a single one slows down
		...ports.map((port, i) => Fork.start(1, port, [publicRpcUrls(1)[0], publicRpcUrls(1).at(-1)!][i % 2])),
	]);
	const owners = [...new Set(list.filter((p: any) => BigInt(p.collateralBalance) > 0n).map((p: any) => p.owner))] as Address[];
	const assets: Assets[] = [];
	const queue = [...owners];
	await Promise.all(
		Array.from({ length: 5 }, async () => {
			for (let o = queue.shift(); o; o = queue.shift()) assets.push(await findAssets(1, o, getSources(1)));
		})
	);
	const accounts = [...new Set([...list.map((p: any) => p.owner as Address), ...ranked.map((r: any) => r.account as Address)])];
	const only = process.argv[2];
	const run = (name: string, fn: () => Promise<void>) =>
		only && !name.startsWith(only) ? undefined : fn().catch((e) => check(false, e.stack));
	await Promise.all([
		run("all", () => allPositions(assets)),
		run("position", () => positionExits(forks[0], assets)),
		run("challenge", () => challengeExits(forks[1], assets)),
		run("savings", () => savingsExits(forks[2], ranked)),
		run("equity", () => equityExits(forks[3], accounts)),
		run("amplified", () => amplifiedExits(forks[4])),
		run("amplified on Optimism", () => amplifiedExits(optimism)),
	]);
	[optimism, ...forks].forEach((f) => f.stop());
	console.log(`${failures === 0 ? "ALL OK" : `${failures} FAILED`}, ${passed} passed, ${Math.round((Date.now() - started) / 1000)}s`);
	process.exit(failures === 0 ? 0 : 1);
})();
