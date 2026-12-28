import { createStorage, fallback, http } from "@wagmi/core";
import { injected, coinbaseWallet, safe } from "@wagmi/connectors";
import { mainnet, polygon, arbitrum, optimism, avalanche, gnosis, sonic, base, AppKitNetwork } from "@reown/appkit/networks";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { SupportedChains } from "@frankencoin/zchf";

// Everything in here ends up in the published files. No secrets, no RPC keys.
export const CONFIG = {
	app: process.env.NEXT_PUBLIC_APP_URL || "https://frankencoin.velebit.eth.limo",
	wagmiId: process.env.NEXT_PUBLIC_WAGMI_ID || "3321ad5a4f22083fe6fe82208a4c9ddc",
};

// Free endpoint without a key first, then the chain's default endpoint.
// TODO (plan step 2): read through the connected wallet first.
const publicRpc = (url: string) => fallback([http(url), http()]);

// WAGMI CONFIG
export const WAGMI_CHAIN = SupportedChains["mainnet"];
export const WAGMI_CHAINS = Object.values(SupportedChains);
export const WAGMI_METADATA = {
	name: "Frankencoin Fallback",
	description: "Withdraw your Frankencoin assets when the main app is not available",
	// wallets warn if this differs from the page the user is on, and the site can be opened through any gateway
	url: typeof window === "undefined" ? CONFIG.app : window.location.origin,
	icons: ["https://avatars.githubusercontent.com/u/37784886"],
};
export const WAGMI_ADAPTER = new WagmiAdapter({
	networks: WAGMI_CHAINS as AppKitNetwork[],
	transports: {
		[mainnet.id]: publicRpc("https://ethereum-rpc.publicnode.com"),
		[polygon.id]: publicRpc("https://polygon-bor-rpc.publicnode.com"),
		[optimism.id]: publicRpc("https://optimism-rpc.publicnode.com"),
		[arbitrum.id]: publicRpc("https://arbitrum-one-rpc.publicnode.com"),
		[base.id]: publicRpc("https://base-rpc.publicnode.com"),
		[avalanche.id]: publicRpc("https://avalanche-c-chain-rpc.publicnode.com"),
		[gnosis.id]: publicRpc("https://gnosis-rpc.publicnode.com"),
		[sonic.id]: publicRpc("https://sonic-rpc.publicnode.com"),
	},
	batch: {
		multicall: {
			wait: 200,
		},
	},
	connectors: [
		safe({
			allowedDomains: [/gnosis-safe.io$/, /app.safe.global$/, /dhedge.org$/],
		}),
		injected({ shimDisconnect: true }),
		coinbaseWallet({
			appName: WAGMI_METADATA.name,
			appLogoUrl: WAGMI_METADATA.icons[0],
		}),
	],
	ssr: true,
	storage: createStorage({
		storage: typeof window === "undefined" ? undefined : window.localStorage,
	}),
	projectId: CONFIG.wagmiId,
});

export const WAGMI_CONFIG = WAGMI_ADAPTER.wagmiConfig;
