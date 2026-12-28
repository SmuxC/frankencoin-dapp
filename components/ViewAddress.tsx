import { FormEvent, useState } from "react";
import { Address, getAddress, isAddress } from "viem";
import AppButton from "./AppButton";
import AddressInput from "./Input/AddressInput";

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
		<form className="w-full max-w-xl" onSubmit={submit}>
			<AddressInput
				label="View any address, read-only"
				placeholder="0x..."
				isTextLeft
				value={input}
				onChange={setInput}
				error={value && !isValid ? "This is not a valid address" : undefined}
			/>
			<AppButton disabled={!isValid}>View</AppButton>
		</form>
	);
}
