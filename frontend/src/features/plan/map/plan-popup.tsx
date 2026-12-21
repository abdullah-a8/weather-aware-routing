import {
	BedDoubleIcon,
	Cancel01Icon,
	Coffee02Icon,
} from "@hugeicons/core-free-icons";
import type { Map as MapLibreMap } from "maplibre-gl";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import type { RestStop, Route } from "@/api/types";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { mapCovers } from "@/components/map-sheet";
import { MapPopup, useMap } from "@/components/ui/map";
import { isPhone } from "@/hooks/use-phone";
import { formatDuration, formatMileCount } from "@/lib/format";
import { formatZonedTime } from "@/lib/time";
import { CheckpointFacts, CheckpointTitle } from "../checkpoint-facts";
import {
	closeCard,
	hasPinned,
	type PlanViewState,
	usePlanView,
	usePlanViewStore,
} from "../plan-view-store";
import { restStopName } from "../timeline";
import { restStopCardOffset, restStopShift } from "./rest-stop-markers";
import { returnFocus } from "./return-focus";

/** The card's width (w-64), for keeping it clear of the floating panel. */
const CARD_WIDTH = 256;

/**
 * What the card shows, as a primitive so the popup re-renders only when it
 * changes: a pinned Checkpoint or Rest Stop, else the one under the pointer
 * on the map.
 */
function shown(s: PlanViewState): string | null {
	if (s.pinned !== null) return `checkpoint:${s.pinned}`;
	if (s.stopPinned !== null) return `stop:${s.stopPinned}`;
	if (s.stopHovered !== null) return `stop:${s.stopHovered}`;
	if (s.hoverFrom === "map" && s.hovered !== null)
		return `checkpoint:${s.hovered}`;
	return null;
}

/**
 * The one card over the map, for a Checkpoint or a Rest Stop: previewed on
 * hover, pinned by a click (here, or a Checkpoint in the timeline). Escape
 * or Close unpins it; so do clicking it again and clicking empty map
 * (RouteLayers).
 */
export function PlanPopup({ route }: { route: Route }) {
	const store = usePlanViewStore();
	const { map } = useMap();
	const pinned = usePlanView(hasPinned);
	const target = usePlanView(shown);
	useReturnFocusOnClose(pinned, target);
	useEffect(() => {
		if (!pinned) return;
		const unpinOnEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape") closeCard(store);
		};
		document.addEventListener("keydown", unpinOnEscape);
		return () => document.removeEventListener("keydown", unpinOnEscape);
	}, [pinned, store]);

	if (target === null) return null;
	const [kind, at] = target.split(":");
	const index = Number(at);
	const point =
		kind === "stop" ? route.rest_stops[index] : route.checkpoints[index];
	if (!point) return null;
	const close = pinned ? () => closeCard(store) : undefined;

	return (
		<MapPopup
			// A new card on pinning: it is placed afresh where the map takes it.
			key={`${route.id}-${target}-${pinned}`}
			longitude={point.lng}
			latitude={point.lat}
			offset={
				kind === "stop"
					? restStopCardOffset(restStopShift(route, route.rest_stops[index]))
					: 14
			}
			anchor={pinned ? undefined : besidePanel(map, point)}
			closeOnClick={false}
			// The map sets its own font; the card takes the app's.
			className="w-64 max-w-none rounded-2xl border-0 bg-background p-3 font-sans text-sm shadow-(--shadow-float)"
		>
			{kind === "stop" ? (
				<RestStopCard stop={route.rest_stops[index]} onClose={close} />
			) : (
				<Card
					title={<CheckpointTitle checkpoint={route.checkpoints[index]} />}
					onClose={close}
				>
					<CheckpointFacts checkpoint={route.checkpoints[index]} />
				</Card>
			)}
		</MapPopup>
	);
}

/**
 * Remembers what had focus when a card was pinned (MapLibre then moves focus
 * into the card), and hands focus back to it when the card closes, unless the
 * driver has moved focus on by then.
 */
function useReturnFocusOnClose(pinned: boolean, target: string | null) {
	const opener = useRef<HTMLElement | null>(null);
	// Before MapLibre's own effect focuses the card.
	useLayoutEffect(() => {
		if (!pinned || target === null) return;
		const active = document.activeElement;
		if (
			active instanceof HTMLElement &&
			active !== document.body &&
			!active.closest(".maplibregl-popup")
		)
			opener.current = active;
	}, [pinned, target]);
	useEffect(() => {
		if (pinned || !opener.current) return;
		const back = opener.current;
		opener.current = null;
		const active = document.activeElement;
		if (!active || active === document.body) returnFocus(back);
	}, [pinned]);
}

/**
 * Centred over a point close to the floating panel, a preview would reach
 * under it: there it opens to the point's right instead. Elsewhere, and once
 * pinned (the map brings the point clear), MapLibre places it, flipping it
 * at the map's edges.
 */
function besidePanel(
	map: MapLibreMap | null,
	{ lng, lat }: { lng: number; lat: number },
): "left" | undefined {
	if (!map || isPhone()) return undefined;
	const { left } = mapCovers(map.getContainer());
	const { x } = map.project([lng, lat]);
	return left > 0 && x - left < CARD_WIDTH / 2 + 8 ? "left" : undefined;
}

function RestStopCard({
	stop,
	onClose,
}: {
	stop: RestStop;
	onClose?: () => void;
}) {
	return (
		<Card
			title={
				<>
					<Icon
						icon={stop.kind === "break" ? Coffee02Icon : BedDoubleIcon}
						className="text-muted-foreground"
					/>
					<h3 className="font-semibold">{restStopName(stop.kind)}</h3>
				</>
			}
			onClose={onClose}
		>
			<p className="text-balance text-muted-foreground tabular-nums">
				Mile {formatMileCount(stop.mile)} · from{" "}
				<span className="whitespace-nowrap">
					{formatZonedTime(stop.start_utc, stop.time_zone)}
				</span>{" "}
				for{" "}
				<span className="whitespace-nowrap">
					{formatDuration(stop.duration_s)}
				</span>
			</p>
		</Card>
	);
}

/** The card's body under its title row, which ends in Close once pinned. */
function Card({
	title,
	onClose,
	children,
}: {
	title: ReactNode;
	onClose?: () => void;
	children: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-2">
			<div className="flex min-h-5 items-center gap-2">
				{title}
				{onClose && (
					<IconButton
						label="Close"
						size="icon-sm"
						onClick={onClose}
						className="-my-1 -mr-1.5 ml-auto text-muted-foreground"
					>
						<Icon icon={Cancel01Icon} />
					</IconButton>
				)}
			</div>
			{children}
		</div>
	);
}
