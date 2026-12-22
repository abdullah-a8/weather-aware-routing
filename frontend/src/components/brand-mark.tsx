import { Link } from "@tanstack/react-router";
import { useTopBar } from "@/components/map-sheet";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";

const APP_NAME = "Weather-Aware Routing";

/**
 * The app's mark, small, leading back to the planner. Its name stands beside
 * it with `wordmark`, where a card's top row has the room; else, as in the
 * top bar, it is in a tooltip.
 */
export function BrandMark({ wordmark = false }: { wordmark?: boolean }) {
	const topBar = useTopBar();
	if (wordmark && !topBar)
		return (
			<Link
				to="/"
				className="-m-1 flex h-8 min-w-0 items-center gap-2 rounded-lg p-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
			>
				<GuideSign />
				<span className="truncate text-sm font-semibold tracking-tight">
					{APP_NAME}
				</span>
			</Link>
		);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Link
						to="/"
						aria-label={APP_NAME}
						className="-m-1 flex size-8 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
					/>
				}
			>
				<GuideSign />
			</TooltipTrigger>
			<TooltipContent side="right">{APP_NAME}</TooltipContent>
		</Tooltip>
	);
}

/** A guide-sign plate: green, white inset border, an "ahead" arrow. */
function GuideSign() {
	return (
		<svg
			viewBox="0 0 24 24"
			className="size-6 shrink-0"
			aria-hidden="true"
			focusable="false"
		>
			<rect width="24" height="24" rx="5" className="fill-primary" />
			<rect
				x="2"
				y="2"
				width="20"
				height="20"
				rx="3.5"
				fill="none"
				strokeWidth="1.25"
				className="stroke-primary-foreground"
			/>
			<path
				d="M12 6.5 16.5 11h-3v6.5h-3V11h-3z"
				className="fill-primary-foreground"
			/>
		</svg>
	);
}
