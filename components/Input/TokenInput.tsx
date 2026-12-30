import { formatUnits } from "viem";
import { BigNumberInput } from "./BigNumberInput";
import dynamic from "next/dynamic";
import { useRef } from "react";
import { formatCurrency } from "@utils";
const TokenLogo = dynamic(() => import("../TokenLogo"), { ssr: false });

interface Props {
	/** only for screen readers */
	label?: string;
	symbol: string;
	hideLogo?: boolean;
	placeholder?: string;
	balanceLabel?: string;
	min?: bigint;
	/** set by clicking the limit, so it needs a limitLabel */
	max?: bigint;
	reset?: bigint;
	digit?: bigint | number;
	hideMaxLabel?: boolean;
	limit?: bigint;
	limitDigit?: bigint | number;
	limitLabel?: string;
	limitUnit?: string;
	limitCurrency?: string;
	output?: string;
	value?: string;
	chain?: string;
	onChange?: (value: string) => void;
	onMin?: () => void;
	onMax?: () => void;
	onReset?: () => void;
	autoFocus?: boolean;
	disabled?: boolean;
	showButtons?: boolean;
}

/** What is wrong with the amount belongs into the button of the dialog. */
export default function TokenInput({
	label = "Send",
	placeholder = "Amount",
	symbol,
	hideLogo,
	min,
	max,
	reset,
	digit = 18n,
	limit = 0n,
	limitDigit = 18n,
	limitLabel,
	limitUnit,
	limitCurrency,
	output,
	value = "",
	chain,
	autoFocus,
	disabled,
	showButtons,
	onChange = () => {},
	onMin = () => {},
	onMax = () => {},
	onReset = () => {},
}: Props) {
	const inputRef = useRef<HTMLInputElement>(null);
	const canShowButtons = showButtons ?? !disabled;
	const canSetMax = canShowButtons && max != undefined;

	const handleClick = () => {
		if (inputRef.current && !disabled) {
			inputRef.current.focus();
		}
	};

	return (
		<div className="">
			<div className="rounded-lg bg-card-body-primary px-3 py-1 text-text-secondary" onClick={handleClick}>
				<div className="flex items-center">
					<div className={`flex-1 py-2 ${!!value ? "text-text-primary" : "placeholder:text-card-input-empty"}`}>
						{output ? (
							<div className={`text-xl py-0 bg-transparent`}>{output}</div>
						) : (
							<BigNumberInput
								inputRefChild={inputRef}
								className={`w-full px-0 py-0 text-xl ${disabled ? "bg-card-input-disabled" : ""}`}
								decimals={Number(digit)}
								placeholder={placeholder}
								value={value || ""}
								onChange={onChange}
								autoFocus={autoFocus}
								disabled={disabled}
								ariaLabel={label}
							/>
						)}
					</div>

					{!hideLogo && (
						<div className="mr-2">
							<TokenLogo currency={symbol} size={6} chain={chain} />
						</div>
					)}

					<div className="text-card-input-label text-left">{symbol}</div>
				</div>

				{limitLabel != undefined || max != undefined || min != undefined || reset != undefined ? (
					<div className="flex flex-row gap-2 py-1">
						<div className="flex-1 min-w-0">
							{limitLabel != undefined && (
								<button
									type="button"
									className="group/max flex max-w-full gap-2 text-left enabled:hover:text-text-active"
									title={canSetMax ? "Use the full amount" : undefined}
									disabled={!canSetMax}
									onClick={() => {
										onChange(max!.toString());
										onMax();
									}}
								>
									<span className="flex-shrink-0">{limitLabel}</span>
									<span
										className={`min-w-0 truncate text-text-primary ${
											canSetMax ? "group-hover/max:text-text-active" : ""
										}`}
									>
										{Number(limitDigit) === 0
											? limit.toString()
											: formatCurrency(formatUnits(limit, Number(limitDigit)))}
										{limitUnit}
										{limitCurrency && ` ${limitCurrency}`}
									</span>
								</button>
							)}
						</div>

						{canShowButtons && min != undefined && min != BigInt(value) && min != max && (
							<div
								className="text-card-input-min cursor-pointer hover:text-card-input-focus font-extrabold"
								onClick={() => {
									if (min !== undefined) {
										onChange(min.toString());
										onMin();
									}
								}}
							>
								Min
							</div>
						)}
						{canShowButtons && reset != undefined && reset != BigInt(value) && reset != min && reset != max && (
							<div
								className="text-card-input-reset cursor-pointer hover:text-card-input-focus font-extrabold"
								onClick={() => {
									if (reset !== undefined) {
										onChange(reset.toString());
										onReset();
									}
								}}
							>
								Reset
							</div>
						)}
					</div>
				) : null}
			</div>
		</div>
	);
}
