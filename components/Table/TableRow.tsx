import React from "react";

interface Props {
	children: React.ReactElement[];
	actionCol?: React.ReactElement;
	link?: string;
	colSpan?: number;
	className?: string;
	classNameMobile?: string;
	headers?: string[];
	subHeaders?: string[];
	tab: string;
	rawHeader?: boolean;
	paddingY?: string;
	// full-width content below the row, e.g. a hint
	footer?: React.ReactNode;
}

export default function TableRow({
	colSpan,
	children,
	actionCol,
	link,
	headers = [],
	subHeaders = [],
	tab = "",
	className,
	classNameMobile = "",
	rawHeader = false,
	paddingY,
	footer,
}: Props) {
	return (
		<div
			className={`${className ?? ""} ${
				paddingY ?? "py-4"
			} cursor-default rounded-lg bg-table-row-primary px-5 duration-200 md:hover:bg-table-row-hover`}
		>
			<div className="flex flex-col justify-between gap-y-4 md:flex-row md:items-center">
				{/* @dev: this is desktop view */}
				<div className={`max-md:hidden grid flex-grow grid-cols-${colSpan || children.length} items-center`}>{children}</div>

				{/* @dev: this is mobile view */}
				<TableRowMobile headers={headers} subHeaders={subHeaders} tab={tab} className={classNameMobile} rawHeader={rawHeader}>
					{children}
				</TableRowMobile>

				{/* @dev: this is desktop/mobile action view */}
				{actionCol && <div className="flex-shrink-0 md:w-[9.5rem] md:ml-[0.5rem] max-md:w-full">{actionCol}</div>}
			</div>

			{footer && <div className="mt-2">{footer}</div>}
		</div>
	);
}

interface TableRowMobileProps {
	children: React.ReactElement[];
	headers: string[];
	subHeaders: string[];
	tab: string;
	className: string;
	rawHeader: boolean;
}

function TableRowMobile({ children, rawHeader, headers, subHeaders, tab, className }: TableRowMobileProps) {
	if (headers.length === 0) {
		return <div className={`${className} md:hidden justify-items-center text-center gap-6 grid flex-grow grid-cols-1`}>{children}</div>;
	} else {
		return (
			<div className={`${className} md:hidden gap-6 grid-cols-1 flex-1`}>
				{children.map((c, idx) => (
					<div className="mt-2 flex" key={c.key ?? `TableRowMobile_${tab}_${idx}`}>
						<div className="flex-1 text-left">
							{idx === 0 && !rawHeader ? (
								<div className={`${headers[idx] == tab ? "text-text-primary font-semibold" : "text-text-subheader"}`}>
									{c}
								</div>
							) : subHeaders.length === 0 ? (
								<div
									className={`text-md ${headers[idx] == tab ? "text-text-primary font-semibold" : "text-text-subheader"}`}
								>
									{headers[idx]}
								</div>
							) : (
								<div>
									<div
										className={`text-md ${
											headers[idx] == tab ? "text-md text-text-primary font-semibold" : "text-text-subheader"
										}`}
									>
										{headers[idx]}
									</div>
									<div className="text-sm text-text-subheader">{subHeaders[idx]}</div>
								</div>
							)}
						</div>
						<div className={`text-right ${headers[idx] == tab ? "text-text-primary font-semibold" : "text-text-subheader"}`}>
							{idx === 0 && !rawHeader ? "" : c}
						</div>
					</div>
				))}
			</div>
		);
	}
}
