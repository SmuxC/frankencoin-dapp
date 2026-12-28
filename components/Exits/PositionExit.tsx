import { useState } from "react";
import AppButtonSecondary from "@components/AppButtonSecondary";
import TokenInput from "@components/Input/TokenInput";
import { PositionAsset } from "../../lib/onchain/assets";
import { isKnownToken } from "../../lib/onchain/knownTokens";
import { affordableCollateral, exitPosition, planPosition, PositionState } from "../../lib/onchain/exits";
import { tokenAmount, until, zchf } from "../Assets/format";
import { useExit } from "./ExitContext";
import ExitDialog, { ExitButton, Line } from "./ExitDialog";

const isReadable = (p: PositionAsset) =>
	![p.collateral?.decimals, p.collateralBalance, p.minimumCollateral, p.minted, p.repayAmount, p.price].includes(undefined) &&
	![p.challengedAmount, p.cooldown, p.closed].includes(undefined as never);

function blockedReason(p: PositionAsset, now: number): string | undefined {
	if (p.challengedAmount! > 0n) return "This position is being challenged. Its collateral is locked until the challenge has ended.";
	const hasNoCooldown = p.closed && p.version === 1;
	if (p.cooldown! >= now && !hasNoCooldown) return `This position is in its cooldown period, ${until(p.cooldown!, now)}.`;
	return undefined;
}

export default function PositionExit({ position }: { position: PositionAsset }) {
	return (
		<ExitButton disabled={!isReadable(position) || position.collateralBalance === 0n}>
			{(close) => <PositionDialog position={position} onClose={close} />}
		</ExitButton>
	);
}

function PositionDialog({ position, onClose }: { position: PositionAsset; onClose: () => void }) {
	const { chainId, zchf: funds, now } = useExit()!;
	const state = position as PositionState;
	const token = position.collateral!;
	const [input, setInput] = useState(state.collateralBalance.toString());

	const withdraw = BigInt(input || 0);
	const isTooMuch = withdraw > state.collateralBalance;
	const plan = planPosition(state, isTooMuch ? state.collateralBalance : withdraw);
	const missing = funds !== undefined && plan.cost > funds ? plan.cost - funds : 0n;
	const affordable = funds === undefined ? 0n : affordableCollateral(state, funds);
	const isWorthwhile = affordable * state.price >= 10n ** 36n; // at least 1 ZCHF at the liquidation price

	const inputError = isTooMuch
		? "The position does not hold that much."
		: plan.isBelowMinimum
		? `Withdraw everything, or leave at least the minimum in the position.`
		: undefined;

	return (
		<ExitDialog
			title={`Withdraw ${token.symbol}`}
			label={plan.cost > 0n ? "Repay and Withdraw" : "Withdraw"}
			success={`${token.symbol} withdrawn`}
			onClose={onClose}
			blocked={blockedReason(position, now)}
			disabled={withdraw === 0n || !!inputError || missing > 0n}
			payout={{ token: token.address, from: position.address, amount: withdraw }}
			prepare={(sources) => exitPosition(position.address, state, withdraw, chainId, sources)}
		>
			<TokenInput
				label="Collateral to withdraw"
				symbol={token.symbol}
				hideLogo={!isKnownToken(token.address)}
				digit={token.decimals}
				value={input}
				onChange={setInput}
				max={state.collateralBalance}
				limit={state.collateralBalance}
				limitDigit={token.decimals}
				limitLabel="In the position:"
				error={inputError}
			/>
			{!isKnownToken(token.address) && <div className="break-all text-sm text-text-warning">Unknown token {token.address}</div>}
			<div className="flex flex-col gap-1">
				<Line label="You pay to repay the debt" isWarning={missing > 0n}>
					{zchf(plan.cost)}
				</Line>
				<Line label="In your wallet">{zchf(funds)}</Line>
				{missing > 0n && (
					<Line label="Missing" isWarning>
						{zchf(missing)}
					</Line>
				)}
				{plan.newMinted > 0n && <Line label="Debt that remains">{zchf(plan.newMinted)}</Line>}
				{plan.newCollateral > 0n && <Line label="Collateral that remains">{tokenAmount(plan.newCollateral, token)}</Line>}
				{plan.newCollateral > 0n && <Line label="Minimum collateral">{tokenAmount(state.minimumCollateral, token)}</Line>}
			</div>
			{missing > 0n && isWorthwhile && (
				<AppButtonSecondary onClick={() => setInput(affordable.toString())}>
					Withdraw what my ZCHF allows: {tokenAmount(affordable, token)}
				</AppButtonSecondary>
			)}
			{missing > 0n && !isWorthwhile && (
				<div className="text-sm text-text-secondary">
					Your ZCHF does not suffice to withdraw a part either. Get more ZCHF first, for example on a decentralized exchange.
				</div>
			)}
		</ExitDialog>
	);
}
