import type { Map as MapLibreMap } from "maplibre-gl";
import type { SheetState } from "@/components/map-sheet";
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

const MOBILE = "(max-width: 767px)";
/** Share of the map the open bottom sheet covers on phones (see MapLayout). */
const SHEET_SHARE = 0.62;
/** Height of the lowered bottom sheet (7rem, see MapLayout). */
const SHEET_PEEK_PX = 112;

/** A phone: the panel is a bottom sheet over the map. */
export function isPhone(): boolean {
	return window.matchMedia(MOBILE).matches;
}

/**
 * Room to leave around fitted content: the forecast controls along the
 * bottom, the legend top-left, the zoom buttons top-right, and on phones the
 * bottom sheet.
 */
export function mapPadding(map: MapLibreMap, sheet: SheetState = "open") {
	if (isPhone()) {
		const covered =
			sheet === "open"
				? map.getContainer().clientHeight * SHEET_SHARE
				: SHEET_PEEK_PX;
		return { top: 56, right: 48, left: 24, bottom: covered + 104 };
	}
	// Side margins wide enough for half an endpoint label. A narrow map
	// (tablets) has its forecast controls in two rows.
	const narrow = map.getContainer().clientWidth < 700;
	return { top: 72, right: 72, bottom: narrow ? 190 : 150, left: 72 };
}
