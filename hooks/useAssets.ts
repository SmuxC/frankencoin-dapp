import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { ChainId } from "@frankencoin/zchf";
import { findAssets } from "../lib/onchain/assets";
import { Eip1193Provider, getSources, walletSource } from "../lib/onchain/rpc";

/**
 * Everything the connected account can take out on one chain. Read once, then only again on `refetch`: there is no
 * polling. Always handle `error` and `data.problems`, they mean that assets may be missing from the result.
 */
export function useAssets(chainId: ChainId, enabled = true) {
	const { address, connector } = useConnection();

	return useQuery({
		queryKey: ["assets", chainId, address, connector?.uid],
		enabled: enabled && !!address && !!connector,
		staleTime: Infinity,
		gcTime: Infinity,
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		networkMode: "always", // a local node works without internet
		queryFn: async () => {
			// WalletConnect does not pass reads on to the wallet, but to a server of its own.
			const provider = connector!.type === "walletConnect" ? undefined : await connector!.getProvider().catch(() => undefined);
			const wallet = provider ? walletSource(provider as Eip1193Provider, chainId, connector!.name) : undefined;
			return findAssets(chainId, address!, getSources(chainId, wallet));
		},
	});
}
