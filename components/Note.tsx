import { ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleInfo } from "@fortawesome/free-solid-svg-icons";

/** Information bar, red if it cannot wait. */
export default function Note({ children, isUrgent, className = "" }: { children: ReactNode; isUrgent?: boolean; className?: string }) {
	const style = isUrgent ? "border-red-400 bg-red-50 text-red-900" : "border-note-border bg-note-primary text-note-text";
	return (
		<div role="note" className={`flex gap-3 rounded-lg border-2 px-4 py-3 ${style} ${className}`}>
			<FontAwesomeIcon icon={faCircleInfo} className="mt-1 h-4 w-4 flex-shrink-0" />
			{children}
		</div>
	);
}
