import { ReactNode, useState } from "react";
import AppButtonSecondary from "@components/AppButtonSecondary";
import AppCard from "@components/AppCard";
import Layout from "@components/Layout";
import LoadingSpin from "@components/LoadingSpin";
import Note from "@components/Note";
import { ViewAddressDialog } from "@components/Settings";
import WalletConnect from "@components/WalletConnect";
import { useDapp } from "@hooks";
import { getChain } from "@utils";
import { Assets } from "../../lib/onchain/assets";
import { AmplifiedTable, ChallengesTable, PendingReturnsTable } from "../Assets/ClaimTables";
import PositionsTable from "../Assets/PositionsTable";
import SavingsTable from "../Assets/SavingsTable";
import SharesTable from "../Assets/SharesTable";
import { zchf } from "../Assets/format";
import { ExitContext } from "../Exits/ExitContext";
import { countAssets, Notice, notices } from "./figures";
import Refresh from "./Refresh";
import Totals from "./Totals";

/** The whole page: everything one account owns on the selected network. */
export default function Dashboard() {
	const { account, connected, isReadOnly, isInvalid, view, network } = useDapp();
	const { chainId, query } = network;
	const { data, error, refetch } = query;

	const now = data ? Number(data.stats.timestamp) : 0;
	const found = data ? notices(data, now) : [];
	const { name } = getChain(chainId);

	const tables: { title: string; count: number; table: ReactNode }[] = data
		? [
				{
					title: "Positions",
					count: data.positions.length,
					table: <PositionsTable chainId={chainId} positions={data.positions} now={now} />,
				},
				{
					title: "Savings",
					count: data.savings.length + (data.vault ? 1 : 0),
					table: <SavingsTable chainId={chainId} assets={data} now={now} />,
				},
				{
					title: "Shares",
					count: data.shares.length,
					table: <SharesTable chainId={chainId} shares={data.shares} now={now} />,
				},
				{
					title: "Amplified Liquidity",
					count: data.amplified.length,
					table: <AmplifiedTable chainId={chainId} amplified={data.amplified} now={now} />,
				},
				{
					title: "Challenges",
					count: data.challenges.length,
					table: <ChallengesTable chainId={chainId} challenges={data.challenges} now={now} />,
				},
				{
					title: "Postponed Returns",
					count: data.pendingReturns.length,
					table: <PendingReturnsTable chainId={chainId} returns={data.pendingReturns} />,
				},
		  ]
		: [];
	const shown = tables.filter((t) => t.count > 0);
	// The first table lies partly on the dark area, so its title is the page title. The others have theirs right above them.
	const title = shown[0]?.title ?? (isReadOnly ? "Assets" : "Your Assets");

	return (
		<Layout
			banner={
				(isReadOnly || isInvalid) && (
					<div className="flex items-center justify-between gap-4 py-2.5 text-sm font-semibold">
						<div className="min-w-0 break-all">
							{isInvalid ? "The address in the link is not valid." : `Read-only view of ${account ?? "..."}`}
						</div>
						<button className="flex-shrink-0 underline hover:no-underline" onClick={() => view()}>
							{connected ? "Back to my wallet" : "Close"}
						</button>
					</div>
				)
			}
			hero={
				<>
					<Totals assets={data} now={now} />
					<Notices list={found.filter((n) => n.isUrgent)} isUrgent />

					<div className="mt-10 flex items-center gap-1 pb-3 md:mt-20">
						<h1 className="text-lg font-bold">
							{title} on {name}
						</h1>
						{account && <Refresh />}
					</div>
				</>
			}
		>
			<section className="flex flex-col gap-6" aria-label={name}>
				{!account && <Start isInvalid={isInvalid} />}
				{account && error && (
					<AppCard>
						<div className="break-words text-text-warning">
							{error.message} The assets could not be checked. Set your own RPC in the settings or try again.
						</div>
					</AppCard>
				)}
				{account && !data && !error && (
					<AppCard className="flex items-center justify-center gap-3 px-4 py-12 text-text-secondary">
						<LoadingSpin /> Looking for assets on {name}...
					</AppCard>
				)}
				{data && data.problems.length > 0 && (
					<AppCard>
						<div className="break-words text-text-warning">
							This list may be incomplete. Not readable: {data.problems.join(", ")}.
						</div>
					</AppCard>
				)}

				{account && data && (
					<ExitContext.Provider value={isReadOnly ? undefined : { chainId, account, zchf: data.zchf, now, refresh: refetch }}>
						{shown.map(({ title, table }, i) => (
							<div key={title}>
								{i > 0 && <h2 className="mb-3 mt-4 text-lg font-bold">{title}</h2>}
								{table}
							</div>
						))}
					</ExitContext.Provider>
				)}
				{data && !error && countAssets(data) === 0 && data.problems.length === 0 && <NothingFound assets={data} />}

				<Notices list={found.filter((n) => !n.isUrgent)} />
			</section>
		</Layout>
	);
}

