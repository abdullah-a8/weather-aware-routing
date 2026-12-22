import type { Map as MapLibreMap } from "maplibre-gl";
import { LABEL_ROOM_PREFIX } from "@/components/label-room";
import { mapCovers } from "@/components/map-sheet";
import { isPhone } from "@/hooks/use-phone";
import type { Theme } from "@/lib/risk";

/** One GeoJSON source per concern, each with its own layers. */
export const SOURCES = {
	routes: "plan-routes",
	selected: "plan-selected",
	checkpoints: "plan-checkpoints",
	heatmap: "plan-heatmap",
} as const;

/** Bottom to top. */
export const LAYERS = {
	heatmap: "plan-heatmap",
	otherRoutes: "plan-routes-other",
	otherRoutesHit: "plan-routes-hit",
	selectedCasing: "plan-selected-casing",
	selectedLine: "plan-selected-line",
	checkpoints: "plan-checkpoints",
} as const;

/** Map chrome that is not a Risk Level: unselected Routes and the casing under the selected one. */
export const MAP_INK: Record<
	Theme,
	{ route: string; routeHover: string; casing: string; halo: string }
> = {
	dark: {
		route: "#8d939b",
		routeHover: "#c9ced4",
		casing: "#0d1013",
		halo: "#0d1013",
	},
	light: {
		route: "#7c838c",
		routeHover: "#3d434a",
		casing: "#1f252b",
		halo: "#ffffff",
	},
};

/**
 * Where the Plan's layers go in the basemap: over its last line (roads,
 * railways, borders) and under the labels after it, so no motorway stroke
 * crosses a Route and place names stay readable. Not simply under the first
 * label: OpenFreeMap's dark style has water names and one-way arrows below
 * its roads, which then drew over the Routes. With no label after the
 * lines (the fallback basemap), the layers go on top. Checkpoints go on top
 * regardless, so they stay clickable.
 */
export function planLayersBefore(map: MapLibreMap): string | undefined {
	const basemap = map
		.getStyle()
		.layers.filter(
			(layer) =>
				!layer.id.startsWith("plan-") &&
				!layer.id.startsWith(LABEL_ROOM_PREFIX),
		);
	const lastLine = basemap.map((layer) => layer.type).lastIndexOf("line");
	return basemap.slice(lastLine + 1).find((layer) => layer.type === "symbol")
		?.id;
}

export function reducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Room for half an endpoint label beside the panel (labels centre on their point). */
const LABEL_CLEARANCE = 64;
/** Above the forecast bar: endpoint labels sit above their point. */
const BAR_CLEARANCE = 24;
/** Where nothing floats over that edge; on the right, clear of the zoom buttons too. */
const MARGIN = 72;
/** A phone's top margin: room for an endpoint label above its point. */
const PHONE_TOP = 56;
/** A phone's right margin: a Route's label near that end stays clear of the map's buttons. */
const PHONE_RIGHT = 92;

/**
 * Room to leave around fitted content: the floating panel on the left (from
 * tablets up) and the forecast bar along the bottom, or on phones the sheet
 * and the bar riding on it, as far as each reaches into the map once
 * settled; and the map controls top-right.
 */
export function mapPadding(map: MapLibreMap) {
	const covers = mapCovers(map.getContainer());
	// A phone's map is narrow: half a label clear of the left side.
	const phone = isPhone();
	const side = phone ? LABEL_CLEARANCE : MARGIN;
	return {
		top: phone ? PHONE_TOP : MARGIN,
		right: phone ? PHONE_RIGHT : MARGIN,
		bottom: covers.bottom ? covers.bottom + BAR_CLEARANCE : MARGIN,
		left: covers.left ? covers.left + LABEL_CLEARANCE : side,
	};
}
