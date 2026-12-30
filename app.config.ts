import { Chain } from "viem";
import { Connector, createConfig, createStorage, CreateConnectorFn, fallback, http, injected } from "@wagmi/core";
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

const createWalletConnect = () =>
	walletConnect({
		projectId: CONFIG.walletConnectId!,
		// The app shows the link itself. The window of WalletConnect loads fonts and images from other servers.
		showQrModal: false,
		telemetryEnabled: false,
		metadata: {
			name: "Frankencoin Fallback",
			description: "Withdraw your Frankencoin assets when the main app is not available",
			// wallets warn if this differs from the page the user is on, and the site can be opened through any gateway
			url: window.location.origin,
			icons: [`${window.location.origin}/icon.png`],
		},
	});

/** Whether the user was connected through WalletConnect when the page was last open. */
function wasWalletConnect(): boolean {
	try {
		if (!CONFIG.walletConnectId || typeof window === "undefined") return false;
		const isLast = JSON.parse(window.localStorage.getItem("wagmi.recentConnectorId") ?? "null") === "walletConnect";
		return isLast && !!JSON.parse(window.localStorage.getItem("wagmi.store") ?? "null")?.state?.current;
	} catch {
		return false; // no storage available
	}
}

export const WAGMI_CONFIG = createConfig({
	chains: WAGMI_CHAINS as unknown as readonly [Chain, ...Chain[]],
	transports,
	// Browser wallets announce themselves (EIP-6963), `injected` covers the ones that do not.
	multiInjectedProviderDiscovery: true,
	connectors: [
		injected(),
		// Only works inside the Safe app, and only if the host of this site allows that. eth.limo does not.
		safe({ allowedDomains: [/^https:\/\/app\.safe\.global$/], unstable_getInfoTimeout: 500 }),
		// Creating it contacts WalletConnect's servers, so otherwise it is created when chosen.
		...(wasWalletConnect() ? [createWalletConnect() as CreateConnectorFn] : []),
	],
	ssr: true,
	storage: createStorage({
		storage: typeof window === "undefined" ? undefined : window.localStorage,
	}),
});

let walletConnector: Connector | undefined;

/** One for the whole visit, so that a second attempt does not open a second connection to WalletConnect's servers. */
export function getWalletConnect(): Connector {
	walletConnector ??=
		WAGMI_CONFIG.connectors.find((c) => c.type === "walletConnect") ?? WAGMI_CONFIG._internal.connectors.setup(createWalletConnect());
	return walletConnector;
}
