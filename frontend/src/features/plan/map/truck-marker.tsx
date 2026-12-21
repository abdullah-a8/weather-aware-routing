import { useEffect, useMemo } from "react";
import type { Route } from "@/api/types";
import { useMap } from "@/components/ui/map";
import { usePlanViewStore } from "../plan-view-store";
import { checkpointLocator } from "../route-geometry";
import {
	type TruckPosition,
	truckPositionAt,
	truckTimeline,
} from "../truck-position";

const TRUCK_SVG =
	'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>';

/**
 * The Truck Position on the selected Route at the chosen Forecast Hour. It
 * follows the slider through the store, moving a MapLibre marker directly:
 * scrubbing and playback never re-render React.
 */
export function TruckMarker({
	route,
	departureUtc,
}: {
	route: Route;
	departureUtc: string;
}) {
	const { map, mapLib } = useMap();
	const store = usePlanViewStore();
	const timeline = useMemo(
		() => truckTimeline(route, departureUtc),
		[route, departureUtc],
	);
	const locate = useMemo(() => checkpointLocator(route), [route]);

	useEffect(() => {
		if (!map || !mapLib) return;
		const element = document.createElement("div");
		element.className = "truck-marker";
		element.setAttribute("role", "img");
		element.innerHTML = `<span class="truck-marker__badge">${TRUCK_SVG}</span><span class="truck-marker__label"></span>`;
		const label = element.querySelector<HTMLSpanElement>(
			".truck-marker__label",
		);
		const marker = new mapLib.Marker({ element, anchor: "center" });

		let state: TruckPosition["state"] | null = null;
		const place = () => {
			const position = truckPositionAt(timeline, store.get().hour);
			// Parked exactly where the API put the Rest Stop; else on the line.
			marker.setLngLat(
				position.state === "resting"
					? [position.stop.lng, position.stop.lat]
					: locate.pointAt(position.mile),
			);
			if (position.state !== state) {
				state = position.state;
				element.dataset.state = state;
				const text = labelFor(position);
				if (label) label.textContent = text;
				element.setAttribute(
					"aria-label",
					`Truck Position: ${text || "driving"}`,
				);
			}
		};
		place();
		marker.addTo(map);
		let lastHour = store.get().hour;
		const unsubscribe = store.subscribe(() => {
			const { hour } = store.get();
			if (hour === lastHour) return;
			lastHour = hour;
			place();
		});
		return () => {
			unsubscribe();
			marker.remove();
		};
	}, [map, mapLib, store, timeline, locate]);

	return null;
}

function labelFor(position: TruckPosition): string {
	if (position.state === "arrived") return "Arrived";
	if (position.state === "resting")
		return position.stop.kind === "break" ? "On break" : "Resting";
	return "";
}
