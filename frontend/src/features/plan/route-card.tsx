import type { Route } from "@/api/types";
import { Dot, Dotted } from "@/components/dot";
import { formatDuration, formatMiles } from "@/lib/format";
import { formatZonedWeekdayTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { RecommendedSign } from "./recommended-sign";
import { RiskMilesBar } from "./risk-miles-bar";

type RouteCardProps = {
	route: Route;
	/** The recommended Route's card carries the badge and why it won. */
	recommendation?: { headline: string; noSafeRoute: boolean };
	/** The one fact another Route loses on, e.g. "75 mi No Travel". */
	lossChip?: string;
	selected: boolean;
	onOpen: (routeId: string) => void;
};

/**
 * One Route in the list, compact: its name and Trip time, when it arrives and
 * how far, its Risk Miles as a bar, and why it won or what it loses on. The
 * whole card is one button (its name, stretched over the card) that selects
 * the Route and opens its detail; the bar stays above it for its tooltips.
 */
export function RouteCard({
	route,
	recommendation,
	lossChip,
	selected,
	onOpen,
}: RouteCardProps) {
	const nameId = `route-${route.id}-name`;
	return (
		<article
			id={`route-${route.id}`}
			aria-labelledby={nameId}
			data-selected={selected || undefined}
			className={cn(
				"relative flex flex-col gap-2.5 rounded-xl p-3 transition-colors",
				selected
					? "bg-background ring-[1.5px] ring-foreground/55"
					: "bg-muted/50 hover:bg-muted dark:bg-muted/40 dark:hover:bg-muted/70",
			)}
		>
			<div className="flex items-start gap-3">
				<div className="flex min-w-0 flex-1 flex-col gap-0.5">
					<div className="flex min-w-0 items-center gap-2">
						<h3 id={nameId} className="min-w-0 truncate font-semibold">
							<button
								type="button"
								id={`route-${route.id}-button`}
								aria-current={selected || undefined}
								onClick={() => onOpen(route.id)}
								className="text-left outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
							>
								<RouteName label={route.label} />
							</button>
						</h3>
						{recommendation && (
							<RecommendedSign noSafeRoute={recommendation.noSafeRoute} />
						)}
					</div>
					<p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground tabular-nums">
						<span>
							Arrives{" "}
							{formatZonedWeekdayTime(
								route.arrival_utc,
								route.arrival_time_zone,
							)}
							<Dot />
							{formatMiles(route.distance_mi)}
						</span>
						{route.is_detour && <DetourChip />}
					</p>
				</div>
				<span className="shrink-0 text-lg leading-6 font-semibold tabular-nums">
					{formatDuration(route.trip_s)}
				</span>
			</div>
			<RiskMilesBar summary={route.summary} distanceMi={route.distance_mi} />
			{recommendation && (
				<section aria-label="Recommendation" className="text-sm text-pretty">
					<Dotted text={recommendation.headline} />
				</section>
			)}
			{lossChip && (
				<span className="inline-flex h-6 items-center self-start rounded-full bg-background px-2 text-xs font-medium whitespace-nowrap shadow-xs ring-1 ring-border dark:bg-muted">
					{lossChip}
				</span>
			)}
		</article>
	);
}

/** "I-70 W", with the "via" that names it in full kept for screen readers. */
export function RouteName({ label }: { label: string }) {
	if (!label.startsWith("via ")) return label;
	return (
		<>
			<span className="sr-only">via</span> {label.slice(4)}
		</>
	);
}

export function DetourChip() {
	return (
		<span className="inline-flex h-5 items-center rounded-full border border-dashed border-muted-foreground/50 px-1.5 text-xs text-muted-foreground">
			Detour
		</span>
	);
}
