import { NextSeo } from "next-seo";

export default function NextSeoProvider() {
	return (
		<NextSeo
			title="Frankencoin Fallback"
			description="Withdraw your Frankencoin assets when the main app is not available."
			openGraph={{
				type: "website",
				locale: "en_US",
			}}
			themeColor="#d35384"
			additionalLinkTags={[
				// No icon. Without this, browsers would ask for /favicon.ico.
				{ rel: "icon", href: "data:," },
			]}
		/>
	);
}
