import type { RiskFactor } from "@/api/types";
import { RISK_LEVELS, riskColor, type Theme } from "@/lib/risk";
import { THRESHOLDS } from "@/lib/thresholds";

/** What the Corridor heatmap shows: Risk Levels for this load, or one Risk Factor. */
export type HeatmapLayer = "risk" | RiskFactor;

export type RGBA = readonly [number, number, number, number];

type Scale = {
	label: string;
	unit: string | null;
	/** Band edges; values at or above edge i are in band i + 1. */
	ticks: readonly number[];
	/** Rain and snow: exactly the top edge is still Severe (the spec says "more than"). */
	strictTop: boolean;
	/** Below the first edge the colour fades in from nothing, starting here. */
	fadeFrom: number | null;
	/**
	 * Half-width of the blend across each band edge, in the layer's unit, one
	 * per edge: wide enough that a band edge between two grid points reads as
	 * a gradient, not a cut-out, and never so wide two blends overlap.
	 */
	softness: readonly number[];
	/** One colour per band, Low…No Travel. Null: the Risk Level colours of the theme. */
	colours: readonly string[] | null;
	/** One opacity per band. */
	alphas: readonly number[];
};

/**
 * Fixed colour scales with filled bands at the spec thresholds, so a band edge
 * on the map is a threshold. Each Risk Factor gets its own hue family, apart
 * from the Risk Level colours of the Route lines drawn above them.
 */
export const HEATMAP_SCALES: Record<HeatmapLayer, Scale> = {
	risk: {
		label: "Risk for this load",
		unit: null,
		ticks: [0.5, 1.5, 2.5, 3.5],
		strictTop: false,
		fadeFrom: null,
		// Classes are blended at their edges in renderLevels instead.
		softness: [0, 0, 0, 0],
		colours: null,
		alphas: [0.06, 0.26, 0.32, 0.38, 0.46],
	},
	wind: {
		label: "Wind",
		unit: "mph",
		ticks: THRESHOLDS.wind,
		strictTop: false,
		fadeFrom: 10,
		softness: [2.5, 2.5, 2.5, 2.5],
		// Teal to indigo.
		colours: ["#9fd8cb", "#5fbfc0", "#2b91bd", "#2c5aa8", "#3b2585"],
		alphas: [0.2, 0.42, 0.52, 0.62, 0.72],
	},
	rain: {
		label: "Rain",
		unit: "in/hr",
		ticks: THRESHOLDS.rain,
		strictTop: true,
		fadeFrom: 0.01,
		softness: [0.02, 0.05, 0.08, 0.15],
		// Radar greens.
		colours: ["#b8e3a0", "#7cc77a", "#35a35a", "#0f7a45", "#05482e"],
		alphas: [0.2, 0.44, 0.54, 0.64, 0.74],
	},
	snow: {
		label: "Snow",
		unit: "in/hr",
		ticks: THRESHOLDS.snow,
		strictTop: true,
		fadeFrom: 0.05,
		softness: [0.1, 0.2, 0.3, 0.3],
		// Ice blue to violet.
		colours: ["#cfe3f3", "#9cc3e6", "#7b9bd6", "#7a6cc2", "#5e3f9e"],
		alphas: [0.22, 0.44, 0.54, 0.64, 0.74],
	},
};

/** Band 0 (Low) … 4 (No Travel) of a value on a layer's scale. */
export function bandOf(layer: HeatmapLayer, value: number): number {
	const { ticks, strictTop } = HEATMAP_SCALES[layer];
	let band = 0;
	for (let i = 0; i < ticks.length; i += 1) {
		const top = i === ticks.length - 1;
		if (strictTop && top ? value > ticks[i] : value >= ticks[i]) band = i + 1;
	}
	return band;
}

/** The band colours of a layer as hex, Low…No Travel. */
export function bandColours(layer: HeatmapLayer, theme: Theme): string[] {
	const { colours } = HEATMAP_SCALES[layer];
	return colours
		? [...colours]
		: RISK_LEVELS.map((level) => riskColor(level, theme));
}

/** The colour (0–255 channels, straight alpha) for a value on a layer. */
export function colourOf(
	layer: HeatmapLayer,
	value: number,
	theme: Theme,
): RGBA {
	return bandPalette(layer, theme)(value);
}

/**
 * A fast value → colour function for one layer and theme, for painting
 * thousands of pixels a frame. Each band edge is blended over its `softness`
 * either side, halfway at the threshold itself, so an edge between two grid
 * points reads as a gradient centred on the threshold rather than a cut-out.
 */
export function bandPalette(
	layer: HeatmapLayer,
	theme: Theme,
): (value: number) => RGBA {
	const scale = HEATMAP_SCALES[layer];
	const rgb = bandColours(layer, theme).map(hexToRgb);
	const bands: RGBA[] = rgb.map(([r, g, b], i) => [
		r,
		g,
		b,
		Math.round(scale.alphas[i] * 255),
	]);
	const { ticks, fadeFrom, softness } = scale;
	const solid = (band: number, value: number): RGBA => {
		if (band > 0 || fadeFrom === null) return bands[band];
		const t = Math.min(
			1,
			Math.max(0, (value - fadeFrom) / (ticks[0] - fadeFrom)),
		);
		return [bands[0][0], bands[0][1], bands[0][2], Math.round(bands[0][3] * t)];
	};
	return (value) => {
		const band = bandOf(layer, value);
		const colour = solid(band, value);
		const above = ticks[band];
		const below = ticks[band - 1];
		const up = softness[band] ?? 0;
		const down = softness[band - 1] ?? 0;
		if (above !== undefined && above - value < up) {
			const t = 0.5 - (above - value) / (2 * up);
			return mixRGBA(colour, solid(band + 1, above), t);
		}
		if (below !== undefined && value - below < down) {
			const t = 0.5 - (value - below) / (2 * down);
			return mixRGBA(colour, solid(band - 1, below - down), t);
		}
		return colour;
	};
}

/** Opacity of the no-data grey on the heatmap. */
export const NO_DATA_ALPHA = 0.4;

/**
 * Where the Corridor has no forecast (Unknown): the Unknown grey of the Risk
 * Level scale, on every layer, so no data never reads as a weather colour.
 */
export function noDataColour(theme: Theme): RGBA {
	const [r, g, b] = hexToRgb(riskColor("unknown", theme));
	return [r, g, b, Math.round(NO_DATA_ALPHA * 255)];
}

/** `a` blended `t` of the way towards `b`. */
export function mixRGBA(a: RGBA, b: RGBA, t: number): RGBA {
	return [
		a[0] + (b[0] - a[0]) * t,
		a[1] + (b[1] - a[1]) * t,
		a[2] + (b[2] - a[2]) * t,
		a[3] + (b[3] - a[3]) * t,
	];
}

function hexToRgb(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
