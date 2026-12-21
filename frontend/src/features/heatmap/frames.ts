import type { CorridorCell } from "@/api/types";
import type { Theme } from "@/lib/risk";
import { cellValuesAt, type FieldGrid, renderLayer } from "./field";
import { bandPalette, type HeatmapLayer, noDataColour } from "./scales";

type Pixels = Uint8ClampedArray<ArrayBuffer>;

/**
 * Painted heatmap frames, one per whole Forecast Hour of one layer, made on
 * first use (or ahead of time while the browser is idle) and kept. A moment
 * between two hours is a cross-fade of their frames: a single pass over the
 * pixels, so playback costs well under a millisecond a frame once warm.
 */
export type FrameCache = {
	/** Paints `hour` (fractional while playing) of `layer` into `out`. */
	paint: (layer: HeatmapLayer, hour: number, out: Pixels) => void;
	/** Paints missing frames of `layer` until `hasTime()` says stop; true when all are ready. */
	warm: (layer: HeatmapLayer, hasTime: () => boolean) => boolean;
};

export function createFrameCache(
	grid: FieldGrid,
	cells: readonly CorridorCell[],
	hours: number,
	theme: Theme,
): FrameCache {
	const size = grid.width * grid.height * 4;
	const values = new Float32Array(cells.length);
	const frames = new Map<HeatmapLayer, (Pixels | undefined)[]>();

	const frame = (layer: HeatmapLayer, hour: number): Pixels => {
		let layerFrames = frames.get(layer);
		if (!layerFrames) {
			// One layer at a time: switching layers frees the last one's frames.
			frames.clear();
			layerFrames = [];
			frames.set(layer, layerFrames);
		}
		let pixels = layerFrames[hour];
		if (!pixels) {
			cellValuesAt(cells, layer, hour, values);
			pixels = renderLayer(
				grid,
				layer,
				values,
				bandPalette(layer, theme),
				noDataColour(theme),
				new Uint8ClampedArray(size),
			);
			layerFrames[hour] = pixels;
		}
		return pixels;
	};

	return {
		paint: (layer, hour, out) => {
			const clamped = Math.min(hours, Math.max(0, hour));
			const h0 = Math.floor(clamped);
			const t = clamped - h0;
			if (t < 1e-3 || h0 === hours) out.set(frame(layer, h0));
			else blendFrames(frame(layer, h0), frame(layer, h0 + 1), t, out);
		},
		warm: (layer, hasTime) => {
			for (let hour = 0; hour <= hours; hour += 1) {
				if (frames.get(layer)?.[hour]) continue;
				if (!hasTime()) return false;
				frame(layer, hour);
			}
			return true;
		},
	};
}

/** `a` faded `t` of the way to `b`, channel by channel, into `out`. */
export function blendFrames(
	a: Uint8ClampedArray,
	b: Uint8ClampedArray,
	t: number,
	out: Uint8ClampedArray,
): void {
	const s = 1 - t;
	for (let i = 0; i < out.length; i += 1) out[i] = a[i] * s + b[i] * t;
}
