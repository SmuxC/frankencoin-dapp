import { useConnection, useSwitchChain } from "wagmi";
import { ChainId } from "@frankencoin/zchf";
import { getChain } from "@utils";
import AppButton from "@components/AppButton";
import WalletConnect from "@components/WalletConnect";

interface Props {
	chainId: ChainId;
	children?: React.ReactNode;
}

/** Shows the children only if the wallet is connected to the given chain, otherwise a button to get there. */
export default function GuardSupportedChain({ chainId, children }: Props) {
	const { isConnected, chainId: current } = useConnection();
	const { mutate: switchChain, isPending, error } = useSwitchChain();

	if (!isConnected) return <WalletConnect />;
	if (current === chainId) return <>{children}</>;

	return (
		<AppButton isLoading={isPending} error={error?.message.split("\n")[0]} onClick={() => switchChain({ chainId })}>
			Switch to {getChain(chainId).name}
		</AppButton>
	);
}
