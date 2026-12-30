/**
 * Checks lib/onchain against live data. Read-only, needs internet. Run with `yarn check:lookup`.
 *   1. every position owner and the largest savers, compared with the official API
 *   2. behaviour with RPCs that are limited, broken or on the wrong network
 */
import { Address, Chain, createPublicClient, erc20Abi, Hex, http, parseAbi } from "viem";
import { ADDRESS, ChainId, FrankencoinABI, PositionV2ABI, SavingsABI, SupportedChainsMap } from "@frankencoin/zchf";
import { Assets, findAssets } from "../lib/onchain/assets";
import { AMPLIFIERS, POSITION_FACTORIES } from "../lib/onchain/addresses";
import { Reader } from "../lib/onchain/batch";
import { ethCall, getSources, httpSource, publicRpcUrls, RpcSource, urlSource, walletSource } from "../lib/onchain/rpc";

const API = "https://api.frankencoin.com";
const CONCURRENCY = 4;
let failures = 0;

const check = (ok: boolean, what: string) => {
	if (!ok) failures++;
	if (!ok) console.log(`  FAIL ${what}`);
};
let outdated = 0;

/** The API can lag behind. If it differs, a plain read through another RPC decides. */
async function compare(ours: bigint | undefined, theirs: unknown, onChain: () => Promise<bigint | number>, what: string) {
	if (BigInt(theirs as string) === ours) return;
	const actual = BigInt(await onChain());
	if (actual === ours) outdated++;
	else check(false, `${what}: ${ours}, API ${theirs}, chain ${actual}`);
}
const direct = (chainId: number) =>
	createPublicClient({ chain: SupportedChainsMap[chainId as ChainId] as Chain, transport: http(publicRpcUrls(chainId).at(-1)) });
const api = async (path: string) => (await fetch(API + path, { signal: AbortSignal.timeout(20_000) })).json();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function each<T>(items: T[], fn: (item: T) => Promise<void>) {
	const queue = [...items];
	await Promise.all(
		Array.from({ length: CONCURRENCY }, async () => {
			for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
				await fn(item).catch((e) => check(false, `${JSON.stringify(item)}: ${e.message}`));
			}
		})
	);
}

async function positions() {
	const list: any[] = (await api("/positions/list")).list;
	const relevant = list.filter((p) => BigInt(p.collateralBalance) > 0n || BigInt(p.minted) > 0n);
	const owners = [...new Set(relevant.map((p) => p.owner.toLowerCase()))] as Address[];
	const requests: number[] = [];
	let count = 0;

	await each(owners, async (owner) => {
		const assets = await findAssets(1, owner, getSources(1));
		requests.push(assets.stats.requests);
		check(assets.problems.length === 0, `${owner}: ${assets.problems.join()}`);
		const expected = relevant.filter((p) => same(p.owner, owner));
		check(expected.length === assets.positions.length, `${owner}: ${assets.positions.length} positions, API has ${expected.length}`);

		const reader = new Reader(1, getSources(1));
		const reserves = assets.positions.map((p) =>
			reader.add(ADDRESS[1].frankencoin, FrankencoinABI, "calculateAssignedReserve", [p.minted ?? 0n, p.reservePPM ?? 0])
		);
		await reader.run();

		for (const [i, p] of assets.positions.entries()) {
			const e = expected.find((x) => same(x.position, p.address));
			const id = `${owner} ${p.address}`;
			count++;
			check(!!e, `${id}: not in the API`);
			if (!e) continue;
			const read = (functionName: "minted" | "price") => () =>
				direct(1).readContract({ address: p.address, abi: PositionV2ABI, functionName });
			const balance = () =>
				direct(1).readContract({ address: p.collateral!.address, abi: erc20Abi, functionName: "balanceOf", args: [p.address] });
			await compare(p.minted, e.minted, read("minted"), `${id} minted`);
			await compare(p.price, e.price, read("price"), `${id} price`);
			await compare(p.collateralBalance, e.collateralBalance, balance, `${id} collateral`);
			check(e.expiration === p.expiration, `${id}: expiration ${p.expiration}, API ${e.expiration}`);
			// "???" stands for a token whose symbol cannot be read, we show its address instead
			const symbolOk =
				e.collateralSymbol === "???" ? p.collateral?.symbol.startsWith("0x") : e.collateralSymbol === p.collateral?.symbol;
			check(!!symbolOk && e.collateralDecimals === p.collateral?.decimals, `${id}: token`);
			check(reserves[i].status === "ok" && p.minted! - reserves[i].value! === p.repayAmount, `${id}: amount to repay`);
		}
	});
	console.log(
		`positions: ${owners.length} owners, ${count} positions, requests per lookup ${Math.min(...requests)}-${Math.max(...requests)}`
	);
}

async function savings() {
	const ranked: any[] = await api("/savings/core/ranked");
	const found: Assets[] = [];
	await each(ranked, async (r) => {
		const assets = await findAssets(r.chainId as ChainId, r.account, getSources(r.chainId));
		found.push(assets);
		const s = assets.savings.find((x) => same(x.module, r.module));
		check(assets.problems.length === 0, `${r.account} on ${r.chainId}: ${assets.problems.join()}`);
		const saved = () =>
			direct(r.chainId)
				.readContract({ address: r.module, abi: SavingsABI, functionName: "savings", args: [r.account] })
				.then((x) => x[0]);
		await compare(s?.saved ?? 0n, r.balance, saved, `${r.account} on ${r.chainId} savings`);
	});
	console.log(`savings: ${ranked.length} accounts on chains ${[...new Set(found.map((a) => a.stats.chainId))].join(", ")}`);
}

