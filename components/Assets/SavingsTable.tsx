import { Address } from "viem";
import { ChainId } from "@frankencoin/zchf";
import { Assets, SavingsAsset, VaultAsset } from "../../lib/onchain/assets";
import { useExit } from "../Exits/ExitContext";
import { SavingsExit, VaultExit } from "../Exits/SavingsExits";
import AssetTable, { Cell, TokenCell } from "./AssetTable";
import { amount, NOT_READABLE, timeTo, toNumber, zchf } from "./format";

interface Row {
	name: string;
	address: Address;
	symbol: "ZCHF" | "svZCHF";
	balance?: bigint;
	/** including interest */
	worth?: bigint;
	/** one of the two */
	savings?: SavingsAsset;
	vault?: VaultAsset;
}

export default function SavingsTable({ chainId, assets, now }: { chainId: ChainId; assets: Assets; now: number }) {
	const exit = useExit();
	const { savings, vault } = assets;
	const rows: Row[] = savings.map((s) => ({
		name: "Savings",
		address: s.module,
		symbol: "ZCHF",
		balance: s.saved,
		worth: s.saved === undefined || s.interest === undefined ? undefined : s.saved + s.interest,
		savings: s,
	}));
	if (vault)
		rows.push({ vault, name: "Savings Vault", address: vault.vault, symbol: "svZCHF", balance: vault.shares, worth: vault.value });

	return (
		<AssetTable
			rows={rows}
			rowKey={(r) => r.address}
			action={exit && ((r) => (r.savings ? <SavingsExit savings={r.savings} /> : <VaultExit vault={r.vault!} />))}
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
					subHeader: "",
					sortBy: (r) => (r.savings ? r.savings.lockedUntil : 0),
					cell: (r) => <SavingsState row={r} now={now} />,
				},
			]}
		/>
	);
}

function SavingsState({ row, now }: { row: Row; now: number }) {
	if (!row.savings) return <Cell value="Available" />; // the module behind the vault does not lock deposits
	const { lockedUntil } = row.savings;
	if (lockedUntil === undefined) return <Cell value={NOT_READABLE} />;
	if (row.savings.isBlocked) return <Cell value="Blocked" sub="interest cannot be paid out" isWarning />;
	return lockedUntil > now ? <Cell value="Locked" sub={timeTo("unlocks", lockedUntil, now)} isWarning /> : <Cell value="Available" />;
}
