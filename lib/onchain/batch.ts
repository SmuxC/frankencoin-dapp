import {
	Abi,
	Address,
	ContractFunctionArgs,
	ContractFunctionName,
	ContractFunctionReturnType,
	decodeFunctionResult,
	encodeFunctionData,
	Hex,
	multicall3Abi,
	parseAbi,
} from "viem";
import { ethCall, RpcSource, SourceKind, SourceUnavailableError } from "./rpc";

/** Same address on every chain Frankencoin runs on. */
const MULTICALL3: Address = "0xcA11bde05977b3631167028862bE2a173976CA11";
const INFO_ABI = parseAbi([
	"function getChainId() view returns (uint256)",
	"function getBlockNumber() view returns (uint256)",
	"function getCurrentBlockTimestamp() view returns (uint256)",
]);
const INFO_CALLS = (["getChainId", "getBlockNumber", "getCurrentBlockTimestamp"] as const).map((functionName) => ({
	target: MULTICALL3,
	allowFailure: true,
	callData: encodeFunctionData({ abi: INFO_ABI, functionName }),
}));

/** How often a request is halved before the next source is tried. */
const MAX_HALVINGS = 3;

/**
 * Result of one read.
 *   ok      the contract answered
 *   absent  there is no contract at this address
 *   failed  the contract reverted, or its answer makes no sense
 */
export type Read<T> = { status: "pending" | "absent" | "failed"; value?: undefined } | { status: "ok"; value: T };

type AnyRead = { status: Read<unknown>["status"]; value?: unknown };
type Entry = { target: Address; callData: Hex; decode: (data: Hex) => unknown; read: AnyRead };

export interface ReadStats {
	chainId: number;
	block: bigint;
	timestamp: bigint;
	kind: SourceKind;
	label: string;
	/** eth_call requests sent, including the ones that failed */
	requests: number;
}

/**
 * Sends many contract reads as one eth_call. Keeps using the first source that works.
 * Rejects if no source could answer, so a caller never mistakes "could not read" for "nothing there".
 */
export class Reader {
	stats?: ReadStats;
	private requests = 0;
	private entries: Entry[] = [];

	constructor(private readonly chainId: number, private sources: RpcSource[]) {}

	add<const abi extends Abi, name extends ContractFunctionName<abi, "view" | "pure">>(
		target: Address,
		abi: abi,
		functionName: name,
		args?: ContractFunctionArgs<abi, "view" | "pure", name>
	): Read<ContractFunctionReturnType<abi, "view" | "pure", name>> {
		const read: AnyRead = { status: "pending" };
		const call = { abi, functionName, args } as any;
		this.entries.push({
			target,
			callData: encodeFunctionData(call),
			decode: (data) => decodeFunctionResult({ ...call, data } as any),
			read,
		});
		return read as any;
	}

	async run(): Promise<ReadStats> {
		const entries = this.entries;
		this.entries = [];
		const errors: string[] = [];

		while (this.sources.length > 0) {
			const source = this.sources[0];
			try {
				if (source.isReady && !(await source.isReady())) throw new SourceUnavailableError("on another network");
				await this.runOn(source, entries);
				return this.stats!;
			} catch (e) {
				errors.push(`${source.label}: ${e instanceof Error ? e.message.split("\n")[0].slice(0, 120) : "failed"}`);
				this.sources = this.sources.slice(1);
			}
		}
		throw new Error(`Could not read from the blockchain. ${errors.join("; ")}`);
	}

	private async runOn(source: RpcSource, entries: Entry[]) {
		let size = Math.max(1, entries.length);
		let halvings = 0;

		for (let i = 0; i < Math.max(1, entries.length); ) {
			try {
				await this.send(source, entries.slice(i, i + size));
				i += size;
			} catch (e) {
				if (e instanceof SourceUnavailableError || halvings >= MAX_HALVINGS || size === 1) throw e;
				halvings++;
				size = Math.ceil(size / 2);
			}
		}
	}

	private async send(source: RpcSource, entries: Entry[]) {
		this.requests++;
		const data = await ethCall(
			source,
			MULTICALL3,
			encodeFunctionData({
				abi: multicall3Abi,
				functionName: "aggregate3",
				// The info calls come last: if they succeed, the reads before them did not run out of gas.
				args: [[...entries.map(({ target, callData }) => ({ target, callData, allowFailure: true })), ...INFO_CALLS]],
			})
		);
		const results = decodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", data });
		if (results.length !== entries.length + INFO_CALLS.length) throw new Error("Incomplete answer");

		const [chainId, block, timestamp] = results.slice(entries.length).map((r) => {
			if (!r.success || r.returnData === "0x") throw new Error("Request too large");
			return BigInt(r.returnData);
		});
		if (Number(chainId) !== this.chainId) throw new SourceUnavailableError("answered for another network");

		entries.forEach(({ read, decode }, i) => {
			const { success, returnData } = results[i];
			read.status = !success ? "failed" : returnData === "0x" ? "absent" : "ok";
			if (read.status !== "ok") return;
			try {
				read.value = decode(returnData);
			} catch {
				read.status = "failed";
			}
		});
		this.stats = { chainId: this.chainId, block, timestamp, kind: source.kind, label: source.label, requests: this.requests };
	}
}
