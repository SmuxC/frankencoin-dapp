import { useState } from "react";
import { formatUnits } from "viem";
import { ChainId } from "@frankencoin/zchf";
import { useAssets } from "@hooks";
import { formatCurrency, getChain } from "@utils";
import { Assets } from "../lib/onchain/assets";
import AppButtonSecondary from "./AppButtonSecondary";
import AppCard from "./AppCard";
import ChainLogo from "./ChainLogo";
import RpcSettings from "./RpcSettings";

const amount = (value: bigint, decimals = 18) => formatCurrency(formatUnits(value, decimals)) ?? "?";

/** One line per asset. Will be replaced by the tables (plan step 3). */
function describe(assets: Assets): string[] {
	return [
		...assets.positions.map(
			(p) =>
				`Position: ${amount(p.collateralBalance, p.collateral.decimals)} ${p.collateral.symbol}, ${amount(
					p.repayAmount
				)} ZCHF to repay`
		),
		...assets.savings.map((s) => `Savings: ${amount(s.saved + s.interest)} ZCHF`),
		...(assets.vault ? [`Savings vault: ${amount(assets.vault.shares)} svZCHF, worth ${amount(assets.vault.value)} ZCHF`] : []),
		...assets.shares.map((s) => `${s.symbol}: ${amount(s.balance)}, worth ${amount(s.proceeds)} ZCHF`),
		...assets.amplified.map((a) => `Amplified liquidity position, ${amount(a.borrowed)} ZCHF borrowed`),
		...assets.challenges.map(
			(c) =>
				`Challenge ${c.number}: ${c.collateral ? `${amount(c.size, c.collateral.decimals)} ${c.collateral.symbol}` : "collateral"}`
		),
		...assets.pendingReturns.map((r) => `Postponed return: ${amount(r.amount, r.collateral.decimals)} ${r.collateral.symbol}`),
		...(assets.zchf > 0n ? [`In your wallet: ${amount(assets.zchf)} ZCHF`] : []),
	];
}

export default function ChainAssets({ chainId, auto = false }: { chainId: ChainId; auto?: boolean }) {
	const [isRequested, setIsRequested] = useState(auto);
	const [isSettingRpc, setIsSettingRpc] = useState(false);
	const { data, error, isFetching, refetch } = useAssets(chainId, isRequested);
	const chain = getChain(chainId);
	const lines = data ? describe(data) : [];

	return (
		<AppCard>
			<div className="flex items-center gap-3">
				<ChainLogo chain={chain.name} />
				<div className="flex-1 font-bold">{chain.name}</div>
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
				<div className="text-text-warning break-words">
					{error.message} Your assets could not be checked. Set your own RPC or try again.
				</div>
			)}
			{data && data.problems.length > 0 && (
				<div className="text-text-warning break-words">This list may be incomplete. Not readable: {data.problems.join(", ")}.</div>
			)}
			{data && lines.length > 0 && (
				<ul className="flex flex-col gap-1">
					{lines.map((line, i) => (
						<li key={i}>{line}</li>
					))}
				</ul>
			)}
			{data && !error && lines.length === 0 && data.problems.length === 0 && (
				<div className="text-text-secondary">Nothing found for this wallet.</div>
			)}
			{data && (
				<div className="text-sm text-text-secondary">
					{error ? "Last successful read" : "Read"} at block {data.stats.block.toString()} through{" "}
					{data.stats.kind === "wallet"
						? `your wallet (${data.stats.label})`
						: `${data.stats.kind === "custom" ? "your RPC" : "a public RPC"} (${data.stats.label})`}
					, {data.stats.requests} {data.stats.requests === 1 ? "request" : "requests"}
				</div>
			)}

			{isSettingRpc && (
				<RpcSettings chainId={chainId} onClose={() => setIsSettingRpc(false)} onSaved={() => isRequested && refetch()} />
			)}
		</AppCard>
	);
}
