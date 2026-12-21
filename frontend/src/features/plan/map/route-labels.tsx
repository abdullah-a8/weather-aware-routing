import { useMemo, useRef } from "react";
import type { Plan, Route } from "@/api/types";
import { useLabelRoom } from "@/components/label-room";
import { MapMarker, MarkerContent } from "@/components/ui/map";
import { usePhone } from "@/hooks/use-phone";
import { formatDuration, formatDurationShort } from "@/lib/format";
import { cn } from "@/lib/utils";
import { hasPinned, usePlanView } from "../plan-view-store";
import { routeName } from "../recommendation";
import { labelAnchors } from "../route-geometry";

/**
 * Each Route's name and Trip time, pinned where it runs apart from the
 * others. The Recommendation's label is a green guide sign (but with No
 * Safe Route nothing is green), the selected Route's is inverted, the
 * others are translucent chips; any label selects its Route and opens its
 * detail.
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
		return (
			<RouteLabel
				key={route.id}
				route={route}
				at={at}
				recommended={
					route.id === plan.recommendation.route_id
						? plan.no_safe_route
							? "least No Travel"
							: "recommended"
						: null
				}
				selected={route.id === selectedId}
				onSelectRoute={onSelectRoute}
			/>
		);
	});
}

/** One Route's label, holding its box so the basemap's labels stay clear of it. */
function RouteLabel({
	route,
	at,
	recommended,
	selected,
	onSelectRoute,
}: {
	route: Route;
	at: [number, number];
	/** How the Recommendation's label names it; null on the other Routes. */
	recommended: "recommended" | "least No Travel" | null;
	selected: boolean;
	onSelectRoute: (routeId: string) => void;
}) {
	const label = useRef<HTMLButtonElement>(null);
	const variant =
		recommended === "recommended" ? "sign" : selected ? "selected" : "plain";
	// A card pinned on the selected Route sits by its line: its label steps
	// aside rather than cover it.
	const faded = usePlanView(hasPinned) && selected;
	// A phone's map is narrow: smaller labels, the time written short.
	const phone = usePhone();
	useLabelRoom(at, label);
	return (
		<MapMarker longitude={at[0]} latitude={at[1]}>
			<MarkerContent>
				<button
					ref={label}
					type="button"
					onClick={(e) => {
						e.stopPropagation();
						onSelectRoute(route.id);
					}}
					aria-pressed={selected}
					aria-label={`${route.label}${recommended ? `, ${recommended}` : ""}: select this Route`}
					data-variant={variant}
					inert={faded}
					className={cn(
						"relative flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-sans text-xs font-semibold whitespace-nowrap shadow-sm transition-opacity duration-200 ease-out outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
						phone && "text-[11px]",
						faded && "pointer-events-none opacity-0",
						{
							sign: "border-transparent bg-primary text-primary-foreground after:pointer-events-none after:absolute after:inset-[2px] after:rounded-[4px] after:border after:border-primary-foreground/70",
							selected: "border-foreground/40 bg-foreground text-background",
							plain:
								"bg-background/80 text-foreground backdrop-blur-sm hover:bg-background",
						}[variant],
					)}
				>
					{routeName(route.label)}
					{/* Spaced by the gap; the spaces keep the text readable copied. */}
					<span aria-hidden="true" className="opacity-60">
						{" · "}
					</span>
					<span className="font-medium tabular-nums">
						{(phone ? formatDurationShort : formatDuration)(route.trip_s)}
					</span>
				</button>
			</MarkerContent>
		</MapMarker>
	);
}
