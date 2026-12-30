import Head from "next/head";
import { ReactNode } from "react";
import Navbar from "./Navbar";
import Footer from "./Footer";

const CONTAINER = "mx-auto w-full max-w-[1228px] px-4 md:px-8";

/** A full-width `banner`, then a dark area with the navigation and `hero`. The content below overlaps its lower edge. */
export default function Layout({ banner, hero, children }: { banner?: ReactNode; hero?: ReactNode; children: ReactNode }) {
	return (
		<div className="flex min-h-screen flex-col">
			<Head>
				<title>Frankencoin Fallback</title>
			</Head>

			{banner && (
				<div role="status" className="bg-button-default text-white">
					<div className={CONTAINER}>{banner}</div>
				</div>
			)}
			<div
				className="bg-top-primary bg-[length:324px_auto] bg-no-repeat pb-12 text-white md:bg-[length:540px_auto]"
				style={{
					backgroundImage: "url(/assets/header-mountain.svg)",
					// below the navigation, on the right. Wide screens have more space next to the content.
					backgroundPosition: "right max(1rem, calc(50% - 582px)) top 4.75rem",
				}}
			>
				<Navbar />
				{hero && <div className={`pt-6 md:pt-14 ${CONTAINER}`}>{hero}</div>}
			</div>
			<main className={`relative z-10 -mt-12 mb-20 flex-1 ${CONTAINER}`}>{children}</main>
			<Footer />
		</div>
	);
}
