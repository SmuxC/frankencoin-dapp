import Link from "next/link";
import NetworkSelect from "./NetworkSelect";
import Settings from "./Settings";
import WalletConnect from "./WalletConnect";

export default function Navbar() {
	return (
		<header className="relative z-20 mx-auto flex max-w-[1228px] items-center justify-between gap-3 px-4 py-5 md:px-8">
			{/* no space for it on phones */}
			<Link href="/" className="whitespace-nowrap text-lg font-bold text-white max-sm:hidden">
				Frankencoin Fallback
			</Link>
			<div className="ml-auto flex items-center gap-2 md:gap-3">
				<NetworkSelect />
				<Settings />
				<WalletConnect />
			</div>
		</header>
	);
}
