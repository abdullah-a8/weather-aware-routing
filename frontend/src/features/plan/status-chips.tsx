import {
	CloudAngledZapIcon,
	CloudOffIcon,
	HelpCircleIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import type { ReactNode } from "react";
import type { Plan } from "@/api/types";
import { Dotted } from "@/components/dot";
import { Icon } from "@/components/icon";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCalendarDate } from "@/lib/format";
import { forecastNote } from "./forecast-note";

const UNKNOWN_HINT = "Grey on the map and counted as Unknown, never as Low";

/**
 * What changes how the whole Plan reads, as small chips under its summary:
 * a recorded storm, a forecast that is partial or missing. None for a live
 * Plan with every forecast; each explains itself in a tooltip.
 */
export function StatusChips({ plan }: { plan: Plan }) {
	const { scenario, forecast_status: status } = plan;
	if (!scenario && status === "complete") return null;
	const note = status === "unavailable" ? forecastNote(plan) : null;

	return (
		<ul aria-label="Plan status" className="flex flex-wrap gap-1.5">
			{scenario && (
				<StatusChip
					id="status-scenario"
					icon={CloudAngledZapIcon}
					label={`Recorded storm · ${formatCalendarDate(scenario.forecast_date)}`}
				>
					{scenario.title}. A replay of the forecast recorded then, not today's
					weather
				</StatusChip>
			)}
			{status !== "complete" && (
				<StatusChip
					id="status-forecast"
					icon={status === "partial" ? HelpCircleIcon : CloudOffIcon}
					label={status === "partial" ? "Partial forecast" : "No forecast"}
				>
					{UNKNOWN_HINT}
					{note && (
						<span className="block">
							<Dotted text={note} />
						</span>
					)}
				</StatusChip>
			)}
		</ul>
	);
}

/**
 * A 24 px neutral chip, icon and text. It takes focus so its tooltip opens
 * from the keyboard too; screen readers get the tooltip as its description.
 */
function StatusChip({
	id,
	icon,
	label,
	children,
}: {
	id: string;
	icon: IconSvgElement;
	label: string;
	children: ReactNode;
}) {
	return (
		<li>
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							type="button"
							aria-describedby={`${id}-hint`}
							className="inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2 text-xs font-medium whitespace-nowrap text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:text-muted-foreground"
						/>
					}
				>
					<Icon icon={icon} />
					<span>
						<Dotted text={label} />
					</span>
				</TooltipTrigger>
				<TooltipContent side="bottom" className="block">
					{children}
				</TooltipContent>
			</Tooltip>
			<span id={`${id}-hint`} className="sr-only">
				{children}
			</span>
		</li>
	);
}
