import { ReactElement, ReactNode, useState } from "react";
import { Address } from "viem";
import { ChainId } from "@frankencoin/zchf";
import AppBox from "@components/AppBox";
import DisplayTokenValue from "@components/DisplayTokenValue";
import Table from "@components/Table";
import TableBody from "@components/Table/TableBody";
import TableHeader from "@components/Table/TableHead";
import TableRow from "@components/Table/TableRow";
import { useContractUrl } from "@hooks";
import { getChain, shortenAddress } from "@utils";
import { isKnownToken } from "../../lib/onchain/knownTokens";

export interface Column<T> {
	header: string;
	subHeader: string;
	cell: (row: T) => ReactElement;
	/** Largest first. Unreadable values (undefined) come first, so that they are noticed. */
	sortBy: (row: T) => number | bigint | undefined;
}

interface Props<T> {
	title: string;
	columns: Column<T>[];
	rows: T[];
	rowKey: (row: T) => string;
	/** header of the column the table is sorted by at first */
	defaultTab?: string;
	/** button at the end of each row */
	action?: (row: T) => ReactElement;
}

/** A titled table in the design of the first fallback app. The first column should use TokenCell. */
export default function AssetTable<T>({ title, columns, rows, rowKey, defaultTab, action }: Props<T>) {
	const headers = columns.map((c) => c.header);
	const subHeaders = columns.map((c) => c.subHeader);
	const [tab, setTab] = useState(defaultTab ?? headers[0]);
	const [reverse, setReverse] = useState(false);

	if (rows.length === 0) return null;

	const isSortable = rows.length > 1;
	const { sortBy } = columns.find((c) => c.header === tab) ?? columns[0];
	const sorted = [...rows].sort((a, b) => {
		const [x, y] = [sortBy(a) ?? Infinity, sortBy(b) ?? Infinity];
		return x === y ? 0 : x < y ? 1 : -1;
	});
	if (reverse) sorted.reverse();

	const handleTabOnChange = (header: string) => {
		setReverse(tab === header ? !reverse : false);
		setTab(header);
	};

	return (
		<div>
			<h3 className="mb-2 font-bold text-text-primary">{title}</h3>
			<Table>
				{/* On mobile, the header only offers sorting. */}
				<div className={isSortable ? "" : "max-md:hidden"}>
					<TableHeader
						headers={headers}
						subHeaders={subHeaders}
						tab={isSortable ? tab : ""}
						reverse={reverse}
						tabOnChange={isSortable ? handleTabOnChange : undefined}
						actionCol={!!action}
					/>
				</div>
				<TableBody>
					{sorted.map((row) => (
						<TableRow
							key={rowKey(row)}
							headers={headers}
							subHeaders={subHeaders}
							tab={isSortable ? tab : ""}
							className={isSortable ? "" : "max-md:rounded-t-lg"}
							actionCol={action?.(row)}
						>
							{columns.map((c) => (
								<div key={c.header}>{c.cell(row)}</div>
							))}
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	);
}

/** Main value with a secondary value below. */
export function Cell({ value, sub, isWarning }: { value: ReactNode; sub?: ReactNode; isWarning?: boolean }) {
	return (
		<div className="flex flex-col">
			<span className={isWarning ? "font-bold text-text-warning" : ""}>{value}</span>
			<span className="text-sm font-normal text-text-subheader">{sub}</span>
		</div>
	);
}

interface TokenCellProps {
	chainId: ChainId;
	symbol: string;
	/** set for tokens that anyone could have chosen, to mark those that only claim to be a known one */
	collateral?: Address;
	/** contract to open in the explorer */
	address: Address;
	value: ReactNode;
	sub: ReactNode;
}

/** First column: token logo that links to the explorer, and two lines. */
export function TokenCell({ chainId, symbol, collateral, address, value, sub }: TokenCellProps) {
	const url = useContractUrl(address, getChain(chainId));
	const isUnknown = !!collateral && !isKnownToken(collateral);
	const logo = isUnknown ? "" : symbol;
	const lines = isUnknown ? (
		<>
			{sub}
			<span className="block text-text-warning">Unknown token {shortenAddress(collateral)}</span>
		</>
	) : (
		sub
	);
	return (
		<>
			<div className="max-md:hidden">
				<DisplayTokenValue symbol={logo} url={url} amount={value} value={lines} />
			</div>
			<AppBox className="mb-5 md:hidden">
				<DisplayTokenValue symbol={logo} url={url} amount={value} value={lines} />
			</AppBox>
		</>
	);
}
