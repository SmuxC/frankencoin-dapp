import Link from "next/link";
import WalletConnect from "./WalletConnect";

export default function Navbar() {
	return (
		<div className="fixed top-0 left-0 right-0 z-10 backdrop-blur border-b-2 border-menu-separator/80 bg-menu-back/80">
			<header className="flex items-center justify-between md:py-4 py-3 px-4 md:px-8 w-full">
				<Link href="/" className="flex items-center gap-3">
					<picture>
						<img className="h-9 transition" src="/coin/zchf.png" alt="Logo" />
					</picture>
					<span className="max-md:hidden font-bold text-menu-text">Frankencoin Fallback</span>
				</Link>
				<WalletConnect />
			</header>
		</div>
	);
}
