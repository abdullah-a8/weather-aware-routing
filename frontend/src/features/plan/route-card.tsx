import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import type { Route } from "@/api/types";
import { Icon } from "@/components/icon";
import { formatDuration, formatMiles } from "@/lib/format";
import { formatZonedWeekdayTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CheckpointTimeline } from "./checkpoint-timeline";
import { RecommendedSign } from "./recommended-sign";
import { RiskMilesBar } from "./risk-miles-bar";

type RouteCardProps = {
	route: Route;
	recommended: boolean;
	selected: boolean;
	/** Its Checkpoint timeline is open (the selected Route's, unless collapsed). */
	expanded: boolean;
	/** Why it ranks below the Recommendation (other Routes only). */
	reason?: string;
	onSelect: (routeId: string) => void;
};

/**
 * One Route's Summary. Activating its heading (click or Enter/Space) selects
 * it, which draws it on top of the map and opens its Checkpoint timeline; on
 * the selected Route it opens or closes the timeline.
 */
export function RouteCard({
	route,
	recommended,
	selected,
	expanded,
	reason,
	onSelect,
}: RouteCardProps) {
	const { summary } = route;
	const rests = route.rest_stops.length;
	const headingId = `route-${route.id}-heading`;
	const timelineId = `route-${route.id}-timeline`;

	return (
		<article
			aria-labelledby={headingId}
			data-selected={selected || undefined}
			className={cn(
				"flex flex-col rounded-xl border bg-card text-card-foreground transition-colors",
				selected
					? "border-foreground/35 shadow-[0_1px_0_0_var(--border)]"
					: "hover:border-foreground/20",
			)}
		>
			<button
				type="button"
				id={headingId}
				aria-expanded={expanded}
				aria-controls={timelineId}
				onClick={() => onSelect(route.id)}
				className="flex flex-col gap-3 rounded-xl p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
			>
				<span className="flex items-start justify-between gap-3">
					<span className="flex min-w-0 flex-col gap-1">
						<span className="flex flex-wrap items-center gap-1.5">
							{recommended && <RecommendedSign />}
							{route.is_detour && (
								<span className="inline-flex h-5 items-center rounded-md border border-dashed px-1.5 text-xs text-muted-foreground">
									Detour Route
								</span>
							)}
						</span>
						<span className="text-base leading-tight font-semibold">
							{route.label}
						</span>
					</span>
					<span className="flex shrink-0 items-center gap-1.5 pt-0.5">
						<span className="text-base font-semibold tabular-nums">
							{formatMiles(route.distance_mi)}
						</span>
						<Icon
							icon={ArrowDown01Icon}
							className={cn(
								"text-muted-foreground transition-transform",
								expanded && "rotate-180",
							)}
						/>
					</span>
				</span>
				<span className="grid grid-cols-3 gap-2 text-xs">
					<Stat label="Drive Time" value={formatDuration(route.drive_s)} />
					<Stat label="Trip Time" value={formatDuration(route.trip_s)} />
					<Stat
						label="Arrives"
						value={formatZonedWeekdayTime(
							route.arrival_utc,
							route.arrival_time_zone,
						)}
					/>
				</span>
			</button>
			<div className="flex flex-col gap-2 px-3 pb-3">
				<RiskMilesBar summary={summary} distanceMi={route.distance_mi} />
				<p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
					<span>
						Average Risk{" "}
						<span className="font-medium text-foreground tabular-nums">
							{summary.average_risk === null
								? "Unknown"
								: summary.average_risk.toFixed(2)}
						</span>
					</span>
					<span>
						{rests === 0
							? "No Rest Stops"
							: `${rests} Rest Stop${rests === 1 ? "" : "s"}`}
					</span>
				</p>
				{reason && <p className="text-xs text-muted-foreground">{reason}</p>}
			</div>
			<section
				id={timelineId}
				aria-label={`Checkpoint timeline for ${route.label}`}
				hidden={!expanded}
				className="border-t px-3 pt-1 pb-2"
			>
				{expanded && <CheckpointTimeline route={route} />}
			</section>
		</article>
	);
}

function Stat({ label, value }: { label: string; value: string }) {
	return (
		<span className="flex min-w-0 flex-col">
			<span className="text-muted-foreground">{label}</span>
			<span className="truncate font-medium tabular-nums">{value}</span>
		</span>
	);
}
