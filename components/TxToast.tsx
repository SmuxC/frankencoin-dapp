import Link from "next/link";
import { getChain, shortenHash, transactionLink } from "@utils";
import { Hash } from "viem";
import { useChainId } from "wagmi";
import { ChainId } from "@frankencoin/zchf";

export const TxToast = (props: {
	title: string;
	rows: { title: string; value?: string | JSX.Element; hash?: Hash }[];
	success?: boolean;
	/** Chain the transaction was sent on; defaults to the currently connected chain. Pass it when the wallet can switch chains while the toast is open. */
	chainId?: ChainId;
}) => {
	const { title, rows, success = true } = props;
	const connectedChainId = useChainId() as ChainId;
	// uses the viem default block explorer of the chain, so links match the chain the transaction was sent on
	const chain = getChain(props.chainId ?? connectedChainId);
	let reasonLine: number;

	return (
		<div className="flex flex-col text-text-primary">
			<div className="font-bold mb-2">{title}</div>
			{rows.map((row, i) => {
				if (row.value?.toString().includes("with the following reason")) reasonLine = i + 1;
				return (
					<div className="flex items-center gap-1 justify-between text-sm" style={{ minHeight: 8 }} key={row.title}>
						{row.title && <div>{row.title}</div>}
						{row.hash ? (
							<Link
								href={transactionLink(chain?.blockExplorers?.default.url, row.hash)}
								target="_blank"
								className="text-link"
							>
								{shortenHash(row.hash)}
							</Link>
						) : (
							<div className={i == reasonLine ? "font-bold uppercase" : ""}>{row.value}</div>
						)}
					</div>
				);
			})}
		</div>
	);
};
