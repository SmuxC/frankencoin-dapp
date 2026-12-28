import { useRouter } from "next/router";
import { useConnection } from "wagmi";
import { Address, getAddress, isAddress, isAddressEqual } from "viem";
import { ChainId } from "@frankencoin/zchf";
import AppButtonSecondary from "@components/AppButtonSecondary";
import AppCard from "@components/AppCard";
import AppTitle from "@components/AppTitle";
import ChainAssets from "@components/Assets/ChainAssets";
import ViewAddress from "@components/ViewAddress";
import WalletConnect from "@components/WalletConnect";
import { WAGMI_CHAIN, WAGMI_CHAINS } from "../app.config";

export default function MainPage() {
	const { address: connected } = useConnection();
	const router = useRouter();

	// ?address=0x... shows any address, also without a wallet
	const param = router.query.address;
	const viewed = typeof param === "string" && isAddress(param, { strict: false }) ? getAddress(param) : undefined;
	const isInvalid = param !== undefined && !viewed;
	// The link is known once the router is ready. Until then, nothing is read, to avoid loading the wrong account.
	const account = isInvalid || !router.isReady ? undefined : viewed ?? connected;
	const isReadOnly = !!viewed && !(connected && isAddressEqual(viewed, connected));

	const view = (address?: Address) => router.push({ query: address ? { address } : {} }, undefined, { shallow: true });

	return (
		<>
			<AppTitle title="Frankencoin Fallback">
				<div className="text-text-secondary">
					Withdraw your Frankencoin assets when the main app is not available. This page does not use any Frankencoin server.
				</div>
			</AppTitle>

			<div className="text-sm text-text-warning">Test version, not released yet. Check every transaction in your wallet.</div>

			{(isReadOnly || isInvalid) && (
				<div
					role="status"
					className="flex flex-col items-center justify-between gap-3 rounded-lg bg-amber-100 px-4 py-3 text-amber-900 md:flex-row"
				>
					<div className="min-w-0 break-all">
						{isInvalid ? "The address in the link is not valid." : `Read-only view of ${viewed}`}
					</div>
					<AppButtonSecondary size="small" width="w-auto flex-shrink-0" onClick={() => view()}>
						{connected ? "Back to my wallet" : "Close"}
					</AppButtonSecondary>
				</div>
			)}

			{account &&
				WAGMI_CHAINS.map((c) => (
					<ChainAssets
						key={`${c.id}-${account}`}
						chainId={c.id as ChainId}
						account={account}
						auto={c.id === WAGMI_CHAIN.id}
						canExit={!isReadOnly}
					/>
				))}

			<AppCard className="flex flex-col items-center gap-8 px-4 py-12">
				{!connected && !viewed && (
					<div className="flex flex-col items-center gap-4">
						<div className="text-text-secondary">Connect your wallet to get started.</div>
						<WalletConnect />
					</div>
				)}
				<ViewAddress onView={view} />
			</AppCard>
		</>
	);
}
