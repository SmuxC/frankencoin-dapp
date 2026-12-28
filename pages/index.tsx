import { useConnection } from "wagmi";
import AppCard from "@components/AppCard";
import AppTitle from "@components/AppTitle";
import AddressLabel from "@components/AddressLabel";
import WalletConnect from "@components/WalletConnect";

export default function MainPage() {
	const { address, chain } = useConnection();

	return (
		<>
			<AppTitle title="Frankencoin Fallback">
				<div className="text-text-secondary">
					Take out your Frankencoin assets when the main app is not available. This page does not use any Frankencoin server.
				</div>
			</AppTitle>

			<AppCard>
				{address ? (
					<div className="flex flex-col gap-2">
						<div className="flex justify-between">
							<span className="text-text-secondary">Connected wallet</span>
							<AddressLabel address={address} showCopy showLink />
						</div>
						<div className="flex justify-between">
							<span className="text-text-secondary">Network</span>
							<span>{chain?.name ?? "Not supported"}</span>
						</div>
					</div>
				) : (
					<div className="flex flex-col items-center gap-4 py-8">
						<div className="text-text-secondary">Connect your wallet to get started.</div>
						<WalletConnect />
					</div>
				)}
				<div className="text-sm text-text-warning">Under construction: this version does not list or withdraw assets yet.</div>
			</AppCard>
		</>
	);
}
