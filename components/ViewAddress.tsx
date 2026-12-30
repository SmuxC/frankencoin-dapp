import { FormEvent, useState } from "react";
import { Address, getAddress, isAddress } from "viem";
import AppButton from "./AppButton";

/** Asks for an address to look at without connecting its wallet. */
export default function ViewAddress({ onView }: { onView: (address: Address) => void }) {
	const [input, setInput] = useState("");
	const value = input.trim();
	const isValid = isAddress(value);

	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (!isValid) return;
		onView(getAddress(value));
		setInput("");
	};

	return (
		<form className="flex flex-col gap-4" onSubmit={submit}>
			<input
				className="w-full rounded-lg bg-card-body-primary p-3 text-text-primary outline-none md:text-sm"
				placeholder="0x..."
				aria-label="Address"
				value={input}
				onChange={(e) => setInput(e.target.value)}
			/>
			<AppButton disabled={!isValid}>{value && !isValid ? "This is not a valid address" : "View"}</AppButton>
		</form>
	);
}
