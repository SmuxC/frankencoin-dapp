import { useState } from "react";
import { Address } from "viem";
import { ChainId } from "@frankencoin/zchf";
import AppButtonSecondary from "@components/AppButtonSecondary";
import AppCard from "@components/AppCard";
import ChainLogo from "@components/ChainLogo";
import RpcSettings from "@components/RpcSettings";
import { useAssets } from "@hooks";
import { getChain } from "@utils";
import { Assets } from "../../lib/onchain/assets";
import { ExitContext } from "../Exits/ExitContext";
import { AmplifiedTable, ChallengesTable, PendingReturnsTable } from "./ClaimTables";
import PositionsTable from "./PositionsTable";
import SavingsTable from "./SavingsTable";
import SharesTable from "./SharesTable";
import { zchf } from "./format";

const isEmpty = (a: Assets) =>
	!a.vault && [a.positions, a.savings, a.shares, a.amplified, a.challenges, a.pendingReturns].every((list) => list.length === 0);

interface Props {
	chainId: ChainId;
	account: Address;
	/** read without a click */
	auto?: boolean;
	/** false when looking at someone else's address */
	canExit: boolean;
}

/** Everything one account owns on one chain. */
export default function ChainAssets({ chainId, account, auto = false, canExit }: Props) {
	const [isRequested, setIsRequested] = useState(auto);
	const [isSettingRpc, setIsSettingRpc] = useState(false);
	const { data, error, isFetching, refetch } = useAssets(chainId, account, isRequested);
	const chain = getChain(chainId);
	const now = data ? Number(data.stats.timestamp) : 0;

	return (
		<section className="flex flex-col gap-4" aria-label={chain.name}>
			<AppCard>
				<div className="flex items-center gap-3">
					<ChainLogo chain={chain.name} />
					<h2 className="flex-1 font-bold">{chain.name}</h2>
					<AppButtonSecondary size="small" width="w-auto" onClick={() => setIsSettingRpc(true)}>
						RPC
					</AppButtonSecondary>
					<AppButtonSecondary
						size="small"
						width="w-auto"
						isLoading={isFetching}
						onClick={() => (isRequested ? refetch() : setIsRequested(true))}
					>
						{isRequested ? "Refresh" : "Check"}
					</AppButtonSecondary>
				</div>

				{error && (
					<div className="break-words text-text-warning">
						{error.message} The assets could not be checked. Set your own RPC or try again.
					</div>
				)}
				{data && data.problems.length > 0 && (
					<div className="break-words text-text-warning">
						This list may be incomplete. Not readable: {data.problems.join(", ")}.
					</div>
				)}
				{data && !error && isEmpty(data) && data.problems.length === 0 && (
					<div className="text-text-secondary">Nothing to withdraw found for this address.</div>
				)}
				{data && data.zchf !== 0n && <div>In the wallet: {zchf(data.zchf)}</div>}
				{data && (
					<div className="text-sm text-text-secondary">
						{error ? "Last successful read" : "Read"} at block {data.stats.block.toString()} through{" "}
						{data.stats.kind === "wallet"
							? `your wallet (${data.stats.label})`
							: `${data.stats.kind === "custom" ? "your RPC" : "a public RPC"} (${data.stats.label})`}
						, {data.stats.requests} {data.stats.requests === 1 ? "request" : "requests"}
					</div>
				)}
			</AppCard>

			{data && !isEmpty(data) && (
				<ExitContext.Provider value={canExit ? { chainId, account, zchf: data.zchf, now, refresh: refetch } : undefined}>
					{data.positions.length > 0 && <PositionsTable chainId={chainId} positions={data.positions} now={now} />}
					<SavingsTable chainId={chainId} assets={data} now={now} />
					<SharesTable chainId={chainId} shares={data.shares} now={now} />
					<AmplifiedTable chainId={chainId} amplified={data.amplified} now={now} />
					<ChallengesTable chainId={chainId} challenges={data.challenges} now={now} />
					<PendingReturnsTable chainId={chainId} returns={data.pendingReturns} />
				</ExitContext.Provider>
			)}

			{isSettingRpc && (
				<RpcSettings chainId={chainId} onClose={() => setIsSettingRpc(false)} onSaved={() => isRequested && refetch()} />
			)}
		</section>
	);
}
