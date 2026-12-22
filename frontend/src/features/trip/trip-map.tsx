import { useEffect, useRef } from "react";
import { BaseMap, CONTINENTAL_US } from "@/components/base-map";
import { markerBox, useLabelRoom } from "@/components/label-room";
import { mapCovers, useTopBar } from "@/components/map-sheet";
import {
	MapMarker,
	MarkerContent,
	MarkerLabel,
	useMap,
} from "@/components/ui/map";
import { isPhone } from "@/hooks/use-phone";
import { shortPlaceLabel } from "@/lib/place";
import { DestinationGlyph, OriginGlyph } from "./place-glyphs";

export type MapPlace = { label: string; lat: number; lng: number };

type TripMapProps = {
	origin: MapPlace | null;
	destination: MapPlace | null;
};

/** The planner's map: the chosen Origin and Destination, framed to fit. */
export function TripMap({ origin, destination }: TripMapProps) {
	// Each place's marker, glyph and label, for the room the framing leaves.
	const markers = useRef(new Map<string, HTMLElement>());
	return (
		<BaseMap>
			{origin && (
				<PlaceMarker place={origin} kind="origin" markers={markers.current} />
			)}
			{destination && (
				<PlaceMarker
					place={destination}
					kind="destination"
					markers={markers.current}
				/>
			)}
			<FitToPlaces
				origin={origin}
				destination={destination}
				markers={markers.current}
			/>
		</BaseMap>
	);
}

type Markers = Map<string, HTMLElement>;

export function PlaceMarker({
	place,
	kind,
	markers,
}: {
	place: MapPlace;
	kind: "origin" | "destination";
	/** Where the marker registers itself while shown. */
	markers?: Markers;
}) {
	const marker = useRef<HTMLDivElement>(null);
	useLabelRoom([place.lng, place.lat], marker);
	useEffect(() => {
		const element = marker.current;
		if (!markers || !element) return;
		markers.set(kind, element);
		return () => {
			markers.delete(kind);
		};
	}, [markers, kind]);
	return (
		<MapMarker longitude={place.lng} latitude={place.lat}>
			<MarkerContent>
				<div ref={marker} className="relative">
					{kind === "origin" ? (
						<OriginGlyph className="size-4 shadow-[0_0_0_2px_var(--background)]" />
					) : (
						<DestinationGlyph className="size-3.5 shadow-[0_0_0_2px_var(--background)]" />
					)}
					<MarkerLabel
						position="top"
						className="mb-2 rounded-md border bg-background px-1.5 py-0.5 font-sans text-xs font-semibold shadow-sm"
					>
						{shortPlaceLabel(place.label)}
					</MarkerLabel>
				</div>
			</MarkerContent>
		</MapMarker>
	);
}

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

function FitToPlaces({
	origin,
	destination,
	markers,
}: TripMapProps & { markers: Markers }) {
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
