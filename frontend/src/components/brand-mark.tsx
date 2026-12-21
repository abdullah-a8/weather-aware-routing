import { Link } from "@tanstack/react-router";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";

const APP_NAME = "Weather-Aware Routing";

/** The app's mark, small, leading back to the planner; its name is in a tooltip. */
export function BrandMark() {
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
