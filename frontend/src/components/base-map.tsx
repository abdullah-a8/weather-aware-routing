import { MapIcon } from "lucide-react";
import { Component, type ReactNode } from "react";
import { MapControls, Map as MapView } from "@/components/ui/map";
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

/** The themed basemap every screen draws on. Children are map layers/markers. */
export function BaseMap({ children }: { children?: ReactNode }) {
	const { theme } = useAppTheme();

	return (
		<MapErrorBoundary>
			<MapView
				theme={theme}
				styles={OPENFREEMAP_STYLES}
				bounds={CONTINENTAL_US}
				fitBoundsOptions={{ padding: 24 }}
				minZoom={2}
				attributionControl={{ compact: true, customAttribution: CREDITS }}
				className="bg-muted"
			>
				<MapControls position="top-right" showZoom showCompass />
				{children}
			</MapView>
		</MapErrorBoundary>
	);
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
