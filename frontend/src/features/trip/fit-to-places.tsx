import { useEffect, useRef } from "react";
import { CONTINENTAL_US } from "@/components/base-map";
import { markerBox } from "@/components/label-room";
import { mapCovers, useTopBar } from "@/components/map-sheet";
import { useMap } from "@/components/ui/map";
import { isPhone } from "@/hooks/use-phone";

export type MapPlace = { label: string; lat: number; lng: number };

/** Each place's marker, glyph and label, by "origin" or "destination". */
export type Markers = Map<string, HTMLElement>;

/**
 * On phones the sheet covers the lower part of the map, as far as it
 * reaches at its snap point; from tablets up the panel floats over its
 * left, or stands as a bar along its top. Places need room for their labels
 * and the map controls; the lower
 * 48 alone can come closer to the edges. A phone's narrow map leaves each
 * side half the widest marker (labels centre on their point) and a little
 * more, at least 48 px.
 */
function framePadding(
	container: HTMLElement,
	places: boolean,
	markers: Markers,
) {
	const covers = mapCovers(container);
	if (isPhone()) {
		const widest = Math.max(
			0,
			...[...markers.values()].map((m) => {
				const box = markerBox(m);
				return box ? box.right - box.left : 0;
			}),
		);
		const side = Math.max(48, Math.ceil(widest / 2) + 8);
		return { top: 56, right: side, left: side, bottom: covers.bottom + 12 };
	}
	return places
		? { top: covers.top + 80, right: 104, bottom: 80, left: covers.left + 80 }
		: { top: covers.top + 24, right: 56, bottom: 24, left: covers.left + 24 };
}

export function FitToPlaces({
	origin,
	destination,
	markers,
}: {
	origin: MapPlace | null;
	destination: MapPlace | null;
	markers: Markers;
}) {
	const { map, isLoaded } = useMap();
	const topBar = useTopBar();
	// Re-frame when the places change, or the panel turns into the top bar or
	// back, but not when a theme swap reloads the style.
	const framedKey = useRef<string | null>(null);

	useEffect(() => {
		if (!map || !isLoaded) return;
		const places = [origin, destination].filter((p): p is MapPlace => !!p);
		const key = [origin, destination]
			.map((p) => (p ? `${p.lat},${p.lng}` : "-"))
			.concat(topBar ? "bar" : "")
			.join("|");
		if (framedKey.current === key) return;
		const firstFrame = framedKey.current === null;
		framedKey.current = key;
		// A resize brought the change, which the map itself hears of later.
		if (!firstFrame) map.resize();
		const animate = !window.matchMedia("(prefers-reduced-motion: reduce)")
			.matches;
		const duration = animate ? 900 : 0;
		const padding = framePadding(
			map.getContainer(),
			places.length > 0,
			markers,
		);

		if (places.length === 2) {
			const lngs = places.map((p) => p.lng);
			const lats = places.map((p) => p.lat);
			map.fitBounds(
				[
					[Math.min(...lngs), Math.min(...lats)],
					[Math.max(...lngs), Math.max(...lats)],
				],
				{ padding, maxZoom: 9, duration },
			);
		} else if (places.length === 1) {
			// Not easeTo: the padding it takes stays on the camera, and the next
			// framing would add its own to it.
			const at: [number, number] = [places[0].lng, places[0].lat];
			map.fitBounds([at, at], { padding, maxZoom: 6, duration, linear: true });
		} else {
			// First frame jumps (no flight on load); later resets glide back.
			map.fitBounds(CONTINENTAL_US, {
				padding,
				duration: firstFrame ? 0 : duration,
			});
		}
	}, [map, isLoaded, origin, destination, markers, topBar]);

	return null;
}
