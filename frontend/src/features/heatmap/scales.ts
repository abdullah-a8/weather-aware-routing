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
		colours: null,
		alphas: [0.16, 0.42, 0.5, 0.58, 0.66],
	},
	wind: {
		label: "Wind",
		unit: "mph",
		ticks: THRESHOLDS.wind,
		strictTop: false,
		fadeFrom: 10,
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
 * thousands of pixels a frame.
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
	const first = scale.ticks[0];
	const { fadeFrom } = scale;
	return (value) => {
		const band = bandOf(layer, value);
		if (band > 0 || fadeFrom === null) return bands[band];
		const t = (value - fadeFrom) / (first - fadeFrom);
		if (t <= 0) return [bands[0][0], bands[0][1], bands[0][2], 0];
		return [bands[0][0], bands[0][1], bands[0][2], Math.round(bands[0][3] * t)];
	};
}

function hexToRgb(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
