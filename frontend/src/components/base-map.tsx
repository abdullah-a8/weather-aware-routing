import { MapsIcon } from "@hugeicons/core-free-icons";
import { Component, type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { MapControls, Map as MapView, useMap } from "@/components/ui/map";
import { usePhone } from "@/hooks/use-phone";
import {
	BASEMAP_TIMEOUT_MS,
	FALLBACK_STYLES,
	OPENFREEMAP_STYLES,
	watchBasemap,
} from "./basemap";
import { MapCredits } from "./map-credits";
import { useAppTheme } from "./theme-provider";
import { ThemeToggle } from "./theme-toggle";

/** The lower 48 as [[west, south], [east, north]]. */
export const CONTINENTAL_US: [[number, number], [number, number]] = [
	[-124.8, 24.5],
	[-66.9, 49.4],
];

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
	const phone = usePhone();

	return (
		<MapErrorBoundary>
			<MapView
				theme={theme}
				styles={basemap === "fallback" ? FALLBACK_STYLES : OPENFREEMAP_STYLES}
				bounds={bounds}
				fitBoundsOptions={{ padding: 24 }}
				// Far enough out for a trip from coast to coast on a phone; held
				// at 2, the camera would keep that trip's place but not its zoom,
				// and show another part of the world.
				minZoom={1}
				// The ⓘ in the control stack carries every credit (MapCredits).
				attributionControl={false}
				className="bg-muted"
			>
				{/* At the panel's inset from tablets up. Phones zoom by pinching:
				    their short map keeps the stack short, clear of the forecast
				    bar above the sheet, and the credits join it there; the stack
				    steps aside with the bar while the sheet is at full height. */}
				<MapControls
					position="top-right"
					showZoom
					showCompass
					className="md:top-(--panel-inset) md:right-(--panel-inset) max-md:group-data-[sheet=full]/main:invisible max-md:[&>[data-control=zoom]]:hidden"
				>
					<ThemeToggle />
					{phone && <MapCredits />}
				</MapControls>
				{!phone && <CornerCredits />}
				<BasemapTidy />
				<BasemapWatch basemap={basemap} onFail={() => setBasemap("fallback")} />
				{children}
			</MapView>
		</MapErrorBoundary>
	);
}

/**
 * From tablets up the credits wait small and quiet in the map's bottom-right
 * corner, at the panel's inset; where a forecast bar reaches that corner
 * (below about 1230 px, where it runs to the right inset), just above the bar.
 */
function CornerCredits() {
	return (
		<div className="absolute right-(--panel-inset) bottom-(--panel-inset) z-10 max-[76.75rem]:group-has-[[data-forecast-bar]]/main:bottom-[calc(var(--forecast-bar-height)+2*var(--panel-inset))]">
			<MapCredits quiet />
		</div>
	);
}

/**
 * Quietly fills icons the OpenFreeMap styles reference but don't ship, which
 * would otherwise warn in the console.
 */
function BasemapTidy() {
	const { map } = useMap();
	useEffect(() => {
		if (!map) return;
		map.setMissingStyleImageResolver((id) => {
			if (!map.hasImage(id))
				map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
		});
		return () => {
			map.setMissingStyleImageResolver(null);
		};
	}, [map]);
	return null;
}

/**
 * Watches each basemap style while it loads (the first one, and each theme
 * switch) and falls back as soon as it fails, or after a timeout if it hangs; marks the map container with the
 * basemap in use (`data-basemap`), and shows a small notice on the fallback.
 */
function BasemapWatch({
	basemap,
	onFail,
}: {
	basemap: Basemap;
	onFail: () => void;
}) {
	const { map, isLoaded, styleFailed } = useMap();
	const failed = useRef(onFail);
	failed.current = onFail;

	// Not loaded: the first style, or a theme switch's, is on its way. It
	// may have failed already, before the map reached this watch; else the
	// watch catches a later failure, or a style that hangs.
	useEffect(() => {
		if (!map || isLoaded || basemap === "fallback") return;
		if (styleFailed) {
			failed.current();
			return;
		}
		return watchBasemap(map, () => failed.current(), BASEMAP_TIMEOUT_MS);
	}, [map, isLoaded, basemap, styleFailed]);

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
		// Top-centre of the map left free: from tablets up, beside the floating
		// panel or under the top bar.
		<output className="pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-background px-3 py-1.5 font-sans text-xs font-medium whitespace-nowrap text-muted-foreground shadow-(--shadow-float) md:top-[calc(var(--map-top)+var(--panel-inset))] md:left-(--map-center)">
			Basemap unavailable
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
				<p className="max-w-xs">Turn on hardware acceleration to see it.</p>
			</div>
		);
	}
}
