import { useState } from "react";
import { ChainId } from "@frankencoin/zchf";
import { getChain } from "@utils";
import { getCustomRpc, parseRpcUrl, setCustomRpc } from "../lib/onchain/rpc";
import AppButton from "./AppButton";
import AppButtonSecondary from "./AppButtonSecondary";
import AppDialog from "./AppDialog";

interface Props {
	chainId: ChainId;
	onClose: () => void;
	onSaved: () => void;
}

/** Lets the user set an own RPC url. It stays in this browser. */
export default function RpcSettings({ chainId, onClose, onSaved }: Props) {
	const [saved] = useState(() => getCustomRpc(chainId));
	const [input, setInput] = useState(saved ?? "");
	const [error, setError] = useState("");
	const url = parseRpcUrl(input);

	const save = (value: string | undefined) => {
		try {
			setCustomRpc(chainId, value);
		} catch {
			return setError("This browser does not allow saving the setting.");
		}
		onSaved();
		onClose();
	};

	return (
		<AppDialog title={`RPC for ${getChain(chainId).name}`} isOpen onClose={onClose}>
			<div className="text-sm text-text-secondary">
				Used if your wallet cannot answer, before any public RPC. The address is saved in this browser only.
			</div>
			<input
				className="rounded-lg bg-card-content-primary p-3 text-text-primary outline-none"
				placeholder="https://..."
				aria-label="RPC address"
				value={input}
				onChange={(e) => setInput(e.target.value)}
			/>
			<AppButton
				disabled={!url}
				error={error || (input && !url ? "Enter an address that starts with https:// or http://localhost" : undefined)}
				onClick={() => save(url)}
			>
				Save
			</AppButton>
			{saved && <AppButtonSecondary onClick={() => save(undefined)}>Remove</AppButtonSecondary>}
		</AppDialog>
	);
}
