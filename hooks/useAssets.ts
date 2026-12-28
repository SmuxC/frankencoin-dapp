import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { Address } from "viem";
import { ChainId } from "@frankencoin/zchf";
import { findAssets } from "../lib/onchain/assets";
import { Eip1193Provider, getSources, walletSource } from "../lib/onchain/rpc";

/** Where to read from: the connected wallet first, if there is one. */
export function useSources(chainId: ChainId) {
	const { connector } = useConnection();

	return useCallback(async () => {
		// WalletConnect does not pass reads on to the wallet, but to a server of its own.
		const provider =
			!connector || connector.type === "walletConnect" ? undefined : await connector.getProvider().catch(() => undefined);
		const wallet = provider ? walletSource(provider as Eip1193Provider, chainId, connector!.name) : undefined;
		return getSources(chainId, wallet);
	}, [chainId, connector]);
}

/**
 * Everything the account can take out on one chain. Works without a wallet, but uses its RPC if one is connected. Read once, then only again on `refetch`: there is no
 * polling. Always handle `error` and `data.problems`, they mean that assets may be missing from the result.
 */
export function useAssets(chainId: ChainId, account: Address, enabled = true) {
	const { connector, isReconnecting } = useConnection();
	const sources = useSources(chainId);

	return useQuery({
		queryKey: ["assets", chainId, account, connector?.uid],
		enabled: enabled && !isReconnecting, // wait for the wallet of the last visit instead of using a public RPC
		staleTime: Infinity,
		gcTime: Infinity,
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		networkMode: "always", // a local node works without internet
		queryFn: async () => findAssets(chainId, account, await sources()),
	});
}
