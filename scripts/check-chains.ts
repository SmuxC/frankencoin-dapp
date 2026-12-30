/**
 * The cases that `check:exits` does not cover: savings on the other networks, wallets with a limited RPC, Safe wallets
 * and withdrawals that are blocked. Runs on local copies of the chains, nothing is sent to a real chain.
 * Needs internet and anvil (https://getfoundry.sh). Run with `yarn check:chains`.
 */
import { Address, concat, encodeErrorResult, encodeFunctionData, erc20Abi, Hash, numberToHex, pad, parseAbi, zeroAddress } from "viem";
import { ADDRESS, ChainId, PositionV2ABI, SavingsABI } from "@frankencoin/zchf";
import { findAssets, PositionAsset } from "../lib/onchain/assets";
import { Reader } from "../lib/onchain/batch";
import { Call, exitPosition, exitSavings, exitVault, PositionState, sellShares, unwrapShares } from "../lib/onchain/exits";
import { isKnownToken } from "../lib/onchain/knownTokens";
import { publicRpcUrls, RpcSource, walletSource } from "../lib/onchain/rpc";
import { gasLimit, revertReason, simulate, waitForResult } from "../lib/onchain/send";
import { check, Fork, near, onFork, reason, results } from "./fork";

const DAY = 86400;
const ONE = 10n ** 18n;
const main = ADDRESS[1];
const USER: Address = "0x000000000000000000000000000000000000a11c";
const VAULT = parseAbi(["function deposit(uint256 assets, address receiver) returns (uint256)"]);

const approve = (to: Address, spender: Address, amount: bigint): Call => ({
	to,
	data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] }),
});

// ------------------------------------------------------------ savings and vault on the other networks

/** The savings module of Sonic was never allowed to pay out interest. If this fails, that has changed. */
const WITHOUT_PERMISSION: ChainId[] = [146];

async function savingsOn(fork: Fork) {
	const { chainId, source } = fork;
	const local = ADDRESS[chainId];
	if ("frankencoin" in local) throw new Error("Ethereum is part of check:exits");
	const { ccipBridgedFrankencoin: zchf, ccipBridgedSavings: module } = local;
	const amount = 1000n * ONE;
	const lookup = () => findAssets(chainId, USER, [source]);
	const give = () => fork.rpc("anvil_dealERC20", USER, zchf, numberToHex(amount));

	await fork.isolated(`chain ${chainId}: savings`, async () => {
		await give();
		await fork.send(USER, approve(zchf, module, amount));
		await fork.send(USER, { to: module, data: encodeFunctionData({ abi: SavingsABI, functionName: "save", args: [amount] }) });
		const why = await reason(simulate(exitSavings({ module }, USER), USER, chainId, [source]));
		check(why === "", `new savings should not be locked: ${why}`);

		await fork.wait(100 * DAY);
		const { savings, problems } = await lookup();
		check(savings.length === 1 && problems.length === 0, `lookup: ${savings.length} found, ${problems.join()}`);
		const [s] = savings;
		check(s.saved === amount && s.interest! > 0n && s.lockedUntil === 0, `lookup: ${s.saved} saved, ${s.interest} interest`);
		check(s.isBlocked === WITHOUT_PERMISSION.includes(chainId), `lookup: should ${s.isBlocked ? "not " : ""}be shown as blocked`);
		if (WITHOUT_PERMISSION.includes(chainId)) {
			for (const part of [undefined, amount / 2n]) {
				const refused = await reason(simulate(exitSavings(s, USER, part), USER, chainId, [source]));
				check(refused.includes("no permission to pay out interest"), `should be refused: "${refused}"`);
			}
			return;
		}
		const total = s.saved! + s.interest!;
		const [half] = await fork.gains(USER, [zchf], exitSavings(s, USER, total / 2n));
		// Right after a withdrawal there is no interest, so the estimate is without the cost of paying it out.
		const everything = exitSavings(s, USER);
		const gas = await gasLimit(everything, USER, chainId, [source]);
		const before = await fork.balance(zchf, USER);
		await fork.rpc("evm_increaseTime", 60);
		const hash = (await fork.rpc("eth_sendTransaction", { from: USER, ...everything, gas: numberToHex(gas!) })) as Hash;
		await fork.mined(hash);
		check((await waitForResult(hash, USER, chainId, [source]))?.status === "success", `gas limit ${gas} should be enough`);
		const rest = (await fork.balance(zchf, USER)) - before;
		check(half === total / 2n && near(half + rest, total, 10n), `got ${half} and ${rest}, expected ${total}`);
		check((await lookup()).savings.length === 0, "nothing should be left");
	});

	const vault = "svZCHF" in local ? local.svZCHF : undefined;
	if (!vault) return;
	await fork.isolated(`chain ${chainId}: savings vault`, async () => {
		await give();
		await fork.send(USER, approve(zchf, vault, amount));
		await fork.send(USER, { to: vault, data: encodeFunctionData({ abi: VAULT, functionName: "deposit", args: [amount, USER] }) });
		await fork.wait(100 * DAY);
		const found = (await lookup()).vault!;
		check(found.value! > amount, `worth ${found.value}, expected more than ${amount}`);
		const half = found.shares! / 2n;
		const [first, sold] = await fork.gains(USER, [zchf, vault], exitVault(found, USER, half));
		const [rest] = await fork.gains(USER, [zchf], exitVault(found, USER, found.shares! - half));
		check(-sold === half && near(first + rest, found.value!, 100n), `got ${first} and ${rest}, expected ${found.value}`);
		check((await fork.balance(vault, USER)) === 0n, "no shares should be left");
	});
}

