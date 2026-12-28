import { Address } from "viem";
import { ChainId } from "@frankencoin/zchf";
import { Assets, SavingsAsset } from "../../lib/onchain/assets";
import AssetTable, { Cell, TokenCell } from "./AssetTable";
import { amount, NOT_READABLE, toNumber, until, zchf } from "./format";

interface Row {
	name: string;
	address: Address;
	symbol: "ZCHF" | "svZCHF";
	balance?: bigint;
	/** including interest */
	worth?: bigint;
	/** undefined for the vault, where it is part of the worth */
	savings?: SavingsAsset;
}

export default function SavingsTable({ chainId, assets, now }: { chainId: ChainId; assets: Assets; now: number }) {
	const { savings, vault } = assets;
	const rows: Row[] = savings.map((s) => ({
		name: "Savings",
		address: s.module,
		symbol: "ZCHF",
		balance: s.saved,
		worth: s.saved === undefined || s.interest === undefined ? undefined : s.saved + s.interest,
		savings: s,
	}));
	if (vault) rows.push({ name: "Savings Vault", address: vault.vault, symbol: "svZCHF", balance: vault.shares, worth: vault.value });

	return (
		<AssetTable
			title="Savings"
			rows={rows}
			rowKey={(r) => r.address}
			columns={[
				{
					header: "Balance",
					subHeader: "Type",
					sortBy: (r) => toNumber(r.balance),
					cell: (r) => (
						<TokenCell
							chainId={chainId}
							symbol={r.symbol}
							address={r.address}
							value={amount(r.balance, 18, r.symbol)}
							sub={r.name}
						/>
					),
				},
				{
					header: "Worth",
					subHeader: "Interest",
					sortBy: (r) => toNumber(r.worth),
					cell: (r) => <Cell value={zchf(r.worth)} sub={r.savings ? zchf(r.savings.interest) : "included"} />,
				},
				{
					header: "State",
					subHeader: "Time Left",
					sortBy: (r) => (r.savings ? r.savings.lockedUntil : 0),
					cell: (r) => <SavingsState row={r} now={now} />,
				},
			]}
		/>
	);
}

function SavingsState({ row, now }: { row: Row; now: number }) {
	if (!row.savings) return <Cell value="Not checked" sub="may be locked" />;
	const { lockedUntil } = row.savings;
	if (lockedUntil === undefined) return <Cell value={NOT_READABLE} />;
	return lockedUntil > now ? <Cell value="Locked" sub={until(lockedUntil, now)} isWarning /> : <Cell value="Available" />;
}
