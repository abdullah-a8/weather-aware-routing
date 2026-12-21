import type { CanvasSource, Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import type { Corridor } from "@/api/types";
import { useMap } from "@/components/ui/map";
import {
	firstLabelLayer,
	LAYERS,
	reducedMotion,
	SOURCES,
} from "@/features/plan/map/map-style";
import {
	type PlanViewStore,
	usePlanViewStore,
} from "@/features/plan/plan-view-store";
import type { Theme } from "@/lib/risk";
import {
	buildFieldGrid,
	cellValuesAt,
	type FieldGrid,
	renderLayer,
} from "./field";
import { bandPalette, type HeatmapLayer } from "./scales";

const OPACITY = 0.9;

/**
 * The Corridor weather field as a MapLibre canvas source under the Routes.
 *
 * The grid geometry is prepared once per Corridor; each slider tick (or
 * playback frame) repaints a small canvas from the blended hourly values and
 * uploads it as one texture, which the GPU stretches smoothly over the map.
 * Updates are coalesced to one per animation frame and never touch React.
 */
export function CorridorHeatmap({ corridor }: { corridor: Corridor }) {
	const { map, isLoaded, resolvedTheme } = useMap();
	const store = usePlanViewStore();
	const grid = useMemo(
		() => buildFieldGrid(corridor.cells, corridor.step_deg),
		[corridor],
	);

	useEffect(() => {
		if (!map || !isLoaded) return;
		return mountHeatmap(map, grid, corridor, store, resolvedTheme);
	}, [map, isLoaded, grid, corridor, store, resolvedTheme]);

	return null;
}

function mountHeatmap(
	map: MapLibreMap,
	grid: FieldGrid,
	corridor: Corridor,
	store: PlanViewStore,
	theme: Theme,
) {
	const canvas = document.createElement("canvas");
	canvas.width = grid.width;
	canvas.height = grid.height;
	const context = canvas.getContext("2d");
	if (!context) return;
	const image = context.createImageData(grid.width, grid.height);
	const values = new Float32Array(corridor.cells.length);
	const palettes = new Map<HeatmapLayer, ReturnType<typeof bandPalette>>();
	const paletteFor = (layer: HeatmapLayer) => {
		let palette = palettes.get(layer);
		if (!palette) {
			palette = bandPalette(layer, theme);
			palettes.set(layer, palette);
		}
		return palette;
	};

	const [west, south, east, north] = grid.bounds;
	map.addSource(SOURCES.heatmap, {
		type: "canvas",
		canvas,
		animate: false,
		coordinates: [
			[west, north],
			[east, north],
			[east, south],
			[west, south],
		],
	});
	const fade = reducedMotion() ? 0 : 600;
	map.addLayer(
		{
			id: LAYERS.heatmap,
			type: "raster",
			source: SOURCES.heatmap,
			paint: {
				"raster-opacity": 0,
				"raster-opacity-transition": { duration: fade, delay: 0 },
				"raster-resampling": "linear",
				"raster-fade-duration": 0,
			},
		},
		map.getLayer(LAYERS.otherRoutes)
			? LAYERS.otherRoutes
			: firstLabelLayer(map),
	);

	let drawn = { hour: Number.NaN, layer: "" as string };
	let frame = 0;
	const draw = () => {
		frame = 0;
		const { hour, layer } = store.get();
		if (layer === "off") {
			map.setPaintProperty(LAYERS.heatmap, "raster-opacity", 0);
			drawn = { hour, layer };
			return;
		}
		if (drawn.hour !== hour || drawn.layer !== layer) {
			cellValuesAt(corridor.cells, layer, hour, values);
			renderLayer(grid, layer, values, paletteFor(layer), image.data);
			context.putImageData(image, 0, 0);
			// play() then pause() uploads the canvas once and repaints.
			const source = map.getSource<CanvasSource>(SOURCES.heatmap);
			source?.play();
			source?.pause();
		}
		if (drawn.layer === "off" || drawn.layer === "") {
			map.setPaintProperty(LAYERS.heatmap, "raster-opacity", OPACITY);
		}
		drawn = { hour, layer };
	};
	const schedule = () => {
		frame ||= requestAnimationFrame(draw);
	};

	// The first frame is painted now; MapLibre makes its texture on first render.
	draw();
	const unsubscribe = store.subscribe(schedule);
	return () => {
		unsubscribe();
		cancelAnimationFrame(frame);
		try {
			if (map.getLayer(LAYERS.heatmap)) map.removeLayer(LAYERS.heatmap);
			if (map.getSource(SOURCES.heatmap)) map.removeSource(SOURCES.heatmap);
		} catch {
			// The map is already gone.
		}
	};
}
