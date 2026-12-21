import { BedDoubleIcon, Coffee02Icon } from "@hugeicons/core-free-icons";
import { useMemo } from "react";
import type { Plan, RestStop, Route } from "@/api/types";
import { Icon } from "@/components/icon";
import { MapMarker, MarkerContent, MarkerTooltip } from "@/components/ui/map";
import { formatDuration, formatMileCount } from "@/lib/format";
import { formatZonedTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { routeName } from "../recommendation";
import { labelAnchors } from "../route-geometry";
import { restStopName } from "../timeline";

/**
 * Each Route's name and Trip time, pinned where it runs apart from the
 * others. The Recommendation's label is a green guide sign, the selected
 * Route's is inverted, the others are translucent chips; any label selects
 * its Route and opens its detail.
 */
export function RouteLabels({
	plan,
	selectedId,
	onSelectRoute,
}: {
	plan: Plan;
	selectedId: string;
	onSelectRoute: (routeId: string) => void;
}) {
	const anchors = useMemo(() => labelAnchors(plan.routes), [plan.routes]);
	return plan.routes.map((route) => {
		const at = anchors.get(route.id);
		if (!at) return null;
		const recommended = route.id === plan.recommendation.route_id;
		const selected = route.id === selectedId;
		return (
			<MapMarker key={route.id} longitude={at[0]} latitude={at[1]}>
				<MarkerContent>
					<button
						type="button"
						onClick={(e) => {
							e.stopPropagation();
							onSelectRoute(route.id);
						}}
						aria-pressed={selected}
						aria-label={`${route.label}${recommended ? ", recommended" : ""}: select this Route`}
						className={cn(
							"relative flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-sans text-xs font-semibold whitespace-nowrap shadow-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
							recommended
								? "border-transparent bg-primary text-primary-foreground after:pointer-events-none after:absolute after:inset-[2px] after:rounded-[4px] after:border after:border-primary-foreground/70"
								: selected
									? "border-foreground/40 bg-foreground text-background"
									: "bg-background/80 text-foreground backdrop-blur-sm hover:bg-background",
						)}
					>
						{routeName(route.label)}
						{/* Spaced by the gap; the spaces keep the text readable copied. */}
						<span aria-hidden="true" className="opacity-60">
							{" · "}
						</span>
						<span className="font-medium tabular-nums">
							{formatDuration(route.trip_s)}
						</span>
					</button>
				</MarkerContent>
			</MapMarker>
		);
	});
}

/** The selected Route's Rest Stops, where the clock runs out. */
export function RestStopMarkers({ route }: { route: Route }) {
	return route.rest_stops.map((stop) => (
		<RestStopMarker key={`${route.id}-${stop.start_utc}`} stop={stop} />
	));
}

function RestStopMarker({ stop }: { stop: RestStop }) {
	const glyph = stop.kind === "break" ? Coffee02Icon : BedDoubleIcon;
	return (
		<MapMarker longitude={stop.lng} latitude={stop.lat}>
			<MarkerContent>
				<span className="flex size-6 items-center justify-center rounded-md border-2 border-foreground bg-background text-foreground shadow-sm">
					<Icon icon={glyph} />
					<span className="sr-only">{restStopName(stop.kind)}</span>
				</span>
			</MarkerContent>
			<MarkerTooltip offset={18}>
				<span className="font-semibold">{restStopName(stop.kind)}</span>
				<span className="block">
					Mile {formatMileCount(stop.mile)}, from{" "}
					{formatZonedTime(stop.start_utc, stop.time_zone)} for{" "}
					{formatDuration(stop.duration_s)}
				</span>
			</MarkerTooltip>
		</MapMarker>
	);
}
