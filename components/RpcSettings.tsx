import { FormEvent, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCaretDown } from "@fortawesome/free-solid-svg-icons";
import { ChainId } from "@frankencoin/zchf";
import { useDapp } from "@hooks";
import { getChain } from "@utils";
import { getCustomRpc, parseRpcUrl, setCustomRpc } from "../lib/onchain/rpc";
import AppButton from "./AppButton";
import AppButtonSecondary from "./AppButtonSecondary";
import AppDialog from "./AppDialog";
import ChainLogo from "./ChainLogo";
import { DropdownItem } from "./Dropdown";

interface Props {
	/** the network that is expanded at first */
	initial: ChainId;
	onClose: () => void;
}

/** Lets the user set an own RPC url for each network. It stays in this browser. */
export default function RpcSettings({ initial, onClose }: Props) {
	const { networks } = useDapp();
	const [expanded, setExpanded] = useState<ChainId | undefined>(initial);

	return (
		<AppDialog title="Custom RPC" isOpen onClose={onClose}>
			<div className="text-sm text-text-secondary">
				Used if your wallet is on another network or cannot answer, before any public RPC. It is saved in this browser only.
			</div>
			<div className="-mx-3 -mb-2">
				{networks.map(({ chainId }) => {
					const { name } = getChain(chainId);
					const isExpanded = chainId === expanded;
					const isCustom = !!getCustomRpc(chainId);
					return (
						<div key={chainId}>
							<DropdownItem isLight isExpanded={isExpanded} onClick={() => setExpanded(isExpanded ? undefined : chainId)}>
								<ChainLogo chain={name} size={6} />
								<span className="flex-1 font-semibold">{name}</span>
								<span className={`text-sm ${isCustom ? "text-text-active" : "text-text-secondary"}`}>
									{isCustom ? "Custom" : "Default"}
								</span>
								<FontAwesomeIcon
									icon={faCaretDown}
									className={`h-3 w-3 text-text-secondary ${isExpanded ? "rotate-180" : ""}`}
								/>
							</DropdownItem>
							{isExpanded && <RpcForm chainId={chainId} onDone={() => setExpanded(undefined)} />}
						</div>
					);
				})}
			</div>
		</AppDialog>
	);
}

function RpcForm({ chainId, onDone }: { chainId: ChainId; onDone: () => void }) {
	const { account, networks, network } = useDapp();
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
		const { query } = networks.find((n) => n.chainId === chainId)!;
		// Networks that were not read yet stay that way.
		if (account && (chainId === network.chainId || query.data || query.error)) query.refetch();
		onDone();
	};

	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (url) save(url);
	};

	return (
		<div className="flex flex-col gap-2 px-3 pb-4 pt-1">
			<form className="flex flex-col gap-2" onSubmit={submit}>
				<input
					className="w-full rounded-lg bg-card-body-primary p-3 text-text-primary outline-none md:text-sm"
					placeholder="https://... or wss://..."
					aria-label={`RPC address for ${getChain(chainId).name}`}
					value={input}
					onChange={(e) => setInput(e.target.value)}
				/>
				<AppButton disabled={!url} error={error}>
					{input.trim() && !url ? "Use https://, wss:// or localhost" : "Save"}
				</AppButton>
			</form>
			{saved && <AppButtonSecondary onClick={() => save(undefined)}>Remove</AppButtonSecondary>}
		</div>
	);
}
