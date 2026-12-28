import { useState } from "react";
import TokenInput from "@components/Input/TokenInput";
import { SavingsAsset, VaultAsset } from "../../lib/onchain/assets";
import { exitSavings, exitVault } from "../../lib/onchain/exits";
import { until, zchf } from "../Assets/format";
import { useExit } from "./ExitContext";
import ExitDialog, { ExitButton, Line } from "./ExitDialog";

export function SavingsExit({ savings }: { savings: SavingsAsset }) {
	return (
		<ExitButton disabled={savings.saved === undefined || savings.interest === undefined}>
			{(close) => <SavingsDialog savings={savings} onClose={close} />}
		</ExitButton>
	);
}

function SavingsDialog({ savings, onClose }: { savings: SavingsAsset; onClose: () => void }) {
	const { account, now } = useExit()!;
	const total = savings.saved! + savings.interest!;
	const [input, setInput] = useState(total.toString());
	const amount = BigInt(input || 0);
	const { lockedUntil } = savings;

	return (
		<ExitDialog
			title="Withdraw Savings"
			label="Withdraw"
			success="Savings withdrawn"
			onClose={onClose}
			blocked={lockedUntil && lockedUntil > now ? `These savings are locked, ${until(lockedUntil, now)}.` : undefined}
			disabled={amount === 0n || amount > total}
			// Everything includes the interest that is added until the transaction is included.
			prepare={async () => exitSavings(savings, account, amount === total ? undefined : amount)}
		>
			<TokenInput
				label="Amount to withdraw"
				symbol="ZCHF"
				value={input}
				onChange={setInput}
				max={total}
				limit={total}
				limitLabel="Available:"
				error={amount > total ? "You have not saved that much." : undefined}
			/>
			<Line label="Interest included in the total">{zchf(savings.interest)}</Line>
		</ExitDialog>
	);
}

export function VaultExit({ vault }: { vault: VaultAsset }) {
	return (
		<ExitButton disabled={vault.shares === undefined || vault.value === undefined}>
			{(close) => <VaultDialog vault={vault} onClose={close} />}
		</ExitButton>
	);
}

function VaultDialog({ vault, onClose }: { vault: VaultAsset; onClose: () => void }) {
	const { account } = useExit()!;
	const shares = vault.shares!;
	const [input, setInput] = useState(shares.toString());
	const amount = BigInt(input || 0);
	const isTooMuch = amount > shares;

	return (
		<ExitDialog
			title="Redeem svZCHF"
			label="Redeem"
			success="svZCHF redeemed"
			onClose={onClose}
			disabled={amount === 0n || isTooMuch}
			prepare={async () => exitVault(vault, account, amount)}
		>
			<TokenInput
				label="Shares to redeem"
				symbol="svZCHF"
				value={input}
				onChange={setInput}
				max={shares}
				limit={shares}
				limitLabel="Available:"
				error={isTooMuch ? "You do not have that much." : undefined}
			/>
			<Line label="You receive">{isTooMuch ? "-" : zchf((vault.value! * amount) / shares)}</Line>
		</ExitDialog>
	);
}
