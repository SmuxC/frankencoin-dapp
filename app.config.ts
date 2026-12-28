import { Chain } from "viem";
import { createConfig, createStorage, fallback, http, injected } from "@wagmi/core";
import { safe, walletConnect } from "@wagmi/connectors";
import { SupportedChains } from "@frankencoin/zchf";
import { publicRpcUrls } from "./lib/onchain/rpc";

// Everything in here ends up in the published files. No secrets, no RPC keys.
export const CONFIG = {
	app: process.env.NEXT_PUBLIC_APP_URL || "https://frankencoin.velebit.eth.limo",
	// WalletConnect is only offered if this is set
	walletConnectId: process.env.NEXT_PUBLIC_WAGMI_ID || undefined,
};

export const WAGMI_CHAIN = SupportedChains["mainnet"];
export const WAGMI_CHAINS = Object.values(SupportedChains);

// Assets are not read through these, but through lib/onchain, which asks the user's wallet first.
const transports = Object.fromEntries(WAGMI_CHAINS.map((c) => [c.id, fallback(publicRpcUrls(c.id).map((url) => http(url)))]));

export const WAGMI_CONFIG = createConfig({
	chains: WAGMI_CHAINS as unknown as readonly [Chain, ...Chain[]],
	transports,
	// Browser wallets announce themselves (EIP-6963), `injected` covers the ones that do not.
	multiInjectedProviderDiscovery: true,
	connectors: [injected(), safe({ allowedDomains: [/app.safe.global$/] })],
	ssr: true,
	storage: createStorage({
		storage: typeof window === "undefined" ? undefined : window.localStorage,
	}),
});

/** Not part of the config on purpose: it would contact WalletConnect's servers on every page load. */
export const createWalletConnect = () =>
	walletConnect({
		projectId: CONFIG.walletConnectId!,
		metadata: {
			name: "Frankencoin Fallback",
			description: "Withdraw your Frankencoin assets when the main app is not available",
			// wallets warn if this differs from the page the user is on, and the site can be opened through any gateway
			url: window.location.origin,
			icons: [`${window.location.origin}/coin/zchf.png`],
		},
	});
