import { useEffect, useRef } from "react";
import { BaseMap, CONTINENTAL_US } from "@/components/base-map";
import {
	MapMarker,
	MarkerContent,
	MarkerLabel,
	useMap,
} from "@/components/ui/map";

export type MapPlace = { label: string; lat: number; lng: number };

type TripMapProps = {
	origin: MapPlace | null;
	destination: MapPlace | null;
};

/** The planner's map: the chosen Origin and Destination, framed to fit. */
export function TripMap({ origin, destination }: TripMapProps) {
	return (
		<BaseMap>
			{origin && <PlaceMarker place={origin} kind="origin" />}
			{destination && <PlaceMarker place={destination} kind="destination" />}
			<FitToPlaces origin={origin} destination={destination} />
		</BaseMap>
	);
}

function PlaceMarker({
	place,
	kind,
}: {
	place: MapPlace;
	kind: "origin" | "destination";
}) {
	return (
		<MapMarker longitude={place.lng} latitude={place.lat}>
			<MarkerContent>
				<span
					className={
						kind === "origin"
							? "block size-3.5 rounded-full border-[3px] border-foreground bg-background shadow-[0_0_0_2px_var(--background)]"
							: "block size-3.5 rounded-[3px] bg-foreground shadow-[0_0_0_2px_var(--background)]"
					}
				/>
				<MarkerLabel
					position="top"
					className="rounded bg-background/90 px-1.5 py-0.5 text-xs font-semibold shadow-sm"
				>
					{shortLabel(place.label)}
				</MarkerLabel>
			</MarkerContent>
		</MapMarker>
	);
}

/** "Denver, CO, United States" → "Denver, CO". */
function shortLabel(label: string): string {
	return label.split(",").slice(0, 2).join(",").trim();
}

const MOBILE = "(max-width: 767px)";
/** Share of the map the open bottom sheet covers on phones (see MapLayout). */
const SHEET_SHARE = 0.62;

function FitToPlaces({ origin, destination }: TripMapProps) {
	const { map, isLoaded } = useMap();
	// Re-frame only when the places change, not when a theme swap reloads the style.
	const framedKey = useRef<string | null>(null);

	useEffect(() => {
		if (!map || !isLoaded) return;
		const places = [origin, destination].filter((p): p is MapPlace => !!p);
		const key = [origin, destination]
			.map((p) => (p ? `${p.lat},${p.lng}` : "-"))
			.join("|");
		if (framedKey.current === key) return;
		const firstFrame = framedKey.current === null;
		framedKey.current = key;
		const animate = !window.matchMedia("(prefers-reduced-motion: reduce)")
			.matches;
		const duration = animate ? 900 : 0;
		// On phones the bottom sheet covers the lower part of the map.
		const padding = window.matchMedia(MOBILE).matches
			? {
					top: 56,
					right: 48,
					left: 48,
					bottom: map.getContainer().clientHeight * SHEET_SHARE + 12,
				}
			: { top: 72, right: 72, bottom: 72, left: 72 };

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
			map.easeTo({
				center: [places[0].lng, places[0].lat],
				zoom: 6,
				padding,
				duration,
			});
		} else {
			// First frame jumps (no flight on load); later resets glide back.
			map.fitBounds(CONTINENTAL_US, {
				padding,
				duration: firstFrame ? 0 : duration,
			});
		}
	}, [map, isLoaded, origin, destination]);

	return null;
}
