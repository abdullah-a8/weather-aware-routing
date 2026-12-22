import type { Map as MapLibreMap } from "maplibre-gl";
import { type RefObject, useEffect, useId } from "react";
import { useMap } from "@/components/ui/map";

/** Every label room's layer id starts with this. */
export const LABEL_ROOM_PREFIX = "label-room-";

/**
 * Keeps the basemap's own labels out from under an HTML marker (a place's
 * glyph and label), which MapLibre's label placement can't see: an
 * invisible symbol the marker's size holds its box at its point, on top of
 * every basemap layer, so a basemap label it would cover ("Salt Lake City"
 * under "Salt Lake City, UT") is left out instead of drawn beneath it.
 * MapLibre places the top layer's symbols first, and this one always fits.
 */
export function useLabelRoom(
	lngLat: [number, number],
	marker: RefObject<HTMLElement | null>,
) {
	const { map, isLoaded } = useMap();
	const id = `${LABEL_ROOM_PREFIX}${useId()}`;
	const [lng, lat] = lngLat;

	useEffect(() => {
		const element = marker.current;
		if (!map || !isLoaded || !element || !hasBasemapLabels(map)) return;
		const box = markerBox(element);
		if (!box) return;
		// The box relative to the point, as it stands on screen now.
		const frame = map.getContainer().getBoundingClientRect();
		const point = map.project([lng, lat]);
		const width = Math.ceil(box.right - box.left);
		const height = Math.ceil(box.bottom - box.top);

		map.addImage(id, {
			width,
			height,
			data: new Uint8Array(width * height * 4),
		});
		map.addSource(id, {
			type: "geojson",
			data: {
				type: "Feature",
				geometry: { type: "Point", coordinates: [lng, lat] },
				properties: {},
			},
		});
		map.addLayer({
			id,
			type: "symbol",
			source: id,
			layout: {
				"icon-image": id,
				"icon-anchor": "top-left",
				"icon-offset": [
					Math.floor(box.left - frame.left - point.x),
					Math.floor(box.top - frame.top - point.y),
				],
				"icon-allow-overlap": true,
				"icon-ignore-placement": false,
			},
			paint: { "icon-opacity": 0 },
		});
		return () => {
			try {
				// A theme swap may already have replaced the style they were in.
				if (map.getLayer(id)) map.removeLayer(id);
				if (map.getSource(id)) map.removeSource(id);
				if (map.hasImage(id)) map.removeImage(id);
			} catch {
				// The map is already gone, and `hasImage` throws without one.
			}
		};
	}, [map, isLoaded, id, lng, lat, marker]);
}

/**
 * Whether the basemap draws any labels (the fallback draws none): with none
 * there is nothing to keep clear, so no room is held, at no cost to the map.
 */
function hasBasemapLabels(map: MapLibreMap) {
	return map
		.getStyle()
		.layers.some(
			(layer) =>
				layer.type === "symbol" && !layer.id.startsWith(LABEL_ROOM_PREFIX),
		);
}

/** The screen box around an element and all it holds (a label may hang outside it). */
export function markerBox(element: HTMLElement) {
	let box: { left: number; top: number; right: number; bottom: number } | null =
		null;
	for (const part of [element, ...element.querySelectorAll("*")]) {
		const r = part.getBoundingClientRect();
		if (r.width === 0 || r.height === 0) continue;
		box = box
			? {
					left: Math.min(box.left, r.left),
					top: Math.min(box.top, r.top),
					right: Math.max(box.right, r.right),
					bottom: Math.max(box.bottom, r.bottom),
				}
			: { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
	}
	return box;
}
