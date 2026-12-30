import { SOCIAL } from "@utils";

const LINKS = [
	{ text: "Main app", url: SOCIAL.App },
	{ text: "Docs", url: SOCIAL.Docs },
	{ text: "Forum", url: SOCIAL.Forum },
	{ text: "Source code", url: SOCIAL.Github_dapp },
];

/** One quiet line. Velebit runs one fallback app per protocol, each on its own subdomain. */
export default function Footer() {
	return (
		<footer className="mx-auto flex w-full max-w-[1228px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-4 text-xs text-text-secondary md:px-8">
			<span>Velebit · Not the official Frankencoin app</span>
			<nav aria-label="Footer" className="flex flex-wrap gap-x-4">
				{LINKS.map(({ text, url }) => (
					<a key={text} href={url} target="_blank" rel="noreferrer" className="hover:text-text-primary">
						{text}
					</a>
				))}
			</nav>
		</footer>
	);
}