// ------------------------------------------------------------ wallets with a limited RPC

/** A wallet around the fork. `behave` may throw what the wallet would throw, before or after the node was asked. */
function wallet(node: RpcSource, behave: (method: string, params: any, ask: () => Promise<unknown>) => Promise<unknown>) {
	const used: Record<string, number> = {};
	const request = async ({ method, params = [] }: { method: string; params?: any }) => {
		const answer = await behave(method, params, () => node.request(method, params));
		used[method] = (used[method] ?? 0) + 1;
		return answer;
	};
	return { source: walletSource({ request }, 1, "test wallet"), used };
}

const refuse = (message: string, code = -32603) => Promise.reject(Object.assign(new Error(message), { code }));
const sizeLimit = (bytes: number) => (_: string, params: any, ask: () => Promise<unknown>) =>
	JSON.stringify(params).length / 2 > bytes ? refuse("request entity too large", -32600) : ask();

async function limitedWallets(fork: Fork, half: 0 | 1) {
	const amount = 1000n * ONE;
	const wallets: Record<string, { behave: Parameters<typeof wallet>[1]; reads: "wallet" | "next"; alone?: boolean }> = {
		"up to 64 KB per request, no other RPC": { behave: sizeLimit(64_000), reads: "wallet", alone: true },
		"up to 8 KB per request": { behave: sizeLimit(8_000), reads: "next" },
		"can only sign": { behave: (m, _, ask) => (m === "eth_chainId" ? ask() : refuse("Method not supported", -32601)), reads: "next" },
		"no gas estimate": { behave: (m, _, ask) => (m === "eth_estimateGas" ? refuse("Method not supported") : ask()), reads: "wallet" },
		"on another network": { behave: async (m, _, ask) => (m === "eth_chainId" ? "0xa" : ask()), reads: "next" },
	};
	for (const [name, { behave, reads, alone }] of Object.entries(wallets).filter((_, i) => i % 2 === half)) {
		await fork.isolated(`wallet: ${name}`, async () => {
			const { savingsReferral: module, frankencoin } = main;
			await fork.give(USER, amount);
			await fork.send(USER, { to: module, data: encodeFunctionData({ abi: SavingsABI, functionName: "save", args: [amount] }) });
			let used: Record<string, number> = {};
			const assets = await fork.lookup(USER, (node) => {
				const w = wallet(node, behave);
				used = w.used;
				return alone ? [w.source] : [w.source, node];
			});
			check((assets.stats.kind === "wallet") === (reads === "wallet"), `lookup was read from ${assets.stats.label}`);
			check(assets.savings.length === 1 && assets.problems.length === 0, "lookup should find the savings");

			const w = wallet(fork.source, behave);
			const sources = alone ? [w.source] : [w.source, fork.source];
			const call = exitSavings(assets.savings[0], USER);
			await simulate(call, USER, 1, sources);
			const gas = await gasLimit(call, USER, 1, sources);
			check(gas !== undefined && gas > 50_000n, `gas limit ${gas}`);
			const before = await fork.balance(frankencoin, USER);
			const hash = (await fork.rpc("eth_sendTransaction", { from: USER, ...call, gas: numberToHex(gas!) })) as Hash;
			check((await waitForResult(hash, USER, 1, sources))?.status === "success", "should be confirmed");
			check((await fork.balance(frankencoin, USER)) - before === amount, "should be paid out");
			console.log(
				`     ${name}: ${assets.stats.requests} lookup requests, answered by the wallet: ${JSON.stringify(used)}, then`,
				w.used
			);
		});
	}

	if (half === 0) return;

	// Wallets that hide the reason of a refusal, and the ones that wrap it
	const why = async (behave: Parameters<typeof wallet>[1], alone = false) => {
		const { source } = wallet(fork.source, behave);
		const call = sellShares("FCS", USER, ONE, 0n);
		return reason(simulate(call, USER, 1, alone ? [source] : [source, fork.source]));
	};
	const known = await why((_, __, ask) => ask(), true);
	check(known !== "" && !known.includes("without giving"), `the reason should be known: "${known}"`);
	for (const message of ["execution reverted", "Internal JSON-RPC error."]) {
		const hide = (_: string, __: any, ask: () => Promise<unknown>) => ask().catch(() => refuse(message));
		check((await why(hide)) === known, `"${message}": the next source should give the reason`);
		check((await why(hide, true)) !== "", `"${message}": nothing should be sent`);
	}
	const data = encodeErrorResult({ abi: PositionV2ABI, errorName: "Hot" });
	const shapes = {
		plain: { data },
		"MetaMask, nested": { code: -32603, data: { code: 3, message: "execution reverted", data } },
		"MetaMask, original error": { data: { originalError: { code: 3, data } } },
		Nethermind: { data: `Reverted ${data}` },
		ethers: { info: { error: { code: 3, data } } },
		cause: { cause: { cause: { data } } },
	};
	for (const [name, error] of Object.entries(shapes)) check(!!revertReason(error)?.includes("cooldown"), `reason nested as in ${name}`);
	check(revertReason({ code: -32603, message: "Internal JSON-RPC error." }) === undefined, "a connection problem is not a refusal");
	console.log(`${"ok  "} wallets that hide or wrap the reason: "${known}"`);
}

