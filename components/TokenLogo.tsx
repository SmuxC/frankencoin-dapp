import { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleQuestion } from "@fortawesome/free-solid-svg-icons";

/** Written out, because Tailwind only creates classes that it finds as a whole in the code. */
export const LOGO_SIZES = { 6: "w-6 h-6", 8: "w-8 h-8" };

interface Props {
	currency: string;
	size?: keyof typeof LOGO_SIZES;
	chain?: string;
}

export default function TokenLogo({ currency, size = 8, chain }: Props) {
	const [imgExist, setImgExist] = useState(!!currency);
	const [src, setSrc] = useState(`/coin/${currency?.toLowerCase()}.svg`);
	const onImageError = (e: any) => {
		const src = e.target.src;
		if (src.includes(".svg")) {
			setSrc(src.replace(".svg", ".png"));
		} else if (src.includes(".png")) {
			setSrc(src.replace(".png", ".jpeg"));
		} else {
			setImgExist(false);
		}
	};

	useEffect(() => {
		setSrc(`/coin/${currency?.toLowerCase()}.svg`);
		setImgExist(!!currency);
	}, [currency]);

	return imgExist ? (
		<picture className=" relative">
			<img src={src} className={`${LOGO_SIZES[size]} rounded-full`} alt="token-logo" onError={onImageError} />
			{chain && (
				<picture className="absolute -bottom-1 -right-1 p-[1px] rounded-full bg-card-input-border">
					<img
						src={`/chain/${chain.toLowerCase()}.svg`}
						className={`w-3 h-3 rounded-full`}
						alt="token-logo"
						onError={onImageError}
					/>
				</picture>
			)}
		</picture>
	) : (
		<FontAwesomeIcon icon={faCircleQuestion} className={`${LOGO_SIZES[size]}`} />
	);
}
