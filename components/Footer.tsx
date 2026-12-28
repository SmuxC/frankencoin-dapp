import Link from "next/link";
import { SOCIAL } from "@utils";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { IconProp } from "@fortawesome/fontawesome-svg-core";
import { faBook, faComments } from "@fortawesome/free-solid-svg-icons";
import { faGithub, faTelegram } from "@fortawesome/free-brands-svg-icons";

export default function Footer() {
	return (
		<ul className="flex gap-8 justify-center py-8 bg-layout-footer text-layout-primary">
			<FooterButton link={SOCIAL.Github_dapp} text="Source code" icon={faGithub} />
			<FooterButton link={SOCIAL.Docs} text="Docs" icon={faBook} />
			<FooterButton link={SOCIAL.Forum} text="Forum" icon={faComments} />
			<FooterButton link={SOCIAL.Telegram} text="Telegram" icon={faTelegram} />
		</ul>
	);
}

const FooterButton = ({ link, text, icon }: { link: string; text: string; icon: IconProp }) => (
	<li>
		<Link href={link} target="_blank" rel="noreferrer" title={text} aria-label={text} className="hover:opacity-70">
			<FontAwesomeIcon icon={icon} className="w-6 h-6" />
		</Link>
	</li>
);