// ------------------------------------------------------------ Safe

const SAFE = parseAbi([
	"function VERSION() view returns (string)",
	"function nonce() view returns (uint256)",
	"function getOwners() view returns (address[])",
	"function getThreshold() view returns (uint256)",
	"function getTransactionHash(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, uint256 nonce) view returns (bytes32)",
	"function approveHash(bytes32 hash)",
	"function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) returns (bool)",
]);
/** Owners of positions when this was written, each with another version of the contract. */
const SAFES: Address[] = [
	"0xF06016D822943C42e3Cb7FC3a6A3B1889C1045f8", // 1.1.1
	"0x16EC56B79ac4881FdDc1536Acb67b9609Ed13281", // 1.4.1
	"0x40cB9E8700f6efB0CcF3FaAcd67b06C6BEBB29A7", // 1.5.0
];

async function safes(fork: Fork) {
	for (const safe of SAFES) {
		const reader = new Reader(1, [fork.source]);
		const [version, threshold, owners] = [
			reader.add(safe, SAFE, "VERSION"),
			reader.add(safe, SAFE, "getThreshold"),
			reader.add(safe, SAFE, "getOwners"),
		];
		await reader.run();
		const signers = [...owners.value!].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)).slice(0, Number(threshold.value));

		/** The owners sign, one of them sends it. `gas` becomes the gas limit of the call inside, as in the Safe app. */
		const execute = async (call: Call, gas = 0n) => {
			const args = [call.to, 0n, call.data, 0, gas, 0n, 0n, zeroAddress, zeroAddress] as const;
			const r = new Reader(1, [fork.source]);
			const nonce = r.add(safe, SAFE, "nonce");
			await r.run();
			const hash = r.add(safe, SAFE, "getTransactionHash", [...args, nonce.value!]);
			await r.run();
			for (const s of signers)
				await fork.send(s, { to: safe, data: encodeFunctionData({ abi: SAFE, functionName: "approveHash", args: [hash.value!] }) });
			const signatures = concat(signers.map((s) => concat([pad(s), pad("0x"), "0x01"])));
			const data = encodeFunctionData({ abi: SAFE, functionName: "execTransaction", args: [...args, signatures] });
			const sent = (await fork.rpc("eth_sendTransaction", { from: signers[0], to: safe, data, gas: numberToHex(2_000_000) })) as Hash;
			await fork.mined(sent);
			return sent;
		};
		await fork.isolated(`Safe ${version.value}: withdraw, and notice a failure`, async () => {
			const amount = 100n * ONE;
			const save = parseAbi(["function save(address owner, uint192 amount)"]);
			await fork.give(USER, amount);
			await fork.send(USER, {
				to: main.savingsReferral,
				data: encodeFunctionData({ abi: save, functionName: "save", args: [safe, amount] }),
			});
			const s = (await fork.lookup(safe)).savings.find((x) => x.module === main.savingsReferral)!;
			const call = exitSavings(s, safe);
			await simulate(call, safe, 1, [fork.source]);
			check((await gasLimit(call, safe, 1, [fork.source])) === undefined, "a Safe should not get a gas limit");
			const before = await fork.balance(main.frankencoin, safe);
			check((await waitForResult(await execute(call), safe, 1, [fork.source]))?.status === "success", "should be confirmed");
			const got = (await fork.balance(main.frankencoin, safe)) - before;
			check(near(got, s.saved! + s.interest!, 100n), `got ${got}, expected ${s.saved! + s.interest!}`);

			const failing = sellShares("FCS", safe, ONE, 0n);
			for (const gas of [0n, 500_000n]) {
				const hash = await execute(failing, gas);
				const { status } = (await fork.rpc("eth_getTransactionReceipt", hash)) as { status: string };
				console.log(`     inner gas limit ${gas}: the withdrawal fails, status of the transaction ${Number(status)}`);
				check(
					(await waitForResult(hash, safe, 1, [fork.source]))?.status === "reverted",
					`inner gas ${gas}: failure should be noticed`
				);
			}
		});
	}
	await fork.isolated("account with a delegated contract (EIP-7702)", async () => {
		await fork.rpc("anvil_setCode", USER, concat(["0xef0100", main.frankencoin]));
		const gas = await gasLimit(exitSavings({ module: main.savingsReferral }, USER), USER, 1, [fork.source]);
		check(gas !== undefined, "should get a gas limit like any other account");
	});
}

