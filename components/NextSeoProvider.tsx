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
				{
					rel: "icon",
					href: "/favicon.ico",
					type: "image/png",
				},
			]}
		/>
	);
}
