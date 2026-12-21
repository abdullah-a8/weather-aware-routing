import { TruckIcon } from "@hugeicons/core-free-icons";
import { useEffect, useMemo } from "react";
import type { Route } from "@/api/types";
import { iconMarkup } from "@/components/icon";
import { useMap } from "@/components/ui/map";
import { usePlanViewStore } from "../plan-view-store";
import { checkpointLocator } from "../route-geometry";
import {
	type TruckPosition,
	truckPositionAt,
	truckTimeline,
} from "../truck-position";

const TRUCK_SVG = iconMarkup(TruckIcon);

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