// ------------------------------------------------------------ blocked for now

async function blocked(fork: Fork) {
	const { list } = await (await fetch("https://api.frankencoin.com/positions/list", { signal: AbortSignal.timeout(20_000) })).json();
	const now = Date.now() / 1000;
	const target = list.find(
		(p: any) =>
			p.version === 2 &&
			!p.closed &&
			!p.denied &&
			BigInt(p.minted) > 0n &&
			p.start < now &&
			p.cooldown < now &&
			p.expiration > now + 30 * DAY &&
			BigInt(p.challengedAmount ?? 0) === 0n &&
			isKnownToken(p.collateral)
	);
	const owner = target.owner as Address;
	const read = async () => {
		const found = (await fork.lookup(owner)).positions.find((p) => p.address.toLowerCase() === target.position.toLowerCase())!;
		return found as PositionAsset & PositionState;
	};
	await fork.isolated("position in its cooldown", async () => {
		const before = await read();
		const price = before.price + before.price / 100n;
		await fork.send(owner, {
			to: before.address,
			data: encodeFunctionData({ abi: PositionV2ABI, functionName: "adjustPrice", args: [price] }),
		});
		const p = await read();
		const stamp = Number((await new Reader(1, [fork.source]).run()).timestamp);
		check(p.price === price && p.cooldown! > stamp, `the lookup should show the cooldown: until ${p.cooldown}, now ${stamp}`);
		await fork.give(owner, p.repayAmount + 1n);
		const all = await exitPosition(p.address, p, p.collateralBalance, 1, [fork.source]);
		const why = await reason(simulate(all, owner, 1, [fork.source]));
		check(why.includes("cooldown"), `should name the cooldown: "${why}"`);
		await fork.wait(p.cooldown! - stamp + 60);
		const later = await read();
		const call = await exitPosition(p.address, later, later.collateralBalance, 1, [fork.source]);
		await fork.give(owner, later.repayAmount / 100n + ONE);
		const [got] = await fork.gains(owner, [p.collateral!.address], call);
		check(near(got, later.collateralBalance), `after the cooldown: got ${got}, expected ${later.collateralBalance}`);
	});

	await fork.isolated("FPS and FCS that were just bought", async () => {
		// both contracts hold the other tokens they need, so they can be the ones that send
		await fork.transfer(main.wFPS, main.equity, USER, 2n * ONE);
		const fcsHolder: Address = "0x963eC454423CD543dB08bc38fC7B3036B425b301";
		await fork.transfer(fcsHolder, main.fcs, USER, ONE);
		const { shares } = await fork.lookup(USER);
		const [fps, fcs] = ["FPS", "FCS"].map((x) => shares.find((s) => s.symbol === x)!);
		check(fps.canRedeem === false, "FPS should not be sellable yet");
		check(fcs.canUnwrap === false, "FCS should not be unwrappable yet");
		const sell = await reason(simulate(sellShares("FPS", USER, ONE, 0n), USER, 1, [fork.source]));
		const unwrap = await reason(simulate(unwrapShares("FCS", ONE), USER, 1, [fork.source]));
		console.log(`     sell FPS: ${sell}\n     unwrap FCS: ${unwrap}`);
		check(sell !== "" && unwrap.includes("long enough"), "both should be refused");
		await fork.wait(91 * DAY);
		check((await fork.lookup(USER)).shares.find((s) => s.symbol === "FPS")!.canRedeem === true, "FPS should be sellable after 90 days");
		const [got] = await fork.gains(USER, [main.frankencoin], sellShares("FPS", USER, ONE, 0n));
		check(got > 0n, "FPS should be sold after 90 days");
	});
}

