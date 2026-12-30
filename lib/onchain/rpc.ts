import { Address, Chain, Hex } from "viem";
import { SupportedChainsMap, ChainId } from "@frankencoin/zchf";

/**
 * Where reads go: the user's wallet first, then the user's own RPC url, then free public endpoints.
 * Reading only needs eth_call.
 */

export type SourceKind = "wallet" | "custom" | "public";

export interface RpcSource {
	kind: SourceKind;
	label: string;
	/** Resolves to false if the source cannot serve this chain right now, e.g. the wallet is on another network. */
	isReady?: () => Promise<boolean>;
	request: (method: string, params: unknown[]) => Promise<unknown>;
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

/** What a node answered, including the reason if a call was reverted. */
export class RpcError extends Error {
	constructor(message: string, readonly code?: number, readonly data?: unknown) {
		super(message);
	}
}

export function httpSource(url: string, kind: SourceKind = "public"): RpcSource {
	const { host } = new URL(url);
	return {
		kind,
		label: host,
		request: async (method, params) => {
			let res: Response;
			try {
				res = await fetch(url, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
					signal: AbortSignal.timeout(TIMEOUT_MS),
				});
			} catch (e) {
				throw new SourceUnavailableError(`${host} cannot be reached`);
			}
			if ([401, 403, 404, 429].includes(res.status)) throw new SourceUnavailableError(`${host} answered ${res.status}`);
			const body = await res.json().catch(() => undefined);
			if (body?.error) throw new RpcError(body.error.message ?? `${host} answered ${res.status}`, body.error.code, body.error.data);
			if (body?.result === undefined) throw new Error(`${host} answered ${res.status}`);
			return body.result;
		},
	};
}

interface Socket {
	request: (method: string, params: unknown[]) => Promise<unknown>;
}

/** Without requests, a connection is closed after this time. */
const SOCKET_IDLE_MS = 10_000;
/** Open connections by url, so that several reads share one. */
const sockets = new Map<string, Socket>();

function openSocket(url: string): Socket {
	const { host } = new URL(url);
	const pending = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();
	let nextId = 1;
	let idle: ReturnType<typeof setTimeout> | undefined;

	let ws: WebSocket;
	try {
		ws = new WebSocket(url);
	} catch {
		throw new SourceUnavailableError(`${host} cannot be reached`);
	}

	/** Gives up the connection. The next request opens a new one. */
	const end = (error: Error) => {
		clearTimeout(idle);
		if (sockets.get(url) === socket) sockets.delete(url);
		pending.forEach(({ reject }) => reject(error));
		pending.clear();
		ws.close();
	};

	const opened = new Promise<void>((resolve) => ws.addEventListener("open", () => resolve()));
	ws.addEventListener("error", () => end(new SourceUnavailableError(`${host} cannot be reached`)));
	ws.addEventListener("close", ({ code }) =>
		// 1009: the message was too big, a smaller one may work
		end(code === 1009 ? new Error(`${host}: request too large`) : new SourceUnavailableError(`${host} closed the connection`))
	);
	ws.addEventListener("message", ({ data }) => {
		let body: any;
		try {
			body = JSON.parse(data);
		} catch {
			return end(new SourceUnavailableError(`${host} gave an unreadable answer`));
		}
		const request = pending.get(body?.id);
		if (!request) return;
		pending.delete(body.id);
		if (body.error) request.reject(new RpcError(body.error.message ?? `${host} answered an error`, body.error.code, body.error.data));
		else if (body.result === undefined) request.reject(new Error(`${host} answered nothing`));
		else request.resolve(body.result);
		if (pending.size === 0) idle = setTimeout(() => end(new SourceUnavailableError("Not in use")), SOCKET_IDLE_MS);
	});

	const socket: Socket = {
		request: async (method, params) => {
			clearTimeout(idle);
			const id = nextId++;
			const answer = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
			opened.then(() => pending.has(id) && ws.send(JSON.stringify({ jsonrpc: "2.0", id, method, params })));
			// A connection that does not answer is not used again.
			const timer = setTimeout(() => end(new SourceUnavailableError("No answer in time")), TIMEOUT_MS);
			return answer.finally(() => clearTimeout(timer));
		},
	};
	sockets.set(url, socket);
	return socket;
}

/** Like `httpSource`, for ws:// and wss:// urls. Connects with the first request. */
export function webSocketSource(url: string, kind: SourceKind = "public"): RpcSource {
	return {
		kind,
		label: new URL(url).host,
		request: async (method, params) => (sockets.get(url) ?? openSocket(url)).request(method, params),
	};
}

export const urlSource = (url: string, kind?: SourceKind): RpcSource =>
	/^wss?:/.test(url) ? webSocketSource(url, kind) : httpSource(url, kind);

export function walletSource(provider: Eip1193Provider, chainId: number, label = "your wallet"): RpcSource {
	return {
		kind: "wallet",
		label,
		isReady: async () => Number(await withTimeout(provider.request({ method: "eth_chainId" }))) === chainId,
		request: (method, params) => withTimeout(provider.request({ method, params })),
	};
}

export async function ethCall(source: RpcSource, to: Address, data: Hex, from?: Address): Promise<Hex> {
	const result = await source.request("eth_call", [from ? { from, to, data } : { to, data }, "latest"]);
	if (typeof result !== "string") throw new Error(`${source.label} returned no data`);
	return result as Hex;
}

// --------------------------------------------------------------------------------
// The user's own RPC url, kept in this browser only

const storageKey = (chainId: number) => `fc:rpc:${chainId}`;

/** Returns the normalized url, or undefined if a browser on an https page could not use it. */
export function parseRpcUrl(input: string): string | undefined {
	try {
		const url = new URL(input.trim());
		const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
		url.hash = ""; // not allowed in WebSocket urls
		const isAllowed = ["https:", "wss:"].includes(url.protocol) || (["http:", "ws:"].includes(url.protocol) && isLocal);
		return isAllowed ? url.toString() : undefined;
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
		...(custom ? [urlSource(custom, "custom")] : []),
		...publicRpcUrls(chainId).map((url) => httpSource(url)),
	];
}
