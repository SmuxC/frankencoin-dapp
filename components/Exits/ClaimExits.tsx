import { useState } from "react";
import TokenInput from "@components/Input/TokenInput";
import { AmplifiedAsset, ChallengeAsset, PendingReturnAsset } from "../../lib/onchain/assets";
import { CANCEL_MARGIN_SECONDS, cancelChallenge, claimReturn, exitAmplified } from "../../lib/onchain/exits";
import { tokenAmount, until, zchf } from "../Assets/format";
import { useExit } from "./ExitContext";
import ExitDialog, { ExitButton, Line } from "./ExitDialog";

export function AmplifiedExit({ position }: { position: AmplifiedAsset }) {
	const { liquidity, borrowed, usdAmount, zchfAmount } = position;
	const isReadable = ![liquidity, borrowed, usdAmount, zchfAmount].includes(undefined);
	return (
		<ExitButton disabled={!isReadable || liquidity === 0n}>
			{(close) => <AmplifiedDialog position={position} onClose={close} />}
		</ExitButton>
	);
}

function AmplifiedDialog({ position, onClose }: { position: AmplifiedAsset; onClose: () => void }) {
	const { chainId, zchf: funds } = useExit()!;
	const [input, setInput] = useState("100");
	const percent = BigInt(input || 0);
	const isValid = percent > 0n && percent <= 100n;
	const part = (value: bigint) => (isValid ? (value * percent) / 100n : 0n);

	const repay = part(position.borrowed!);
	const fromPool = part(position.zchfAmount!);
	const fromWallet = repay > fromPool ? repay - fromPool : 0n;
	const missing = funds !== undefined && fromWallet > funds ? fromWallet - funds : 0n;

	return (
		<ExitDialog
			title="Withdraw Liquidity"
			label="Withdraw"
			success="Liquidity withdrawn"
			onClose={onClose}
			problem={
				!isValid && input !== "" ? "Enter a number from 1 to 100" : missing > 0n ? "Not enough ZCHF in your wallet" : undefined
			}
			disabled={!isValid}
			prepare={(sources) => exitAmplified(position, part(position.liquidity!), chainId, sources)}
		>
			<TokenInput
				label="Share to withdraw, in percent"
				symbol="%"
				hideLogo
				digit={0}
				value={input}
				onChange={setInput}
				max={100n}
				limit={100n}
				limitDigit={0}
				limitLabel="Available:"
				limitUnit="%"
			/>
			<div className="flex flex-col gap-1">
				<Line label="You receive about">{tokenAmount(part(position.usdAmount!), position.usd)}</Line>
				{fromPool > repay && <Line label="and">{zchf(fromPool - repay)}</Line>}
				<Line label="Debt repaid">{zchf(repay)}</Line>
				{fromWallet > 0n && (
					<Line label="of which from your wallet" isWarning={missing > 0n}>
						{zchf(fromWallet)}
					</Line>
				)}
				<Line label="In your wallet">{zchf(funds)}</Line>
				{missing > 0n && (
					<Line label="Missing" isWarning>
						{zchf(missing)}
					</Line>
				)}
			</div>
			<div className="text-sm text-text-secondary">All fees that have built up are paid out as well.</div>
		</ExitDialog>
	);
}

export function ChallengeExit({ challenge }: { challenge: ChallengeAsset }) {
	const { now } = useExit()!;
	const { cancellableUntil } = challenge;
	return (
		<ExitButton
			label="Cancel"
			disabled={cancellableUntil === undefined}
			isBlocked={cancellableUntil !== undefined && now > cancellableUntil - CANCEL_MARGIN_SECONDS}
		>
			{(close) => <ChallengeDialog challenge={challenge} onClose={close} />}
		</ExitButton>
	);
}

function ChallengeDialog({ challenge, onClose }: { challenge: ChallengeAsset; onClose: () => void }) {
	const { chainId, now } = useExit()!;
	const latest = challenge.cancellableUntil! - CANCEL_MARGIN_SECONDS;
	const isTooLate = now > latest;

	return (
		<ExitDialog
			title={`Cancel Challenge ${challenge.number}`}
			label="Cancel Challenge"
			success="Challenge cancelled"
			onClose={onClose}
			problem={isTooLate ? "Too late to cancel" : undefined}
			blocked={isTooLate ? "Your collateral is returned to you when someone bids for the position." : undefined}
			payout={challenge.collateral && { token: challenge.collateral.address, from: challenge.hub, amount: challenge.size }}
			prepare={(sources) => cancelChallenge(challenge, chainId, sources)}
		>
			<Line label="You receive">{tokenAmount(challenge.size, challenge.collateral)}</Line>
			{!isTooLate && (
				<div className="text-sm text-text-warning">
					Possible {until(latest, now)}. Confirm the transaction right away with a normal fee: if it is included after the first
					phase of the challenge has ended, it buys the collateral of the position with your ZCHF instead.
				</div>
			)}
		</ExitDialog>
	);
}

export function ReturnExit({ pending }: { pending: PendingReturnAsset }) {
	const { account } = useExit()!;
	return (
		<ExitButton label="Claim">
			{(close) => (
				<ExitDialog
					title={`Claim ${pending.collateral.symbol}`}
					label="Claim"
					success={`${pending.collateral.symbol} withdrawn`}
					onClose={close}
					payout={{ token: pending.collateral.address, from: pending.hub, amount: pending.amount }}
					prepare={async () => claimReturn(pending, account)}
				>
					<Line label="You receive">{tokenAmount(pending.amount, pending.collateral)}</Line>
				</ExitDialog>
			)}
		</ExitButton>
	);
}
