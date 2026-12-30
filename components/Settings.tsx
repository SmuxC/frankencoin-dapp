import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faGear, faServer } from "@fortawesome/free-solid-svg-icons";
import { useDapp } from "@hooks";
import AppDialog from "./AppDialog";
import Dropdown, { DropdownItem } from "./Dropdown";
import RpcSettings from "./RpcSettings";
import ViewAddress from "./ViewAddress";

const OPTIONS = [
	{ key: "rpc", icon: faServer, title: "Custom RPC", text: "Read a network through your own node" },
	{ key: "view", icon: faEye, title: "View account", text: "Look at any address, read-only" },
] as const;

export default function Settings() {
	const { network } = useDapp();
	const [open, setOpen] = useState<(typeof OPTIONS)[number]["key"]>();
	const close = () => setOpen(undefined);

	return (
		<>
			<Dropdown
				ariaLabel="Settings"
				buttonClass="flex h-10 w-10 items-center justify-center rounded-lg text-white bg-top-card hover:bg-top-hover"
				label={<FontAwesomeIcon icon={faGear} className="h-5 w-5" />}
			>
				{(closeMenu) =>
					OPTIONS.map(({ key, icon, title, text }) => (
						<DropdownItem
							key={key}
							onClick={() => {
								closeMenu();
								setOpen(key);
							}}
						>
							<FontAwesomeIcon icon={icon} className="h-5 w-5 text-top-text" />
							<span>
								<span className="block font-semibold">{title}</span>
								<span className="block text-sm text-top-text">{text}</span>
							</span>
						</DropdownItem>
					))
				}
			</Dropdown>
			{open === "rpc" && <RpcSettings initial={network.chainId} onClose={close} />}
			{open === "view" && <ViewAddressDialog onClose={close} />}
		</>
	);
}

export function ViewAddressDialog({ onClose }: { onClose: () => void }) {
	const { view } = useDapp();
	return (
		<AppDialog title="View any address, read-only" isOpen onClose={onClose}>
			<ViewAddress
				onView={(address) => {
					view(address);
					onClose();
				}}
			/>
		</AppDialog>
	);
}
