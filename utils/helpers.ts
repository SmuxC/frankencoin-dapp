import { ChainId } from "@frankencoin/zchf";
import { WAGMI_CHAIN, WAGMI_CHAINS } from "../app.config";

export const getChain = (id: ChainId) => {
	return WAGMI_CHAINS.find((c) => c.id == id) ?? WAGMI_CHAIN;
};
