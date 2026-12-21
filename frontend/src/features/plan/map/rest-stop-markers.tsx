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
 * click (PlanPopup). One close to the Origin or Destination is drawn just
 * below its point, so it never sits on the endpoint's pin.
 */
export function RestStopMarkers({ route }: { route: Route }) {
	return route.rest_stops.map((stop, index) => (
		<RestStopMarker
			key={`${route.id}-${stop.start_utc}`}
			stop={stop}
			index={index}
			shift={restStopShift(route, stop)}
		/>
	));
}

/** Closer than this to the Origin or Destination, a Rest Stop would sit on its pin. */
const NEAR_ENDPOINT_MI = 25;
/** How far below its point such a Rest Stop is drawn: its 24 px box clears the pin. */
const SHIFT_PX = 22;
/** The card's gap from a Rest Stop's marker. */
const CARD_GAP_PX = 18;

/** How many pixels below its point a Rest Stop's marker is drawn. */
export function restStopShift(route: Route, stop: RestStop): number {
	const near =
		stop.mile < NEAR_ENDPOINT_MI ||
		route.distance_mi - stop.mile < NEAR_ENDPOINT_MI;
	return near ? SHIFT_PX : 0;
}

/**
 * The card's offset for each side MapLibre may open it on, measured from
 * the marker as drawn rather than from the point: MapLibre's own offsets
 * for an 18 px gap, moved down by the marker's shift.
 */
export function restStopCardOffset(shift: number) {
	const g = CARD_GAP_PX;
	const c = Math.round(Math.SQRT1_2 * g);
	const at = (x: number, y: number): [number, number] => [x, y + shift];
	return {
		center: at(0, 0),
		top: at(0, g),
		"top-left": at(c, c),
		"top-right": at(-c, c),
		bottom: at(0, -g),
		"bottom-left": at(c, -c),
		"bottom-right": at(-c, -c),
		left: at(g, 0),
		right: at(-g, 0),
	};
}

function RestStopMarker({
	stop,
	index,
	shift,
}: {
	stop: RestStop;
	index: number;
	shift: number;
}) {
	const store = usePlanViewStore();
	const pinned = usePlanView((s) => s.stopPinned === index);
	const hover = (on: boolean) => {
		if (on) store.set({ stopHovered: index });
		else if (store.get().stopHovered === index)
			store.set({ stopHovered: null });
	};
	return (
		<MapMarker longitude={stop.lng} latitude={stop.lat} offset={[0, shift]}>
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
