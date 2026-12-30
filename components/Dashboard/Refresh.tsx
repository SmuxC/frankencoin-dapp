import { useEffect, useRef } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faRotateRight } from "@fortawesome/free-solid-svg-icons";
import { useDapp } from "@hooks";

/** Milliseconds for a full turn */
const TURN = 500;

/** The end of a turn. It starts 1.6 times as fast as its average, so with a 1.6 times longer duration the speed does not jump. */
const SLOW_DOWN = { factor: 1.6, easing: "cubic-bezier(0.25, 0.4, 0.5, 1)" };

const rotate = (turns: number) => ({ transform: `rotate(${turns * 360}deg)` });

/** Turns an element at once when `isActive` starts, and lets it run out softly in its normal position when it ends. */
function useSpin<T extends Element>(isActive: boolean) {
	const ref = useRef<T>(null);
	useEffect(() => {
		const element = ref.current;
		if (!isActive || !element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

		element.getAnimations().forEach((a) => a.cancel());
		const spin = element.animate([rotate(0), rotate(1)], { duration: TURN, iterations: Infinity });
		return () => {
			const from = (Number(spin.currentTime ?? 0) % TURN) / TURN;
			const to = from > 0.65 ? 2 : 1; // too close to the end to slow down
			spin.cancel();
			element.animate([rotate(from), rotate(to)], {
				duration: (to - from) * TURN * SLOW_DOWN.factor,
				easing: SLOW_DOWN.easing,
			});
		};
	}, [isActive]);
	return ref;
}

/** Reads the selected network again. */
export default function Refresh() {
	const { isFetching, refetch } = useDapp().network.query;
	const icon = useSpin<HTMLSpanElement>(isFetching);
	return (
		<button
			aria-label="Refresh"
			title="Refresh"
			disabled={isFetching}
			onClick={() => refetch()}
			className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition duration-150 ease-out hover:text-white active:scale-75 ${
				isFetching ? "text-white" : "text-top-text"
			}`}
		>
			<span ref={icon} className="flex">
				<FontAwesomeIcon icon={faRotateRight} className="h-4 w-4" />
			</span>
		</button>
	);
}
