import { useEffect, useRef } from "react";
import { BaseMap } from "@/components/base-map";
import { useLabelRoom } from "@/components/label-room";
import { MapMarker, MarkerContent, MarkerLabel } from "@/components/ui/map";
import { shortPlaceLabel } from "@/lib/place";
import { FitToPlaces, type MapPlace, type Markers } from "./fit-to-places";
import { DestinationGlyph, OriginGlyph } from "./place-glyphs";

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
						className="mb-2 max-w-40 truncate rounded-md border bg-background px-1.5 py-0.5 font-sans text-xs font-semibold shadow-sm"
					>
						{shortPlaceLabel(place.label)}
					</MarkerLabel>
				</div>
			</MarkerContent>
		</MapMarker>
	);
}
