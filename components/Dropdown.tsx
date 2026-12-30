import { ReactNode, useEffect, useRef, useState } from "react";

interface Props {
	/** content of the button */
	label: ReactNode;
	/** for screen readers, if the content alone does not say what it is */
	ariaLabel?: string;
	buttonClass: string;
	children: (close: () => void) => ReactNode;
}

/** A button that opens a panel below it. Closes with a click elsewhere or the Escape key. */
export default function Dropdown({ label, ariaLabel, buttonClass, children }: Props) {
	const [isOpen, setIsOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!isOpen) return;
		const handleClick = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setIsOpen(false);
		const handleKey = (e: KeyboardEvent) => e.key === "Escape" && setIsOpen(false);
		document.addEventListener("mousedown", handleClick);
		document.addEventListener("keydown", handleKey);
		return () => {
			document.removeEventListener("mousedown", handleClick);
			document.removeEventListener("keydown", handleKey);
		};
	}, [isOpen]);

	return (
		// on phones it is placed below the navigation instead of the button, where it would not fit
		<div className="sm:relative" ref={ref}>
			<button className={buttonClass} aria-label={ariaLabel} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
				{label}
			</button>
			{isOpen && (
				<div className="absolute right-4 top-full -mt-3 sm:right-0 sm:mt-2 w-max max-w-[calc(100vw-2rem)] rounded-lg bg-top-card p-2 text-white shadow-xl">
					{children(() => setIsOpen(false))}
				</div>
			)}
		</div>
	);
}

interface ItemProps {
	onClick: () => void;
	isActive?: boolean;
	/** for a white background, e.g. in a dialog */
	isLight?: boolean;
	/** for an item that opens something below itself */
	isExpanded?: boolean;
	disabled?: boolean;
	children: ReactNode;
}

export function DropdownItem({ onClick, isActive, isLight, isExpanded, disabled, children }: ItemProps) {
	const hover = isLight ? "enabled:hover:bg-table-row-primary" : "enabled:hover:bg-top-hover";
	const active = isLight ? "bg-table-row-primary" : "bg-top-hover";
	return (
		<button
			aria-current={isActive || undefined}
			aria-expanded={isExpanded}
			disabled={disabled}
			className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-50 ${hover} ${
				isActive ? active : ""
			}`}
			onClick={onClick}
		>
			{children}
		</button>
	);
}
