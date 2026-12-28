import { ChainId } from "@frankencoin/zchf";
import { FormatType, formatCurrency, formatDate } from "@utils";
import { AmplifiedAsset, ChallengeAsset, PendingReturnAsset } from "../../lib/onchain/assets";
import { useExit } from "../Exits/ExitContext";
import { AmplifiedExit, ChallengeExit, ReturnExit } from "../Exits/ClaimExits";
import AssetTable, { Cell, TokenCell } from "./AssetTable";
import { NOT_READABLE, timeLeft, toNumber, tokenAmount, until, zchf } from "./format";

export function AmplifiedTable({ chainId, amplified, now }: { chainId: ChainId; amplified: AmplifiedAsset[]; now: number }) {
	const exit = useExit();
	const price = (value: number) => formatCurrency(value, 2, 4, FormatType.us);

	return (
		<AssetTable
			title="Amplified Liquidity"
			rows={amplified}
			rowKey={(a) => a.address}
			defaultTab="Borrowed"
			action={exit && ((a) => <AmplifiedExit position={a} />)}
			columns={[
				{
					header: "Assets",
					subHeader: "Without Fees",
					sortBy: (a) => (a.usd.decimals === undefined ? undefined : toNumber(a.usdAmount, a.usd.decimals)),
					cell: (a) => (
						<TokenCell
							chainId={chainId}
							symbol={a.usd.symbol}
							address={a.address}
							value={tokenAmount(a.usdAmount, a.usd)}
							sub={zchf(a.zchfAmount)}
						/>
					),
				},
				{
					header: "Price Range",
					subHeader: "Unit",
					sortBy: (a) => a.priceRange?.low,
					cell: (a) => (
						<Cell
							value={a.priceRange ? `${price(a.priceRange.low)} - ${price(a.priceRange.high)}` : NOT_READABLE}
							sub={`ZCHF/${a.usd.symbol}`}
						/>
					),
				},
				{
					header: "Borrowed",
					subHeader: "",
					sortBy: (a) => toNumber(a.borrowed),
					cell: (a) => <Cell value={zchf(a.borrowed)} />,
				},
				{
					header: "State",
					subHeader: "Time Left",
					sortBy: (a) => (a.expiration === undefined ? undefined : -a.expiration),
					cell: ({ expiration }) => {
						if (expiration === undefined) return <Cell value={NOT_READABLE} />;
						return expiration > now ? (
							<Cell value="Open" sub={timeLeft(expiration, now)} />
						) : (
							<Cell value="Expired" sub={`since ${formatDate(expiration)}`} isWarning />
						);
					},
				},
			]}
		/>
	);
}

export function ChallengesTable({ chainId, challenges, now }: { chainId: ChainId; challenges: ChallengeAsset[]; now: number }) {
	const exit = useExit();

	return (
		<AssetTable
			title="Challenges"
			rows={challenges}
			rowKey={(c) => `${c.hub}-${c.number}`}
			defaultTab="Started"
			action={exit && ((c) => <ChallengeExit challenge={c} />)}
			columns={[
				{
					header: "Size",
					subHeader: "Challenge",
					sortBy: (c) => (c.collateral?.decimals === undefined ? undefined : toNumber(c.size, c.collateral.decimals)),
					cell: (c) => (
						<TokenCell
							chainId={chainId}
							symbol={c.collateral?.symbol ?? ""}
							collateral={c.collateral?.address}
							address={c.position}
							value={tokenAmount(c.size, c.collateral)}
							sub={`No. ${c.number}`}
						/>
					),
				},
				{
					header: "Started",
					subHeader: "",
					sortBy: (c) => c.start,
					cell: (c) => <Cell value={formatDate(c.start)} />,
				},
				{
					header: "State",
					subHeader: "Time Left",
					sortBy: (c) => c.cancellableUntil,
					cell: ({ cancellableUntil }) => {
						if (cancellableUntil === undefined) return <Cell value={NOT_READABLE} />;
						return cancellableUntil >= now ? (
							<Cell value="Can Be Cancelled" sub={until(cancellableUntil, now)} />
						) : (
							<Cell value="In Auction" sub="returned when someone bids" isWarning />
						);
					},
				},
			]}
		/>
	);
}

export function PendingReturnsTable({ chainId, returns }: { chainId: ChainId; returns: PendingReturnAsset[] }) {
	const exit = useExit();

	return (
		<AssetTable
			title="Postponed Returns"
			rows={returns}
			rowKey={(r) => `${r.hub}-${r.collateral.address}`}
			action={exit && ((r) => <ReturnExit pending={r} />)}
			columns={[
				{
					header: "Amount",
					subHeader: "From",
					sortBy: (r) => (r.collateral.decimals === undefined ? undefined : toNumber(r.amount, r.collateral.decimals)),
					cell: (r) => (
						<TokenCell
							chainId={chainId}
							symbol={r.collateral.symbol}
							collateral={r.collateral.address}
							address={r.hub}
							value={tokenAmount(r.amount, r.collateral)}
							sub="Ended challenge"
						/>
					),
				},
				{ header: "State", subHeader: "", sortBy: () => 0, cell: () => <Cell value="Available" /> },
			]}
		/>
	);
}
