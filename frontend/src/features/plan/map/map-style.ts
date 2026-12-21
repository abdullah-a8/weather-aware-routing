import type { Map as MapLibreMap } from "maplibre-gl";
import { mapCovers, type SheetState } from "@/components/map-sheet";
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

/** Room for half an endpoint label beside the panel (labels centre on their point). */
const LABEL_CLEARANCE = 64;
/** Above the forecast bar: endpoint labels sit above their point. */
const BAR_CLEARANCE = 24;
/** Where nothing floats over that edge; on the right, clear of the zoom buttons too. */
const MARGIN = 72;

/**
 * Room to leave around fitted content: on phones the bottom sheet and the
 * forecast controls above it; from tablets up, the floating panel on the
 * left and the forecast bar along the bottom, as far as each reaches into
 * the map, and the map controls top-right.
 */
export function mapPadding(map: MapLibreMap, sheet: SheetState = "open") {
	if (isPhone()) {
		const covered =
			sheet === "open"
				? map.getContainer().clientHeight * SHEET_SHARE
				: SHEET_PEEK_PX;
		return {
			top: 56,
			right: LABEL_CLEARANCE,
			left: LABEL_CLEARANCE,
			bottom: covered + 104,
		};
	}
	const covers = mapCovers(map.getContainer());
	return {
		top: MARGIN,
		right: MARGIN,
		bottom: covers.bottom ? covers.bottom + BAR_CLEARANCE : MARGIN,
		left: covers.left ? covers.left + LABEL_CLEARANCE : MARGIN,
	};
}