(async () => {
	const started = Date.now();
	const only = process.argv[2];
	const mainnet = [publicRpcUrls(1)[0], publicRpcUrls(1).at(-1)!];
	const parts: [string, ChainId, (fork: Fork) => Promise<void>][] = [
		...([10, 100, 137, 146, 8453, 42161, 43114] as ChainId[]).map((id) => [`savings ${id}`, id, savingsOn] as any),
		["wallets 1", 1, (fork) => limitedWallets(fork, 0)],
		["wallets 2", 1, (fork) => limitedWallets(fork, 1)],
		["safe", 1, safes],
		["blocked", 1, blocked],
	];
	await Promise.all(
		parts.map(async ([name, chainId, run], i) => {
			if (only && !name.startsWith(only)) return;
			const urls = chainId === 1 ? [mainnet[i % 2], mainnet[(i + 1) % 2]] : undefined;
			await onFork(name, chainId, 18700 + i, run, urls);
		})
	);
	if (results.passed === 0) check(false, "nothing was checked");
	const { passed, failures } = results;
	console.log(`${failures === 0 ? "ALL OK" : `${failures} FAILED`}, ${passed} passed, ${Math.round((Date.now() - started) / 1000)}s`);
	process.exit(failures === 0 ? 0 : 1);
})();
