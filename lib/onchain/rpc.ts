import { Address, Chain, Hex } from "viem";
import { SupportedChainsMap, ChainId } from "@frankencoin/zchf";

/**
 * Where reads go: the user's wallet first, then the user's own RPC url, then free public endpoints.
 * All of them only have to support eth_call.
 */

export type SourceKind = "wallet" | "custom" | "public";

export interface RpcSource {
	kind: SourceKind;
	label: string;
	/** Resolves to false if the source cannot serve this chain right now, e.g. the wallet is on another network. */
	isReady?: () => Promise<boolean>;
	ethCall: (to: Address, data: Hex) => Promise<Hex>;
}

export interface Eip1193Provider {
	request(args: { method: string; params?: any }): Promise<unknown>;
}

const TIMEOUT_MS = 20_000;

/** Free endpoints without a key that allow requests from a browser. The chain's own default endpoint is added as the last option. */
const PUBLIC_RPCS: Record<number, string[]> = {
	1: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://cloudflare-eth.com"],
	10: ["https://optimism-rpc.publicnode.com", "https://optimism.drpc.org"],
	100: ["https://gnosis-rpc.publicnode.com", "https://gnosis.drpc.org"],
	137: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"],
	146: ["https://sonic-rpc.publicnode.com", "https://sonic.drpc.org"],
	8453: ["https://base-rpc.publicnode.com", "https://base.drpc.org"],
	42161: ["https://arbitrum-one-rpc.publicnode.com", "https://arbitrum.drpc.org"],
	43114: ["https://avalanche-c-chain-rpc.publicnode.com", "https://avalanche.drpc.org"],
};

export const publicRpcUrls = (chainId: number): string[] => {
	const chain = SupportedChainsMap[chainId as ChainId] as Chain | undefined;
	return [...new Set([...(PUBLIC_RPCS[chainId] ?? []), ...(chain?.rpcUrls.default.http ?? [])])];
};

/** An error that will not go away by sending a smaller request. */
export class SourceUnavailableError extends Error {}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new SourceUnavailableError("No answer in time")), TIMEOUT_MS);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function httpSource(url: string, kind: SourceKind = "public"): RpcSource {
	return {
		kind,
		label: new URL(url).host,
		ethCall: async (to, data) => {
			let res: Response;
			try {
				res = await fetch(url, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
					signal: AbortSignal.timeout(TIMEOUT_MS),
				});
			} catch (e) {
				throw new SourceUnavailableError(`${new URL(url).host} cannot be reached`);
			}
			if ([401, 403, 404, 429].includes(res.status)) throw new SourceUnavailableError(`${new URL(url).host} answered ${res.status}`);
			const body = await res.json().catch(() => undefined);
			if (typeof body?.result !== "string") throw new Error(body?.error?.message ?? `${new URL(url).host} answered ${res.status}`);
			return body.result as Hex;
		},
	};
}

export function walletSource(provider: Eip1193Provider, chainId: number, label = "your wallet"): RpcSource {
	return {
		kind: "wallet",
		label,
		isReady: async () => Number(await withTimeout(provider.request({ method: "eth_chainId" }))) === chainId,
		ethCall: async (to, data) => {
			const result = await withTimeout(provider.request({ method: "eth_call", params: [{ to, data }, "latest"] }));
			if (typeof result !== "string") throw new Error("The wallet returned no data");
			return result as Hex;
		},
	};
}

// --------------------------------------------------------------------------------
// The user's own RPC url, kept in this browser only

const storageKey = (chainId: number) => `fc:rpc:${chainId}`;

/** Returns the normalized url, or undefined if a browser on an https page could not use it. */
export function parseRpcUrl(input: string): string | undefined {
	try {
		const url = new URL(input.trim());
		const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
		return url.protocol === "https:" || (url.protocol === "http:" && isLocal) ? url.toString() : undefined;
	} catch {
		return undefined;
	}
}

export function getCustomRpc(chainId: number): string | undefined {
	try {
		return parseRpcUrl(window.localStorage.getItem(storageKey(chainId)) ?? "");
	} catch {
		return undefined; // no storage available
	}
}

export function setCustomRpc(chainId: number, url: string | undefined) {
	if (url) window.localStorage.setItem(storageKey(chainId), url);
	else window.localStorage.removeItem(storageKey(chainId));
}

export function getSources(chainId: number, wallet?: RpcSource): RpcSource[] {
	const custom = getCustomRpc(chainId);
	return [
		...(wallet ? [wallet] : []),
		...(custom ? [httpSource(custom, "custom")] : []),
		...publicRpcUrls(chainId).map((url) => httpSource(url)),
	];
}
