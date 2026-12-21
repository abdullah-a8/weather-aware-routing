import type { CanvasSource, Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useState } from "react";
import type { Corridor } from "@/api/types";
import { useMap } from "@/components/ui/map";
import { signalWhenDrawn } from "@/features/plan/map/drawn-signal";
import {
	LAYERS,
	planLayersBefore,
	reducedMotion,
	SOURCES,
} from "@/features/plan/map/map-style";
import {
	type PlanViewStore,
	usePlanViewStore,
} from "@/features/plan/plan-view-store";
import type { Theme } from "@/lib/risk";
import type { FieldGrid } from "./field";
import { buildFieldGridOffThread } from "./field-builder";
import { createFrameCache } from "./frames";
import type { HeatmapLayer } from "./scales";

const OPACITY = 0.9;

/**
 * The Corridor weather field as a MapLibre canvas source under the Routes.
 *
 * The grid geometry is prepared once per Corridor, in a Web Worker, and the
 * layer fades in when it is ready; each slider tick (or
 * playback frame) repaints a small canvas from the blended hourly values and
 * uploads it as one texture, which the GPU stretches smoothly over the map.
 * Updates are coalesced to one per animation frame and never touch React.
 */
export function CorridorHeatmap({ corridor }: { corridor: Corridor }) {
	const { map, isLoaded, resolvedTheme } = useMap();
	const store = usePlanViewStore();
	const grid = useFieldGrid(corridor);

	useEffect(() => {
		if (!map || !isLoaded || !grid) return;
		return mountHeatmap(map, grid, corridor, store, resolvedTheme);
	}, [map, isLoaded, grid, corridor, store, resolvedTheme]);

	return null;
}

/** The Corridor's field grid once built off the main thread; null until then. */
function useFieldGrid(corridor: Corridor): FieldGrid | null {
	const [built, setBuilt] = useState<{
		corridor: Corridor;
		grid: FieldGrid;
	} | null>(null);

	useEffect(() => {
		const controller = new AbortController();
		buildFieldGridOffThread(
			corridor.cells,
			corridor.step_deg,
			controller.signal,
		).then(
			(grid) => setBuilt({ corridor, grid }),
			() => {}, // Aborted: a newer Corridor took over.
		);
		return () => controller.abort();
	}, [corridor]);

	return built?.corridor === corridor ? built.grid : null;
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
	const frames = createFrameCache(
		grid,
		corridor.cells,
		corridor.forecast_hours.length - 1,
		theme,
	);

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
			: planLayersBefore(map),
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
			frames.paint(layer, hour, image.data);
			context.putImageData(image, 0, 0);
			// play() then pause() uploads the canvas once and repaints.
			const source = map.getSource<CanvasSource>(SOURCES.heatmap);
			source?.play();
			source?.pause();
		}
		if (drawn.layer === "off" || drawn.layer === "") {
			map.setPaintProperty(LAYERS.heatmap, "raster-opacity", OPACITY);
		}
		if (drawn.layer !== layer) warmSoon(layer);
		drawn = { hour, layer };
	};
	const schedule = () => {
		frame ||= requestAnimationFrame(draw);
	};

	// Paint the rest of the layer's hours while the browser is idle, so
	// scrubbing and playback only ever copy or cross-fade ready frames.
	let idle = 0;
	const warmSoon = (layer: HeatmapLayer) => {
		cancelIdle(idle);
		idle = whenIdle((hasTime) => {
			if (!frames.warm(layer, hasTime)) warmSoon(layer);
		});
	};

	// The first frame is painted now; MapLibre makes its texture on first render.
	draw();
	const unsubscribe = store.subscribe(schedule);
	// Only a visible layer showing a frame with something painted in it.
	const unsignal = signalWhenDrawn(
		map,
		"heatmapDrawn",
		theme,
		() =>
			Boolean(map.getLayer(LAYERS.heatmap)) &&
			drawn.layer !== "off" &&
			hasPaint(image.data),
		{ follow: true },
	);
	return () => {
		unsignal();
		unsubscribe();
		cancelAnimationFrame(frame);
		cancelIdle(idle);
		try {
			if (map.getLayer(LAYERS.heatmap)) map.removeLayer(LAYERS.heatmap);
			if (map.getSource(SOURCES.heatmap)) map.removeSource(SOURCES.heatmap);
		} catch {
			// The map is already gone.
		}
	};
}

/** Whether any pixel of an RGBA frame is not fully transparent. */
function hasPaint(pixels: Uint8ClampedArray): boolean {
	for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) return true;
	return false;
}

const idleSupported = typeof window.requestIdleCallback === "function";

/** requestIdleCallback where there is one (not Safari), else a short timeout. */
function whenIdle(work: (hasTime: () => boolean) => void): number {
	if (idleSupported) {
		return window.requestIdleCallback((deadline) =>
			work(() => deadline.timeRemaining() > 2),
		);
	}
	return window.setTimeout(() => {
		const end = performance.now() + 8;
		work(() => performance.now() < end);
	}, 50);
}

function cancelIdle(handle: number) {
	if (idleSupported) window.cancelIdleCallback(handle);
	else window.clearTimeout(handle);
}
