import { useEffect, useState } from "react";
import AppButton from "./AppButton";
import AppButtonSecondary from "./AppButtonSecondary";
import LoadingSpin from "./LoadingSpin";

/** The ways to get a WalletConnect link into a wallet: open Safe with it, scan it, or copy it. */
export default function PairingLink({ uri }: { uri?: string }) {
	const [copied, setCopied] = useState<"yes" | "failed">();

	if (!uri) {
		return (
			<div className="flex items-center justify-center gap-2 py-8 text-sm text-text-secondary">
				<LoadingSpin /> Creating the link...
			</div>
		);
	}

	const openSafe = () => window.open(`https://app.safe.global/wc?uri=${encodeURIComponent(uri)}`, "_blank", "noopener,noreferrer");
	const copy = () =>
		(navigator.clipboard?.writeText(uri) ?? Promise.reject()).then(
			() => setCopied("yes"),
			() => setCopied("failed")
		);

	return (
		<>
			<QrCode text={uri} />
			<div className="text-center text-sm text-text-secondary">
				Scan it with your wallet app, or open Safe and accept the connection there. Keep both pages open.
			</div>
			<AppButton onClick={openSafe}>Open in Safe</AppButton>
			<div className="sm:hidden">
				<AppButtonSecondary onClick={() => (window.location.href = uri)}>Open in a wallet app</AppButtonSecondary>
			</div>
			<AppButtonSecondary onClick={copy}>{copied === "yes" ? "Copied" : "Copy link"}</AppButtonSecondary>
			{copied === "failed" && <div className="select-all break-all text-xs text-text-secondary">{uri}</div>}
		</>
	);
}

function QrCode({ text }: { text: string }) {
	const [code, setCode] = useState<{ size: number; path: string }>();

	useEffect(() => {
		let isCurrent = true;
		// only loaded when needed
		import("qrcode")
			.then(({ create }) => {
				const { size, data } = create(text, { errorCorrectionLevel: "L" }).modules;
				let path = "";
				data.forEach((isDark, i) => isDark && (path += `M${i % size} ${Math.floor(i / size)}h1v1h-1z`));
				if (isCurrent) setCode({ size, path });
			})
			.catch(() => {}); // the buttons work without it
		return () => void (isCurrent = false);
	}, [text]);

	if (!code) return null;
	return (
		<svg
			role="img"
			aria-label="QR code for your wallet app"
			viewBox={`-2 -2 ${code.size + 4} ${code.size + 4}`}
			shapeRendering="crispEdges"
			className="mx-auto w-full max-w-[260px]"
		>
			<path d={code.path} fill="#000000" />
		</svg>
	);
}
