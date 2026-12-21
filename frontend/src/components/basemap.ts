import type {
	Map as MapLibreMap,
	SourceSpecification,
	StyleSpecification,
} from "maplibre-gl";
import type { Theme } from "@/lib/risk";

/** OpenFreeMap needs no key (CARTO's styles now do). */
export const OPENFREEMAP_STYLES = {
	dark: "https://tiles.openfreemap.org/styles/dark",
	light: "https://tiles.openfreemap.org/styles/positron",
} as const;

/** How long the basemap style may take before the map goes on without it. */
export const BASEMAP_TIMEOUT_MS = 8000;

function plainStyle(background: string): StyleSpecification {
	return {
		version: 8,
		sources: {},
		layers: [
			{
				id: "background",
				type: "background",
				paint: { "background-color": background },
			},
		],
	};
}

/**
 * Stand-ins for when OpenFreeMap can't be reached: a plain background in the
 * basemap's own colour, with no sources, glyphs or sprites to fetch, so
 * Routes, Checkpoints and the heatmap still draw.
 */
export const FALLBACK_STYLES: Record<Theme, StyleSpecification> = {
	dark: plainStyle("#1b1e22"),
	light: plainStyle("#eef0ec"),
};

/**
 * Blanks the credit each basemap source gives itself (a source's own credit
 * wins over its TileJSON's), so the map's attribution control shows only the
 * app's list, which credits the basemap too, in one voice and without
 * repeats. A MapLibre `transformStyle`: it runs on every style, theme
 * switches included.
 */
export function withoutSourceCredits(
	_previous: StyleSpecification | undefined,
	next: StyleSpecification,
): StyleSpecification {
	const sources = Object.fromEntries(
		Object.entries(next.sources).map(([id, source]) => [
			id,
			{ ...source, attribution: "" } as SourceSpecification,
		]),
	);
	return { ...next, sources };
}

/**
 * Calls `onFail` if the style now loading fails (a fetch error) or hasn't
 * loaded within `timeoutMs`. Errors after it loaded (a missing tile) don't
 * count. Returns a function that stops watching.
 */
export function watchBasemap(
	map: MapLibreMap,
	onFail: () => void,
	timeoutMs: number,
): () => void {
	let settled = false;
	const stop = () => {
		settled = true;
		clearTimeout(timer);
		map.off("style.load", onLoad);
		map.off("error", onError);
	};
	const fail = () => {
		if (settled) return;
		stop();
		onFail();
	};
	const onLoad = () => stop();
	const onError = () => fail();
	const timer = setTimeout(fail, timeoutMs);
	map.on("style.load", onLoad);
	map.on("error", onError);
	return stop;
}
