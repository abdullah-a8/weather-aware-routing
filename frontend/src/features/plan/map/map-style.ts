import type { Map as MapLibreMap } from "maplibre-gl";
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
 * The basemap's first label layer: Route lines go below it so place names
 * stay readable; Checkpoints go on top so they stay clickable.
 */
export function firstLabelLayer(map: MapLibreMap): string | undefined {
	return map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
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

/**
 * Room to leave around fitted content: the floating panel on the left (from
 * tablets up) and the forecast bar along the bottom, or on phones the sheet
 * and the bar riding on it, as far as each reaches into the map once
 * settled; and the map controls top-right.
 */
export function mapPadding(map: MapLibreMap) {
	const covers = mapCovers(map.getContainer());
	// A phone's map is narrow: half a label clear of each side.
	const phone = isPhone();
	const side = phone ? LABEL_CLEARANCE : MARGIN;
	return {
		top: phone ? PHONE_TOP : MARGIN,
		right: side,
		bottom: covers.bottom ? covers.bottom + BAR_CLEARANCE : MARGIN,
		left: covers.left ? covers.left + LABEL_CLEARANCE : side,
	};
}
