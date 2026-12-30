import Head from "next/head";
import AppButton from "@components/AppButton";

export default function Custom404() {
	return (
		<main className="flex min-h-screen flex-col items-center justify-center bg-top-primary px-4 py-12 text-center text-white">
			<Head>
				<title>Page not found - Frankencoin Fallback</title>
			</Head>
			<div className="text-8xl font-bold leading-none md:text-9xl">404</div>
			<h1 className="mt-6 text-2xl font-bold">Page not found</h1>
			<div className="mt-2 max-w-sm text-top-text">
				This page does not exist. You can see and withdraw your assets on the main page.
			</div>
			<AppButton to="/" width="w-auto" className="mt-8">
				Go to the main page
			</AppButton>
		</main>
	);
}
