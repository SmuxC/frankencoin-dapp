import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useConnection, useSwitchChain } from "wagmi";
import { Address, getAddress, isAddress, isAddressEqual } from "viem";
import { ChainId } from "@frankencoin/zchf";
import { WAGMI_CHAIN, WAGMI_CHAINS } from "../app.config";
import { Network, useNetworks } from "./useAssets";

interface Dapp {
	/** whose assets are shown: the address in the link, otherwise the connected one */
	account?: Address;
	connected?: Address;
	/** someone else's address, nothing can be withdrawn */
	isReadOnly: boolean;
	/** the link contains something that is not an address */
	isInvalid: boolean;
	/** Shows another address, or the connected wallet if undefined */
	view: (address?: Address) => void;
	networks: Network[];
	network: Network;
	/** Also asks the connected wallet to switch, so that its RPC can be used */
	select: (chainId: ChainId) => Promise<void>;
	/** waiting for the wallet to switch to this network */
	switchingTo?: ChainId;
	/** Reads all networks that have not been read yet */
	checkAll: () => void;
}

const DappContext = createContext<Dapp | undefined>(undefined);

export const useDapp = () => useContext(DappContext)!;

/** What the whole page depends on: whose assets are shown, and on which network. */
export function DappProvider({ children }: { children: ReactNode }) {
	const { address: connected, chainId: walletChain, isReconnecting } = useConnection();
	const { mutateAsync: switchChain } = useSwitchChain();
	const router = useRouter();
	const [isMounted, setIsMounted] = useState(false);
	useEffect(() => setIsMounted(true), []);

	// ?address=0x... shows any address, also without a wallet
	const param = router.query.address;
	const viewed = typeof param === "string" && isAddress(param, { strict: false }) ? getAddress(param) : undefined;
	const isInvalid = param !== undefined && !viewed;
	// The link is known once the router is ready, the network once the wallet of the last visit is back. Until then,
	// nothing is read, to avoid loading the wrong account or network.
	const isReady = isMounted && router.isReady && !isReconnecting;
	const account = isInvalid || !isReady ? undefined : viewed ?? connected;

	// The network of the wallet counts, unless the user has chosen another one since the wallet last changed.
	const [choice, setChoice] = useState<{ chainId: ChainId; walletChain?: number }>();
	const [switchingTo, setSwitchingTo] = useState<ChainId>();
	const supported = WAGMI_CHAINS.find((c) => c.id === walletChain)?.id;
	const isChosen = !!choice && (choice.walletChain === walletChain || !supported);
	const selected = (isChosen ? choice.chainId : supported ?? WAGMI_CHAIN.id) as ChainId;

	// Otherwise an old choice would come back once the wallet returns to the network it was on.
	useEffect(() => setChoice((c) => (c && c.walletChain !== walletChain ? undefined : c)), [walletChain]);

	const networks = useNetworks(account, selected);

	const select = async (chainId: ChainId) => {
		if (connected && walletChain !== chainId) {
			setSwitchingTo(chainId);
			try {
				await switchChain({ chainId });
				return setChoice(undefined);
			} catch {
				// Refused or not possible. The network is shown anyway, read through another RPC.
			} finally {
				setSwitchingTo(undefined);
			}
		}
		setChoice({ chainId, walletChain });
	};

	return (
		<DappContext.Provider
			value={{
				account,
				connected,
				isReadOnly: !!viewed && !(connected && isAddressEqual(viewed, connected)),
				isInvalid,
				view: (address) => router.push({ query: address ? { address } : {} }, undefined, { shallow: true }),
				networks,
				network: networks.find((n) => n.chainId === selected)!,
				select,
				switchingTo,
				checkAll: () => networks.forEach(({ query }) => !query.data && !query.isFetching && query.refetch()),
			}}
		>
			{children}
		</DappContext.Provider>
	);
}
