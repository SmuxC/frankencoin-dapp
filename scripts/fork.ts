/** Local copies of the chains for the checks. Nothing is sent to a real chain. Needs anvil (https://getfoundry.sh). */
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
	toFunctionSelector,
} from "viem";
import { ADDRESS, ChainId } from "@frankencoin/zchf";
import { Assets, findAssets } from "../lib/onchain/assets";
import { Reader } from "../lib/onchain/batch";
import { Call } from "../lib/onchain/exits";
import { ethCall, getSources, httpSource, publicRpcUrls, RpcSource } from "../lib/onchain/rpc";
import { gasLimit, simulate, waitForResult } from "../lib/onchain/send";

/** counts the failures of each scenario, several run at the same time */
const scope = new AsyncLocalStorage<{ failures: number }>();
export const results = { passed: 0, failures: 0 };

export const check = (ok: boolean, what: string) => {
	ok ? results.passed++ : results.failures++;
	if (ok) return;
	const current = scope.getStore();
	if (current) current.failures++;
	console.log(`  FAIL ${what}`);
};
export const near = (a: bigint, b: bigint, ppm = 0n) => (a > b ? a - b : b - a) <= 2n + (b * ppm) / 1_000_000n;
export const reason = (p: Promise<unknown>) =>
	p.then(
		() => "",
		(e) => String(e.message)
	);

/** The provider behind the fork stopped serving its block or is too slow, as free ones sometimes are. Says nothing about the app. */
export const isForkLost = (e: any) =>
	/Fork Error|(error|answered) 429|^fork of chain|127\.0\.0\.1:\d+ cannot be reached|no slot found|could not be checked/.test(
		String(e?.message)
	);

/** A local copy of a chain, on which any account can sign. */
export class Fork {
	private constructor(readonly chainId: ChainId, readonly source: RpcSource, private process: ChildProcess) {}

	static async start(chainId: ChainId, port: number, url = publicRpcUrls(chainId)[0]): Promise<Fork> {
		const local = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
		const args = ["--fork-url", url, "--port", String(port), "--silent", "--disable-block-gas-limit"];
		const child = spawn(existsSync(local) ? local : "anvil", args, { stdio: "ignore" });
		child.on("error", () => (console.log("anvil could not be started, see https://getfoundry.sh"), process.exit(1)));
		process.setMaxListeners(30).on("exit", () => child.kill());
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
	async lookup(account: Address, sources = (fork: RpcSource) => [fork]): Promise<Assets> {
		const real = getSources(this.chainId)[0];
		const same = ["owner", "collateral", "symbol", "decimals"].map((name) => toFunctionSelector(`function ${name}()`));
		const aggregate = async (source: RpcSource, to: Address, calls: readonly any[]) => {
			const data = encodeFunctionData({ abi: multicall3Abi, functionName: "aggregate3", args: [calls] });
			return decodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", data: await ethCall(source, to, data) });
		};
		const request = async (method: string, params: any) => {
			if (method !== "eth_call") return this.source.request(method, params);
			const [{ to, data }] = params;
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
		return findAssets(this.chainId, account, sources({ ...this.source, request }));
	}

	/** Undoes everything that happens in `fn`. */
	async isolated(name: string, fn: () => Promise<void>) {
		const snapshot = await this.rpc("evm_snapshot");
		const own = { failures: 0 };
		await scope.run(own, () =>
			fn().catch((e) => {
				if (isForkLost(e)) throw e;
				check(false, `${name}: ${e.message}`);
			})
		);
		await this.rpc("evm_revert", snapshot);
		console.log(`${own.failures === 0 ? "ok  " : "FAIL"} ${name}`);
	}

	/** Same steps as in the app: simulate, send, wait. */
	async send(account: Address, call: Call) {
		await simulate(call, account, this.chainId, [this.source]);
		await this.rpc("anvil_impersonateAccount", account);
		await this.rpc("anvil_setBalance", account, numberToHex(10n ** 19n));
		const gas = await gasLimit(call, account, this.chainId, [this.source]);
		const hash = (await this.rpc("eth_sendTransaction", { from: account, ...call, gas: numberToHex(gas ?? 5_000_000n) })) as Hash;
		await this.mined(hash);
		const result = await waitForResult(hash, account, this.chainId, [this.source]);
		if (result?.status === "success") return check(true, "sent");
		const [tx, receipt] = (await Promise.all([
			this.rpc("eth_getTransactionByHash", hash),
			this.rpc("eth_getTransactionReceipt", hash),
		])) as any[];
		check(false, `transaction of ${account}: ${result?.status}, used ${Number(receipt?.gasUsed)} of ${Number(tx?.gas)} gas`);
	}

	/** Saves the pause between two questions of `waitForResult`. */
	async mined(hash: Hash) {
		for (let i = 0; i < 600 && !(await this.rpc("eth_getTransactionReceipt", hash)); i++) await new Promise((r) => setTimeout(r, 100));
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
	give = (to: Address, amount: bigint) => this.transfer(ADDRESS[1].savingsReferral, ADDRESS[1].frankencoin, to, amount);

	transfer(from: Address, token: Address, to: Address, amount: bigint) {
		return this.send(from, { to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }) });
	}

	async wait(seconds: number) {
		await this.rpc("evm_increaseTime", seconds);
		await this.rpc("evm_mine");
	}
}

/** Free endpoints that also answer for older blocks. The others drop the block of a fork while it is running. */
const KEEP_BLOCKS: Partial<Record<ChainId, string[]>> = {
	10: ["https://optimism.gateway.tenderly.co"],
	8453: ["https://base.gateway.tenderly.co"],
};

/** Runs a part of the checks on a fork of its own. If a provider fails, everything starts again with the next one. */
export async function onFork(name: string, chainId: ChainId, port: number, run: (fork: Fork) => Promise<void>, providers?: string[]) {
	const free = publicRpcUrls(chainId);
	const urls = providers ?? [...(KEEP_BLOCKS[chainId] ?? []), ...free, ...free];
	for (let attempt = 0; ; attempt++) {
		let fork: Fork | undefined;
		try {
			fork = await Fork.start(chainId, port + 20 * attempt, urls[attempt]);
			return await run(fork);
		} catch (e: any) {
			if (!isForkLost(e) || attempt === urls.length - 1) return check(false, `${name}: ${e.stack}`);
			console.log(`     ${name}: again with another provider, ${new URL(urls[attempt]).host} failed: ${e.message.slice(0, 160)}`);
		} finally {
			fork?.stop();
		}
	}
}
