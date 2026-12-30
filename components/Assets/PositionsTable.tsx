import { ChainId } from "@frankencoin/zchf";
import { PositionAsset, Token } from "../../lib/onchain/assets";
import { useExit } from "../Exits/ExitContext";
import PositionExit from "../Exits/PositionExit";
import AssetTable, { Cell, TokenCell } from "./AssetTable";
import { amount, NOT_READABLE, toNumber, tokenAmount, zchf } from "./format";
import { collateralValue, positionState } from "./positionState";

/** Prices have 36 decimals minus those of the collateral. */
const priceDecimals = (token?: Token) => (token?.decimals === undefined ? undefined : 36 - token.decimals);

export default function PositionsTable({ chainId, positions, now }: { chainId: ChainId; positions: PositionAsset[]; now: number }) {
	const exit = useExit();

	return (
		<AssetTable
			rows={positions}
			rowKey={(p) => p.address}
			defaultTab="State"
			action={exit && ((p) => <PositionExit position={p} />)}
			columns={[
				{
					header: "Collateral",
					subHeader: "Liquidation Value",
					sortBy: (p) => toNumber(collateralValue(p)),
					cell: (p) => (
						<TokenCell
							chainId={chainId}
							symbol={p.collateral?.symbol ?? ""}
							collateral={p.collateral?.address}
							address={p.address}
							value={
								<>
									{tokenAmount(p.collateralBalance, p.collateral)}
									<span className="text-sm"> v{p.version}</span>
								</>
							}
							sub={zchf(collateralValue(p))}
						/>
					),
				},
				{
					header: "Liquidation Price",
					subHeader: "Min. Collateral",
					sortBy: (p) => (p.collateral?.decimals === undefined ? undefined : toNumber(p.price, priceDecimals(p.collateral))),
					cell: (p) => (
						<Cell
							value={amount(p.price, priceDecimals(p.collateral), "ZCHF")}
							sub={tokenAmount(p.minimumCollateral, p.collateral)}
						/>
					),
				},
				{
					header: "To Repay",
					subHeader: "Minted",
					sortBy: (p) => toNumber(p.repayAmount),
					cell: (p) => <Cell value={zchf(p.repayAmount)} sub={zchf(p.minted)} />,
				},
				{
					header: "State",
					subHeader: "",
					// within the same state, the one that expires first
					sortBy: (p) => positionState(p, now).urgency * 1e13 - (p.expiration ?? 0),
					cell: (p) => {
						const { label, detail, isWarning } = positionState(p, now);
						return <Cell value={label === "Not readable" ? NOT_READABLE : label} sub={detail} isWarning={isWarning} />;
					},
				},
			]}
		/>
	);
}
