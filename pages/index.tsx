import { useConnection } from "wagmi";
import { ChainId } from "@frankencoin/zchf";
import AppCard from "@components/AppCard";
import AppTitle from "@components/AppTitle";
import ChainAssets from "@components/ChainAssets";
import WalletConnect from "@components/WalletConnect";
import { WAGMI_CHAIN, WAGMI_CHAINS } from "../app.config";

export default function MainPage() {
	const { address } = useConnection();

	return (
		<>
			<AppTitle title="Frankencoin Fallback">
				<div className="text-text-secondary">
					Find your Frankencoin assets when the main app is not available. This page does not use any Frankencoin server.
				</div>
			</AppTitle>

			<div className="text-sm text-text-warning">
				Under construction: this version shows your assets, but cannot withdraw them yet.
			</div>

			{address ? (
				WAGMI_CHAINS.map((c) => <ChainAssets key={`${c.id}-${address}`} chainId={c.id as ChainId} auto={c.id === WAGMI_CHAIN.id} />)
			) : (
				<AppCard className="p-4 flex flex-col items-center gap-4 py-12">
					<div className="text-text-secondary">Connect your wallet to get started.</div>
					<WalletConnect />
				</AppCard>
			)}
		</>
	);
}
