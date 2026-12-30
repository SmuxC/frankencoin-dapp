import React from "react";

interface Props {
	children: React.ReactElement[] | React.ReactElement;
}

export default function TableBody({ children }: Props) {
	return <div className="mt-2 grid grid-cols-1 gap-2">{children}</div>;
}
