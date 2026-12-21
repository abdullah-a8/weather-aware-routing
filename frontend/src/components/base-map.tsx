import { MapIcon } from "lucide-react";
import { Component, type ReactNode, useEffect } from "react";
import { MapControls, Map as MapView, useMap } from "@/components/ui/map";
import { useAppTheme } from "./theme-provider";

/** OpenFreeMap needs no key (CARTO's styles now do). */
export const OPENFREEMAP_STYLES = {
	dark: "https://tiles.openfreemap.org/styles/dark",
	light: "https://tiles.openfreemap.org/styles/positron",
} as const;

/** The lower 48 as [[west, south], [east, north]]. */
export const CONTINENTAL_US: [[number, number], [number, number]] = [
	[-124.8, 24.5],
	[-66.9, 49.4],
];

// The OpenFreeMap styles already credit OpenFreeMap, OpenMapTiles and OSM.
const CREDITS =
	'<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo.com</a> | ' +
	'<a href="https://www.here.com/" target="_blank" rel="noreferrer">Routes by HERE</a>';

type Bounds = [[number, number], [number, number]];

/**
 * The themed basemap every screen draws on. Children are map layers/markers.
 * `bounds` is the first view (the lower 48 unless given).
 */
export function BaseMap({
	children,
	bounds = CONTINENTAL_US,
}: {
	children?: ReactNode;
	bounds?: Bounds;
}) {
	const { theme } = useAppTheme();

	return (
		<MapErrorBoundary>
			<MapView
				theme={theme}
				styles={OPENFREEMAP_STYLES}
				bounds={bounds}
				fitBoundsOptions={{ padding: 24 }}
				minZoom={2}
				attributionControl={{ compact: true, customAttribution: CREDITS }}
				className="bg-muted"
			>
				<MapControls position="top-right" showZoom showCompass />
				<BasemapTidy />
				{children}
			</MapView>
		</MapErrorBoundary>
	);
}

/**
 * Starts the credits collapsed (they still open from the "i" button) so they
 * don't sit under map overlays, and quietly fills icons the OpenFreeMap
 * styles reference but don't ship, which would otherwise warn in the console.
 */
function BasemapTidy() {
	const { map } = useMap();
	useEffect(() => {
		if (!map) return;
		const collapse = () =>
			map
				.getContainer()
				.querySelector(".maplibregl-ctrl-attrib")
				?.classList.remove("maplibregl-compact-show");
		map.setMissingStyleImageResolver((id) => {
			if (!map.hasImage(id))
				map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
		});
		map.once("load", collapse);
		return () => {
			map.off("load", collapse);
			map.setMissingStyleImageResolver(null);
		};
	}, [map]);
	return null;
}

class MapErrorBoundary extends Component<
	{ children: ReactNode },
	{ failed: boolean }
> {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	render() {
		if (!this.state.failed) return this.props.children;
		return (
			<div className="flex size-full flex-col items-center justify-center gap-2 bg-muted p-6 text-center text-muted-foreground">
				<MapIcon className="size-6" aria-hidden="true" />
				<p className="font-medium text-foreground">The map can't be shown</p>
				<p className="max-w-xs">
					This browser can't draw WebGL maps. You can still plan a trip; turn on
					hardware acceleration to see it on the map.
				</p>
			</div>
		);
	}
}