/** Before a wallet is connected */
function Start({ isInvalid }: { isInvalid: boolean }) {
	const { connected } = useDapp();
	const [isViewing, setIsViewing] = useState(false);
	return (
		<AppCard className="flex flex-col items-center gap-5 px-4 py-14 text-center">
			<div>
				<div className="text-lg font-bold">Withdraw your Frankencoin assets</div>
				<div className="mt-1 text-text-secondary">
					For when the main app is not available. This page reads the blockchain directly and uses no Frankencoin server.
				</div>
			</div>
			<div className="flex flex-wrap items-center justify-center gap-3">
				{!connected && !isInvalid && <WalletConnect />}
				<AppButtonSecondary width="w-auto" onClick={() => setIsViewing(true)}>
					View an address
				</AppButtonSecondary>
			</div>
			{isViewing && <ViewAddressDialog onClose={() => setIsViewing(false)} />}
		</AppCard>
	);
}

function Notices({ list, isUrgent }: { list: Notice[]; isUrgent?: boolean }) {
	if (list.length === 0) return null;
	return (
		<Note isUrgent={isUrgent} className={isUrgent ? "mt-5" : ""}>
			<ul className="flex flex-col gap-1">
				{list.map(({ text }) => (
					<li key={text}>{text}</li>
				))}
			</ul>
		</Note>
	);
}

/** An empty network must not look as if there was nothing anywhere. */
function NothingFound({ assets }: { assets: Assets }) {
	const { networks, network, select, checkAll } = useDapp();
	const others = networks.filter((n) => n !== network);
	const nameOf = (n: (typeof networks)[number]) => getChain(n.chainId).name;
	const found = others.filter(({ query }) => query.data && countAssets(query.data) > 0);
	const isChecking = others.some(({ query }) => query.isFetching);
	const unknown = others.filter(({ query }) => !query.data && !query.error && !query.isFetching);
	const failed = others.filter(({ query }) => query.error || (query.data && query.data.problems.length > 0));

	let state: ReactNode = null;
	if (isChecking) state = <div className="text-text-secondary">Checking the other networks...</div>;
	else if (unknown.length > 0)
		state = (
			<>
				<div className="text-text-secondary">
					{found.length === 0 && "Your assets may be on another network. "}
					{unknown.length === 1 ? "1 network has" : `${unknown.length} networks have`} not been checked yet.
				</div>
				<AppButtonSecondary width="w-auto" onClick={checkAll}>
					Check all networks
				</AppButtonSecondary>
			</>
		);
	else if (found.length + failed.length === 0)
		state = <div className="text-text-secondary">All other networks have been checked as well.</div>;

	return (
		<AppCard className="flex flex-col items-center gap-4 px-4 py-12 text-center">
			<div className="font-bold">Nothing to withdraw found on {nameOf(network)}.</div>
			{assets.zchf !== 0n && <div className="text-text-secondary">ZCHF in the wallet: {zchf(assets.zchf)}</div>}
			{found.length > 0 && (
				<>
					<div className="text-text-secondary">There are assets on another network:</div>
					<div className="flex flex-wrap justify-center gap-2">
						{found.map((n) => (
							<AppButtonSecondary key={n.chainId} width="w-auto" onClick={() => select(n.chainId)}>
								Show {nameOf(n)}
							</AppButtonSecondary>
						))}
					</div>
				</>
			)}
			{!isChecking && failed.length > 0 && <div className="text-text-warning">Not readable: {failed.map(nameOf).join(", ")}.</div>}
			{state}
		</AppCard>
	);
}
