import { createContext, useContext } from "react";
import { Address } from "viem";
import { ChainId } from "@frankencoin/zchf";

interface ExitContextValue {
	chainId: ChainId;
	/** the connected account, which owns the assets and receives them */
	account: Address;
	/** ZCHF in the wallet, undefined if not readable */
	zchf?: bigint;
	/** time of the block that was read */
	now: number;
	/** reads the assets again */
	refresh: () => void;
}

/** Undefined in the read-only view, where nothing can be withdrawn. */
export const ExitContext = createContext<ExitContextValue | undefined>(undefined);

export const useExit = () => useContext(ExitContext);
