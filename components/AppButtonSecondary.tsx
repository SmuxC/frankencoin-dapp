import Link from "next/link";
import LoadingSpin from "./LoadingSpin";

interface Props {
	to?: string;
	isLoading?: boolean;
	className?: string;
	size?: "small" | "medium" | "large";
	disabled?: boolean;
	active?: boolean;
	width?: string;
	onClick?: (e?: any) => void;
	children?: React.ReactNode;
	error?: string;
	warning?: string;
	note?: string;
}

export default function AppButtonSecondary({
	to,
	isLoading,
	className,
	size = "medium",
	disabled,
	active,
	width,
	onClick = () => {},
	children,
	error,
	warning,
	note,
}: Props) {
	const sizeClass = size === "small" ? "!px-3 !py-1 text-sm" : size === "large" ? "!py-3" : "";

	const btnClass = `btn ${className ?? ""} ${sizeClass} ${
		disabled || isLoading
			? "cursor-not-allowed bg-button-disabled text-button-textdisabled"
			: active
			? "border-button-default bg-button-default text-white"
			: "border-button-default/50 bg-white/50 text-button-default hover:border-button-default hover:bg-button-default hover:text-white"
	} ${width ?? "w-full"}`.trim();

	const button = to ? (
		<Link href={to} className={btnClass} onClick={onClick}>
			{children}
		</Link>
	) : (
		<button className={btnClass} onClick={(e) => !disabled && !isLoading && onClick(e)}>
			{isLoading && <LoadingSpin />}
			{children}
		</button>
	);

	if (!error && !warning && !note) return button;

	return (
		<div>
			{button}
			{error ? (
				<div className="flex my-2 px-3.5 text-text-warning">{error}</div>
			) : warning ? (
				<div className="flex my-2 px-3.5 text-amber-500">{warning}</div>
			) : (
				<div className="flex my-2 px-3.5">{note}</div>
			)}
		</div>
	);
}
