import { useCallback } from "react";
import { useQueries, UseQueryResult } from "@tanstack/react-query";
import { Connector, useConnection } from "wagmi";
import { Address } from "viem";
import { ChainId } from "@frankencoin/zchf";
import { WAGMI_CHAINS } from "../app.config";
import { Assets, findAssets } from "../lib/onchain/assets";
import { Eip1193Provider, getSources, walletSource } from "../lib/onchain/rpc";

/** Where to read from: the connected wallet first, if there is one. */
async function readSources(chainId: ChainId, connector?: Connector) {
	// WalletConnect does not pass reads on to the wallet, but to a server of its own.
	const provider = !connector || connector.type === "walletConnect" ? undefined : await connector.getProvider().catch(() => undefined);
	const wallet = provider ? walletSource(provider as Eip1193Provider, chainId, connector!.name) : undefined;
	return getSources(chainId, wallet);
}

export function useSources(chainId: ChainId) {
	const { connector } = useConnection();
	return useCallback(() => readSources(chainId, connector), [chainId, connector]);
}

export interface Network {
	chainId: ChainId;
	query: UseQueryResult<Assets>;
}

/** Results that are older are read again when the user comes back to the network. */
const FRESH_MS = 30_000;

/**
 * Everything the account can take out, one entry per network. Only the selected one is read, the others show what was
 * read earlier. Works without a wallet, but uses its RPC if one is connected. Read once, then only again on `refetch`
 * or when the network is selected again: there is no polling. Always handle `error` and `data.problems`, they mean that
 * assets may be missing.
 */
export function useNetworks(account: Address | undefined, selected: ChainId): Network[] {
	const { connector, isReconnecting } = useConnection();
	const chainIds = WAGMI_CHAINS.map((c) => c.id as ChainId);

	const queries = useQueries({
		queries: chainIds.map((chainId) => ({
			queryKey: ["assets", chainId, account, connector?.uid],
			enabled: !!account && chainId === selected && !isReconnecting, // wait for the wallet of the last visit instead of using a public RPC
			staleTime: FRESH_MS,
			gcTime: Infinity,
			retry: false,
			refetchOnWindowFocus: false,
			refetchOnReconnect: false,
			networkMode: "always" as const, // a local node works without internet
			queryFn: async () => findAssets(chainId, account!, await readSources(chainId, connector)),
		})),
	});
	return chainIds.map((chainId, i) => ({ chainId, query: queries[i] }));
}
