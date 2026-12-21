import { BedDoubleIcon, Coffee02Icon } from "@hugeicons/core-free-icons";
import type { RestStop, Route } from "@/api/types";
import { Icon } from "@/components/icon";
import { MapMarker, MarkerContent } from "@/components/ui/map";
import { formatMileCount } from "@/lib/format";
import {
	togglePinStop,
	usePlanView,
	usePlanViewStore,
} from "../plan-view-store";
import { restStopName } from "../timeline";
import { focusIsReturning } from "./return-focus";

/**
 * The selected Route's Rest Stops, where the clock runs out. Like a
 * Checkpoint, each previews its card on hover or focus and pins it on a
 * click (PlanPopup).
 */
export function RestStopMarkers({ route }: { route: Route }) {
	return route.rest_stops.map((stop, index) => (
		<RestStopMarker
			key={`${route.id}-${stop.start_utc}`}
			stop={stop}
			index={index}
		/>
	));
}

function RestStopMarker({ stop, index }: { stop: RestStop; index: number }) {
	const store = usePlanViewStore();
	const pinned = usePlanView((s) => s.stopPinned === index);
	const hover = (on: boolean) => {
		if (on) store.set({ stopHovered: index });
		else if (store.get().stopHovered === index)
			store.set({ stopHovered: null });
	};
	return (
		<MapMarker longitude={stop.lng} latitude={stop.lat}>
			<MarkerContent>
				<button
					type="button"
					aria-label={`${restStopName(stop.kind)}, Mile ${formatMileCount(stop.mile)}`}
					aria-pressed={pinned}
					onClick={() => togglePinStop(store, index)}
					onMouseEnter={() => hover(true)}
					onMouseLeave={() => hover(false)}
					onFocus={() => {
						if (!focusIsReturning()) hover(true);
					}}
					onBlur={() => hover(false)}
					className="flex size-6 items-center justify-center rounded-md border-2 border-foreground bg-background text-foreground shadow-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60 aria-pressed:bg-foreground aria-pressed:text-background"
				>
					<Icon icon={stop.kind === "break" ? Coffee02Icon : BedDoubleIcon} />
				</button>
			</MarkerContent>
		</MapMarker>
	);
}
