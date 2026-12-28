import { Address } from "viem";

/**
 * Ethereum tokens that Frankencoin has accepted as collateral as of 2026-12-29, plus DAI. Only decides whether a token is
 * shown with its logo: anyone can create a token with a known name. All others are marked as unknown, but can be
 * withdrawn just the same, so nothing breaks if a newer collateral is missing here.
 */
const KNOWN_TOKENS = new Set(
	[
		"0x9d275685dC284C8eB1C79f6ABA7a63Dc75ec890a", // AAPLx
		"0x2E880962A9609aA3eab4DEF919FE9E917E99073B", // BOSS
		"0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", // cbBTC
		"0xD533a949740bb3306d119CC777fa900bA034cd52", // CRV
		"0x6B175474E89094C44Da98b954EedeAC495271d0F", // DAI
		"0x8747a3114Ef7f0eEBd3eB337F745E31dBF81a952", // DQTS
		"0x6810e776880C02933D47DB1b9fc05908e5386b96", // GNO
		"0x343324F53CBEEE3Ee6d171f2a20F005964C98047", // LENDS
		"0x8c1BEd5b9a0928467c9B1341Da1D7BD5e10b6549", // LsETH
		"0x45804880De22913dAFE09f4980848ECE6EcbAf78", // PAXG
		"0x0e6fcE64D9e32ebF5D7cf3f6DEd501415EcA374c", // PGNGI+
		"0x553C7f9C780316FC1D34b8e14ac2465Ab22a090B", // REALU
		"0x2Bd214946806DbEE88Dd3b44b26A21759723d8A2", // SGG
		"0x68fa48B1C2FE52b3D776E1953e0E782b5044Ce28", // SPCXx
		"0xFeDC5f4a6c38211c1338aa411018DFAf26612c08", // SPYon
		"0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", // UNI
		"0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", // WBTC
		"0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH
		"0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", // wstETH
		"0xC174B12B3195D9887e8dA7aA886EC11c13101060", // wXAUH
		"0x68749665FF8D2d112Fa859AA293F07A622782F38", // XAUt
		"0x23346B04a7f55b8760E5860AA5A77383D63491cD", // ysyBOLD
	].map((address) => address.toLowerCase())
);

export const isKnownToken = (address: Address) => KNOWN_TOKENS.has(address.toLowerCase());