async function chains() {
	const nobody = "0x000000000000000000000000000000000000dEaD";
	await each([1, 10, 100, 137, 146, 8453, 42161, 43114] as ChainId[], async (id) => {
		const assets = await findAssets(id, nobody, getSources(id));
		check(assets.problems.length === 0, `chain ${id}: ${assets.problems.join()}`);
		const working = await Promise.all(
			publicRpcUrls(id).map((url) =>
				findAssets(id, nobody, [httpSource(url)]).then(
					() => `${new URL(url).host} ok`,
					(e) => `${new URL(url).host} NO (${e.message.split(": ").pop().slice(0, 60)})`
				)
			)
		);
		check(
			working.some((w) => w.endsWith("ok")),
			`chain ${id}: no public RPC works`
		);
		console.log(`chain ${id}: ${assets.stats.requests} request(s) | ${working.join(" | ")}`);
	});
}

async function badRpcs() {
	const real = httpSource(publicRpcUrls(1)[0]);
	const owner = (await api("/positions/list")).list.find((p: any) => !p.closed && !p.denied && BigInt(p.minted) > 0n).owner as Address;
	const expected = (await findAssets(1, owner, [real])).positions.length;
	const source = (label: string, call: (to: Address, data: Hex) => Promise<Hex>, isReady?: RpcSource["isReady"]): RpcSource => ({
		kind: "custom",
		label,
		request: (_, [{ to, data }]: any) => call(to, data),
		isReady,
	});

	const limited = source("limited", (to, data) =>
		data.length > 120_000 ? Promise.reject(new Error("too large")) : ethCall(real, to, data)
	);
	const a = await findAssets(1, owner, [limited, real]);
	check(
		a.stats.label === "limited" && a.positions.length === expected && a.problems.length === 0,
		"size limit: should split the request"
	);

	const next = async (name: string, bad: RpcSource) => {
		const r = await findAssets(1, owner, [bad, real]);
		check(r.stats.label === real.label && r.positions.length === expected, `${name}: should use the next source`);
	};
	await next(
		"broken",
		source("broken", () => Promise.reject(new Error("Internal error")))
	);
	await next(
		"garbage",
		source("garbage", async () => "0x1234" as Hex)
	);
	await next(
		"empty",
		source("empty", async () => "0x" as Hex)
	);
	await next("wrong network", httpSource(publicRpcUrls(10)[0], "custom"));

	const provider = (chainId: string) => ({
		request: async ({ method, params }: { method: string; params?: any }) =>
			method === "eth_chainId" ? chainId : ethCall(real, params[0].to, params[0].data),
	});
	await next("wallet on another network", walletSource(provider("0xa"), 1));
	const w = await findAssets(1, owner, [walletSource(provider("0x1"), 1), real]);
	check(w.stats.kind === "wallet" && w.positions.length === expected, "wallet should be used first");

	const socket = urlSource("wss://ethereum-rpc.publicnode.com", "custom");
	const s = await findAssets(1, owner, [socket, real]);
	check(s.stats.kind === "custom" && s.positions.length === expected && s.problems.length === 0, "WebSocket: should be used and agree");
	await next("WebSocket on another network", urlSource("wss://optimism-rpc.publicnode.com", "custom"));
	await next("WebSocket that cannot be reached", urlSource("ws://127.0.0.1:9", "custom"));

	const none = await findAssets(1, owner, [source("broken", () => Promise.reject(new Error("Internal error")))]).then(
		() => "resolved",
		() => "rejected"
	);
	check(none === "rejected", "no working source: must be an error, not an empty result");

	const reader = new Reader(1, [real]);
	const absent = reader.add("0x000000000000000000000000000000000000dEaD", parseAbi(["function owner() view returns (address)"]), "owner");
	const reverted = reader.add(ADDRESS[1].frankencoin, parseAbi(["function doesNotExist() view returns (uint256)"]), "doesNotExist");
	await reader.run();
	check(absent.status === "absent" && reverted.status === "failed", "missing contract and failed read must differ");
	console.log("bad RPCs: done");
}

/** An old release has to find contracts that were created after it. Changes shared state, so it runs last. */
async function oldRelease() {
	const list: any[] = (await api("/positions/list")).list;
	const newest = list.filter((p) => p.version === 2 && BigInt(p.collateralBalance) > 0n).sort((a, b) => b.created - a.created)[0];
	const read = () => findAssets(1, newest.owner, getSources(1));
	const summary = (a: Assets) =>
		[a.positions.map((p) => [p.address, p.collateral?.symbol, p.collateralBalance]), a.amplified.length].flat(3).join();
	const current = await read();

	POSITION_FACTORIES.forEach((f) => ((f.known = 5), (f.knownChallenges = 0)));
	AMPLIFIERS[1].known = 2;
	const old = await read();
	check(
		current.positions.some((p) => same(p.address, newest.position)),
		"newest position should be found"
	);
	check(summary(old) === summary(current) && old.problems.length === 0, "an old release should find the same");
	console.log(`old release: ${old.positions.length} positions, ${old.stats.requests} requests instead of ${current.stats.requests}`);
}

(async () => {
	const started = Date.now();
	await Promise.all([positions(), savings().then(chains), badRpcs()]);
	await oldRelease();
	console.log(`values where the API was outdated and the chain confirmed ours: ${outdated}`);
	console.log(`${failures === 0 ? "ALL OK" : `${failures} FAILED`} in ${Math.round((Date.now() - started) / 1000)}s`);
	process.exit(failures === 0 ? 0 : 1);
})();
