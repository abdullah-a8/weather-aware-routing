import { Fragment } from "react";
import { cn } from "@/lib/utils";

/** How a line with several facts writes them in plain text. */
const SEPARATOR = " · ";

/**
 * The separator between two peer facts on one line, e.g. "Mile 474 · 30 min".
 * Overpass's own middle dot has almost no side bearing and reads glued to
 * its neighbours, so the eye gets a small round dot with room either side;
 * screen readers, and copied text, get a plain " · ".
 */
export function Dot({ className }: { className?: string }) {
	// Real spaces either side, so the text around it reads and copies as
	// "a · b"; only the glyph itself is swapped for the drawn dot.
	return (
		<>
			{" "}
			<span className="sr-only">·</span>
			<span
				aria-hidden="true"
				className={cn(
					"mx-[0.2em] inline-block size-[3px] rounded-full bg-current align-middle opacity-45",
					className,
				)}
			/>{" "}
		</>
	);
}

/**
 * A line written with middle dots ("Wind 40 mph · load rule · 53°F"),
 * shown with a `<Dot />` between its facts.
 */
export function Dotted({ text }: { text: string }) {
	return text.split(SEPARATOR).map((part, i) => (
		// The parts of one fixed line, in order.
		// biome-ignore lint/suspicious/noArrayIndexKey: parts may repeat.
		<Fragment key={i}>
			{i > 0 && <Dot />}
			{part}
		</Fragment>
	));
}
