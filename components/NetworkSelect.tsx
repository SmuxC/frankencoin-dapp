import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCaretDown } from "@fortawesome/free-solid-svg-icons";
import { Network, useDapp } from "@hooks";
import { getChain } from "@utils";
import ChainLogo from "./ChainLogo";
import { countAssets } from "./Dashboard/figures";
import Dropdown, { DropdownItem } from "./Dropdown";

/** What is known about a network. "Nothing found" is only said if everything could be read. */
function networkStatus({ query: { data, error, isFetching } }: Network): { text: string; className?: string } {
	const warning = "text-amber-400";
	if (isFetching) return { text: "Checking..." };
	if (error) return { text: "Not readable", className: warning };
	if (!data) return { text: "Not checked" };
	const count = countAssets(data);
	if (count > 0)
		return { text: count === 1 ? "1 asset" : `${count} assets`, className: data.problems.length > 0 ? warning : "text-white" };
	return data.problems.length > 0 ? { text: "Incomplete", className: warning } : { text: "Nothing found" };
}

/** Choosing a network reads it. The others are not contacted. */
export default function NetworkSelect() {
	const { account, networks, network, select, switchingTo, checkAll } = useDapp();
	const { name } = getChain(network.chainId);
	const isAllKnown = networks.every(({ query }) => query.data || query.isFetching);

	return (
		<Dropdown
			ariaLabel={`Network: ${name}`}
			buttonClass="flex h-10 items-center gap-2 rounded-lg px-3 font-semibold text-white bg-top-card hover:bg-top-hover"
			label={
				<>
					<ChainLogo chain={name} size={6} />
					<span className="max-md:hidden">{switchingTo ? "Confirm in your wallet..." : name}</span>
					<FontAwesomeIcon icon={faCaretDown} className="h-3 w-3 text-top-text" />
				</>
			}
		>
			{(close) => (
				<>
					{networks.map((n) => {
						const status = networkStatus(n);
						const { name } = getChain(n.chainId);
						return (
							<DropdownItem
								key={n.chainId}
								isActive={n === network}
								onClick={() => {
									close();
									select(n.chainId);
								}}
							>
								<ChainLogo chain={name} size={6} />
								<span className="flex-1 pr-8 font-semibold">{name}</span>
								{account && <span className={`text-sm ${status.className ?? "text-top-text"}`}>{status.text}</span>}
							</DropdownItem>
						);
					})}
					{account && !isAllKnown && (
						<div className="mt-2 border-t border-top-hover pt-2">
							<DropdownItem onClick={checkAll}>
								<span className="w-full text-center text-button-default">Check all networks</span>
							</DropdownItem>
						</div>
					)}
				</>
			)}
		</Dropdown>
	);
}
