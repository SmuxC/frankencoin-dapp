import { useState } from "react";
import { Connector, CreateConnectorFn, useConnect, useConnection, useConnectors, useDisconnect } from "wagmi";
import { CONFIG, createWalletConnect } from "../app.config";
import AddressLabel from "./AddressLabel";
import AppButton from "./AppButton";
import AppButtonSecondary from "./AppButtonSecondary";
import AppDialog from "./AppDialog";

export default function WalletConnect() {
	const [isOpen, setIsOpen] = useState(false);
	const { address } = useConnection();
	const { mutate: disconnect } = useDisconnect();

	if (address) {
		return (
			<div className="flex items-center gap-4">
				<AddressLabel address={address} className="font-bold" />
				<AppButtonSecondary size="small" width="w-auto" onClick={() => disconnect({})}>
					Disconnect
				</AppButtonSecondary>
			</div>
		);
	}

	return (
		<>
			<AppButton width="w-auto" onClick={() => setIsOpen(true)}>
				Connect Wallet
			</AppButton>
			<AppDialog title="Connect Wallet" isOpen={isOpen} onClose={() => setIsOpen(false)}>
				<WalletList onConnected={() => setIsOpen(false)} />
			</AppDialog>
		</>
	);
}

function WalletList({ onConnected }: { onConnected: () => void }) {
	const connectors = useConnectors();
	const { mutate: connect, isPending, error, reset } = useConnect();

	const isFramed = window.self !== window.top;
	const announced = connectors.filter((c) => c.type === "injected" && c.id !== "injected");
	const hasUnannounced = announced.length === 0 && "ethereum" in window;
	const wallets = [...announced, ...connectors.filter((c) => (c.id === "injected" && hasUnannounced) || (c.id === "safe" && isFramed))];

	const handleConnect = (connector: Connector | CreateConnectorFn) => {
		reset();
		connect({ connector }, { onSuccess: onConnected });
	};

	return (
		<div className="flex flex-col gap-3">
			{wallets.map((c) => (
				<AppButtonSecondary key={c.uid} disabled={isPending} onClick={() => handleConnect(c)}>
					{c.icon && (
						<picture>
							<img src={c.icon.trim()} alt="" className="h-6 w-6 rounded" />
						</picture>
					)}
					{c.id === "injected" ? "Browser wallet" : c.name}
				</AppButtonSecondary>
			))}
			{wallets.length === 0 && (
				<div className="text-text-secondary">
					No browser wallet found. Install one, or open this page in the browser of your wallet app.
				</div>
			)}
			{CONFIG.walletConnectId && (
				<AppButtonSecondary disabled={isPending} onClick={() => handleConnect(createWalletConnect())}>
					WalletConnect
				</AppButtonSecondary>
			)}
			{isPending && <div className="text-sm text-text-secondary">Confirm the connection in your wallet.</div>}
			{error && <div className="text-sm text-text-warning">{error.message.split("\n")[0]}</div>}
		</div>
	);
}
