import type { Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useRef } from "react";
import { CONTINENTAL_US } from "@/components/base-map";
import { markerBox } from "@/components/label-room";
import {
	hasRoomToFrame,
	mapCovers,
	useMapSheet,
	useTopBar,
} from "@/components/map-sheet";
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
		if (!places)
			return { top: 56, right: 16, left: 16, bottom: covers.bottom + 12 };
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

/** How the map stood when the places were last framed. */
type Framing = {
	/** The map's size and what covers it, as text to compare. */
	room: string;
	/** Where the camera came to rest, or null while it glides there. */
	camera: string | null;
};

/** Longer than MapLibre takes to follow a resize (it waits 50 ms). */
const SETTLE_MS = 150;

/**
 * Frames the places when they change, or the panel turns into the top bar or
 * back, but not when a theme swap reloads the style. Typing a place raises a
 * phone's sheet over nearly all of the map: they are framed once it comes
 * down. Between those, errors can grow the bar, the sheet move and the window
 * change size: the places are framed again only if that covered one and the
 * driver hasn't moved the map since.
 */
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
	const sheet = useMapSheet();
	const framedKey = useRef<string | null>(null);
	const framing = useRef<Framing | null>(null);

	const frame = useCallback(
		(firstFrame: boolean) => {
			if (!map) return;
			// Ends a glide still under way, so the next rest is this one's.
			map.stop();
			framing.current = { room: roomOf(map), camera: null };
			fitTo(map, placesOf(origin, destination), markers, firstFrame);
		},
		[map, origin, destination, markers],
	);

	useEffect(() => {
		if (!map) return;
		const rest = () => {
			if (framing.current?.camera === null)
				framing.current.camera = cameraOf(map);
		};
		map.on("moveend", rest);
		return () => {
			map.off("moveend", rest);
		};
	}, [map]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a sheet coming down makes room.
	useEffect(() => {
		if (!map || !isLoaded || !hasRoomToFrame(map.getContainer())) return;
		const key = [origin, destination]
			.map((p) => (p ? `${p.lat},${p.lng}` : "-"))
			.concat(topBar ? "bar" : "")
			.join("|");
		if (framedKey.current === key) return;
		const firstFrame = framedKey.current === null;
		framedKey.current = key;
		// A resize brought the change, which the map itself hears of later.
		if (!firstFrame) map.resize();
		frame(firstFrame);
	}, [map, isLoaded, origin, destination, topBar, sheet, frame]);

	const keepInView = useCallback(() => {
		const last = framing.current;
		if (!map || !last || last.room === roomOf(map)) return;
		const container = map.getContainer();
		if (!hasRoomToFrame(container)) return;
		const gliding = last.camera === null;
		if (!gliding && last.camera !== cameraOf(map)) return;
		if (gliding || isCovered(container, markers)) frame(false);
	}, [map, markers, frame]);

	useEffect(() => {
		if (sheet) keepInView();
	}, [sheet, keepInView]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the bar is another panel to watch.
	useEffect(() => {
		if (!map || !isLoaded || typeof ResizeObserver === "undefined") return;
		const container = map.getContainer();
		const panel = container
			.closest("main")
			?.querySelector("[data-floating-panel]");
		let settled: ReturnType<typeof setTimeout>;
		const observer = new ResizeObserver(() => {
			clearTimeout(settled);
			settled = setTimeout(keepInView, SETTLE_MS);
		});
		observer.observe(container);
		if (panel) observer.observe(panel);
		return () => {
			clearTimeout(settled);
			observer.disconnect();
		};
	}, [map, isLoaded, topBar, keepInView]);

	return null;
}

function placesOf(...places: (MapPlace | null)[]): MapPlace[] {
	return places.filter((p): p is MapPlace => !!p);
}

function roomOf(map: MapLibreMap): string {
	const container = map.getContainer();
	const { clientWidth, clientHeight } = container;
	const { top, left, bottom } = mapCovers(container);
	return [clientWidth, clientHeight, top, left, bottom].join();
}

function cameraOf(map: MapLibreMap): string {
	const { lng, lat } = map.getCenter();
	return [lng.toFixed(5), lat.toFixed(5), map.getZoom().toFixed(3)].join();
}

/** Whether a place's glyph or label reaches under the panel or off the map. */
function isCovered(container: HTMLElement, markers: Markers): boolean {
	const frame = container.getBoundingClientRect();
	const covers = mapCovers(container);
	return [...markers.values()].some((marker) => {
		const box = markerBox(marker);
		return (
			!!box &&
			(box.top < frame.top + covers.top ||
				box.left < frame.left + covers.left ||
				box.right > frame.right ||
				box.bottom > frame.bottom - covers.bottom)
		);
	});
}

function fitTo(
	map: MapLibreMap,
	places: MapPlace[],
	markers: Markers,
	firstFrame: boolean,
) {
	const animate = !window.matchMedia("(prefers-reduced-motion: reduce)")
		.matches;
	const duration = animate ? 900 : 0;
	const padding = framePadding(map.getContainer(), places.length > 0, markers);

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
}
