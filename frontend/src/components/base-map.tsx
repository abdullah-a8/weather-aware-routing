import { MapsIcon } from "@hugeicons/core-free-icons";
import { Component, type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { MapControls, Map as MapView, useMap } from "@/components/ui/map";
import {
	BASEMAP_TIMEOUT_MS,
	FALLBACK_STYLES,
	OPENFREEMAP_STYLES,
	watchBasemap,
	withoutSourceCredits,
} from "./basemap";
import { useAppTheme } from "./theme-provider";
import { ThemeToggle } from "./theme-toggle";

/** The lower 48 as [[west, south], [east, north]]. */
export const CONTINENTAL_US: [[number, number], [number, number]] = [
	[-124.8, 24.5],
	[-66.9, 49.4],
];

const credit = (href: string, text: string) =>
	`<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`;

/**
 * Every credit the data providers require, shown in the map's ⓘ control, one
 * per line. One string, so MapLibre keeps this order (it sorts separate
 * entries by length). The basemap's own credit is blanked
 * (withoutSourceCredits) so this list stands alone, on the fallback too.
 */
const CREDITS = [
	credit("https://open-meteo.com/", "Weather data by Open-Meteo.com"),
	credit("https://www.here.com/", "Routes and places by HERE"),
	credit("https://openfreemap.org/", "OpenFreeMap"),
	credit("https://www.openmaptiles.org/", "© OpenMapTiles"),
	credit(
		"https://www.openstreetmap.org/copyright",
		"© OpenStreetMap contributors",
	),
].join("");

type Bounds = [[number, number], [number, number]];

type Basemap = "openfreemap" | "fallback";

/**
 * The themed basemap every screen draws on. Children are map layers/markers.
 * `bounds` is the first view (the lower 48 unless given). If OpenFreeMap's
 * style can't be loaded, the map carries on over a plain background and says
 * so, so the Routes and the heatmap never wait on it.
 */
export function BaseMap({
	children,
	bounds = CONTINENTAL_US,
}: {
	children?: ReactNode;
	bounds?: Bounds;
}) {
	const { theme } = useAppTheme();
	const [basemap, setBasemap] = useState<Basemap>("openfreemap");

	return (
		<MapErrorBoundary>
			<MapView
				theme={theme}
				styles={basemap === "fallback" ? FALLBACK_STYLES : OPENFREEMAP_STYLES}
				bounds={bounds}
				fitBoundsOptions={{ padding: 24 }}
				minZoom={2}
				attributionControl={{ compact: true, customAttribution: CREDITS }}
				transformStyle={withoutSourceCredits}
				className="bg-muted"
			>
				<MapControls position="top-right" showZoom showCompass>
					<ThemeToggle />
				</MapControls>
				<BasemapTidy />
				<BasemapWatch basemap={basemap} onFail={() => setBasemap("fallback")} />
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

/**
 * Watches each basemap style while it loads (the first one, and each theme
 * switch) and falls back when it fails; marks the map container with the
 * basemap in use (`data-basemap`), and shows a small notice on the fallback.
 */
function BasemapWatch({
	basemap,
	onFail,
}: {
	basemap: Basemap;
	onFail: () => void;
}) {
	const { map, isLoaded } = useMap();
	const failed = useRef(onFail);
	failed.current = onFail;

	// Not loaded: the first style, or a theme switch's, is on its way.
	useEffect(() => {
		if (!map || isLoaded || basemap === "fallback") return;
		return watchBasemap(map, () => failed.current(), BASEMAP_TIMEOUT_MS);
	}, [map, isLoaded, basemap]);

	useEffect(() => {
		if (!map) return;
		const { dataset } = map.getContainer();
		dataset.basemap = basemap;
		return () => {
			delete dataset.basemap;
		};
	}, [map, basemap]);

	if (basemap !== "fallback") return null;
	return (
		<output className="pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-full border bg-background/92 px-3 py-1 text-xs text-muted-foreground shadow-sm backdrop-blur-md">
			Basemap unavailable — showing routes without it
		</output>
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
				<Icon icon={MapsIcon} size={20} />
				<p className="font-medium text-foreground">The map can't be shown</p>
				<p className="max-w-xs">
					This browser can't draw WebGL maps. You can still plan a trip; turn on
					hardware acceleration to see it on the map.
				</p>
			</div>
		);
	}
}
