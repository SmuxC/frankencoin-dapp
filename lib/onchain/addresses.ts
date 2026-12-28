import { Address, getContractAddress } from "viem";
import { ADDRESS } from "@frankencoin/zchf";

/**
 * Factories create their contracts with CREATE, so the address of the nth contract follows from the factory address
 * and n. That replaces searching the event history, which most free RPCs refuse.
 *
 * `known` is the highest n when this was last updated (2026-12-28). It does not have to be current: the lookup checks
 * MARGIN addresses beyond it and continues for as long as it finds something.
 */
export interface Factory {
	address: Address;
	first: number;
	known: number;
}

export const MARGIN = 100;

const mainnet = ADDRESS[1];

export const POSITION_FACTORIES: (Factory & { version: 1 | 2; hub: Address; knownChallenges: number })[] = [
	{ version: 1, address: mainnet.positionFactoryV1, hub: mainnet.mintingHubV1, first: 1, known: 60, knownChallenges: 10 },
	{ version: 2, address: mainnet.positionFactoryV2, hub: mainnet.mintingHubV2, first: 1, known: 248, knownChallenges: 26 },
];

/** The amplifier creates the template of its positions first, so positions start at 2. */
export const AMPLIFIERS: Record<number, Factory> = {
	1: { address: mainnet.uniswapAmplifier, first: 2, known: 12 },
	10: { address: ADDRESS[10].uniswapAmplifier, first: 2, known: 11 },
};

export const nthContract = (factory: Address, n: number): Address => getContractAddress({ from: factory, nonce: BigInt(n) });

export const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
