import SortBySelect from "@components/Input/SortBySelect";
import { faArrowDownWideShort, faArrowUpShortWide } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

interface Props {
	headers: string[];
	subHeaders?: string[];
	actionCol?: boolean;
	colSpan?: number;
	tab?: string;
	reverse?: boolean;
	tabOnChange?: Function;
}

export default function TableHeader({ headers, subHeaders, actionCol, colSpan, tab = "", reverse = false, tabOnChange }: Props) {
	const handleOnClick = function (active: string) {
		if (typeof tabOnChange === "function") tabOnChange(active);
	};

	return (
		<div>
			{/* @dev: this is desktop view */}
			<div className="flex text-sm text-text-header max-md:hidden">
				<div className={`grid flex-grow items-start grid-cols-${colSpan || headers.length}`}>
					{headers.map((header, i) => (
						<div key={header}>
							<button
								className={`text-left ${!!tab ? "" : "cursor-default"} ${tab === header ? "text-text-active" : ""}`}
								onClick={() => handleOnClick(header)}
							>
								{header}
								{tab === header && (
									<FontAwesomeIcon icon={reverse ? faArrowUpShortWide : faArrowDownWideShort} className="ml-2" />
								)}
							</button>
							{subHeaders?.[i] && <div className="text-xs">{subHeaders[i]}</div>}
						</div>
					))}
				</div>
				{actionCol && <div className="w-[10rem] flex-shrink-0" />}
			</div>

			{/* @dev: this is mobile view */}
			{!!tab && <TableHeadMobile headers={headers} tab={tab} reverse={reverse} tabOnChange={handleOnClick} />}
		</div>
	);
}

interface TableHeadMobileProps {
	headers: string[];
	tab: string;
	reverse: boolean;
	tabOnChange: Function;
}

function TableHeadMobile({ headers, tab, reverse, tabOnChange }: TableHeadMobileProps) {
	return (
		<div className="md:hidden flex items-center">
			<div className="flex-1 justify-start font-semibold text-text-secondary">Sort By</div>

			<div className="flex justify-end">
				<SortBySelect headers={headers} tab={tab} reverse={reverse} tabOnChange={tabOnChange} />
			</div>
		</div>
	);
}
