import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";
import type { KeyboardEvent, ReactNode } from "react";
import type { Route } from "@/api/types";
import { Dotted } from "@/components/dot";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatDuration, formatMiles } from "@/lib/format";
import { formatZonedWeekdayTime } from "@/lib/time";
import { CheckpointTimeline } from "./checkpoint-timeline";
import { hasPinned, usePlanViewStore } from "./plan-view-store";
import { RecommendedSign } from "./recommended-sign";
import { RiskMilesBar } from "./risk-miles-bar";
import { DetourChip, RouteName } from "./route-card";

export const DETAIL_HEADING_ID = "route-detail-heading";

const HINTS = {
	trip: "Drive time plus breaks and rests",
	risk: "Coverage-weighted, Low 0 to No Travel 4",
} as const;

type RouteDetailProps = {
	route: Route;
	/** The Origin's zone: an arrival on its clock goes without its zone. */
	originZone: string;
	/** Why it won (the Recommendation) or ranks lower (any other Route). */
	reason: string | undefined;
	onBack: () => void;
};

/**
 * Back (or Escape, once no Checkpoint popup is pinned) returns to the list.
 * A pinned popup closes first (its own Escape handler, on the document,
 * runs after this one); the next Escape goes back.
 */
function useBackOnEscape(onBack: () => void) {
	const store = usePlanViewStore();
	return (event: KeyboardEvent) => {
		if (event.key !== "Escape" || hasPinned(store.get())) return;
		onBack();
	};
}

/**
 * The detail's top row, kept with the trip summary over the rest of it:
 * back to the list, the Route's name and badges, and its Trip time.
 */
export function RouteDetailBar({
	route,
	recommended,
	onBack,
}: {
	route: Route;
	/** The recommended Route's detail carries the badge. */
	recommended: { noSafeRoute: boolean } | null;
	onBack: () => void;
}) {
	const backOnEscape = useBackOnEscape(onBack);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: Escape from any of its controls goes back.
		<div
			onKeyDown={backOnEscape}
			className="-ml-2 flex min-w-0 items-center gap-1.5"
		>
			<IconButton label="All routes" side="bottom" onClick={onBack}>
				<Icon icon={ArrowLeft02Icon} />
			</IconButton>
			<h2
				id={DETAIL_HEADING_ID}
				tabIndex={-1}
				className="min-w-0 truncate text-lg leading-7 font-semibold tracking-tight outline-none"
			>
				<RouteName label={route.label} />
			</h2>
			{recommended && <RecommendedSign noSafeRoute={recommended.noSafeRoute} />}
			{route.is_detour && <DetourChip />}
			<TripTime seconds={route.trip_s} />
			<span id="route-hint-trip" className="sr-only">
				{HINTS.trip}
			</span>
		</div>
	);
}

/**
 * One Route in full, in place of the list, under its bar: why it won or
 * ranks lower, its numbers, its Risk Miles by level and its Checkpoint
 * timeline. It is named by the bar's heading.
 */
export function RouteDetail({
	route,
	originZone,
	reason,
	onBack,
}: RouteDetailProps) {
	const backOnEscape = useBackOnEscape(onBack);
	const rests = route.rest_stops.length;
	const average = route.summary.average_risk;

	return (
		<article
			aria-labelledby={DETAIL_HEADING_ID}
			onKeyDown={backOnEscape}
			className="flex flex-col gap-4"
		>
			{reason && (
				<p className="text-sm text-pretty">
					<Dotted text={reason} />
				</p>
			)}

			<dl className="grid grid-cols-3 gap-x-3 gap-y-2.5 rounded-xl bg-muted/40 p-2.5">
				<Fact term="Drive time">{formatDuration(route.drive_s)}</Fact>
				<Fact term="Distance">{formatMiles(route.distance_mi)}</Fact>
				<Fact term="Arrives">
					{formatZonedWeekdayTime(
						route.arrival_utc,
						route.arrival_time_zone,
						originZone,
					)}
				</Fact>
				<Fact term="Rest stops">{rests === 0 ? "None" : rests}</Fact>
				<Fact term={<HintTerm hint="risk">Avg. risk</HintTerm>}>
					{average === null ? "Unknown" : average.toFixed(2)}
				</Fact>
			</dl>
			<span id="route-hint-risk" className="sr-only">
				{HINTS.risk}
			</span>

			<RiskMilesBar
				summary={route.summary}
				distanceMi={route.distance_mi}
				legend
			/>

			<section aria-label={`Checkpoint timeline for ${route.label}`}>
				<CheckpointTimeline route={route} />
			</section>
		</article>
	);
}

function Fact({ term, children }: { term: ReactNode; children: ReactNode }) {
	return (
		<div className="flex min-w-0 flex-col gap-0.5">
			<dt className="text-xs text-muted-foreground">{term}</dt>
			<dd className="text-sm font-semibold tabular-nums">{children}</dd>
		</div>
	);
}

/**
 * The Trip time, the number that matters most, at the end of the header
 * row as on the Route's card; named for screen readers and explained in a
 * tooltip.
 */
function TripTime({ seconds }: { seconds: number }) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						aria-describedby="route-hint-trip"
						className="ml-auto shrink-0 rounded-sm pl-1 text-lg leading-7 font-semibold whitespace-nowrap tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
					/>
				}
			>
				<span className="sr-only">Trip time</span> {formatDuration(seconds)}
			</TooltipTrigger>
			<TooltipContent side="bottom">
				Trip time: drive time plus breaks and rests
			</TooltipContent>
		</Tooltip>
	);
}

/** A term that explains itself in a tooltip, on hover or keyboard focus. */
function HintTerm({
	hint,
	children,
}: {
	hint: keyof typeof HINTS;
	children: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						aria-describedby={`route-hint-${hint}`}
						className="rounded-sm decoration-muted-foreground/40 decoration-dotted underline-offset-3 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent side="bottom">{HINTS[hint]}</TooltipContent>
		</Tooltip>
	);
}
