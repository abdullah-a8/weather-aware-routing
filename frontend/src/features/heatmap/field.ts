import type { CorridorCell } from "@/api/types";
import { type HeatmapLayer, mixRGBA, type RGBA } from "./scales";

/**
 * Turns the Corridor's coarse grid points into a smooth raster in Web
 * Mercator, ready to paint onto a canvas MapLibre draws as an image.
 *
 * Everything that depends only on geometry (which grid points sit around
 * each pixel, and how much) is worked out once per Corridor; a frame is then
 * a weighted sum per pixel, cheap enough to repaint on every slider tick.
 *
 * Continuous layers are interpolated bilinearly, which keeps each grid
 * point's own value (no peak is smoothed below a threshold). Just outside the
 * Corridor, "ghost" grid points take a weighted average of their neighbours,
 * so the field stays continuous as it fades out instead of showing seams
 * where a corner goes missing.
 *
 * Risk Levels are classes: a pixel takes level L where the (eased) bilinear
 * share of its grid points at L or worse is at least half. That keeps every
 * grid point's own level at it and for about half a cell around it (an
 * isolated No Travel point is a round No Travel blob), rounds the boundaries,
 * and never invents a level between two neighbours (Low beside No Travel is
 * not drawn as a ring of Moderate to Severe).
 *
 * On every layer, where the grid points with no forecast (Unknown) hold at
 * least half the weight, the pixel is painted as no data, never as weather.
 */
export type FieldGrid = {
	/** [west, south, east, north] of the raster. */
	bounds: [number, number, number, number];
	width: number;
	height: number;
	/** Pixel column and row containing a point. */
	pixelOf: (lng: number, lat: number) => [number, number];
	rowLatitude: (row: number) => number;
	/** Bilinear value of a field at a point; NaN where no cell has one. */
	sample: (values: Float32Array, lng: number, lat: number) => number;
	/**
	 * Per pixel: the four surrounding grid points and position among them.
	 * Indices past the cells are ghost points; −1 is nothing at all.
	 */
	corners: Int32Array;
	fractions: Float32Array;
	/** Node indices below this are grid points; the rest are ghosts. */
	cellCount: number;
	/** Per pixel opacity 0…1: how far inside the Corridor it is. */
	coverage: Float32Array;
	/** Per ghost point, a range into `ghostCells`/`ghostWeights` (CSR layout). */
	ghostStart: Uint32Array;
	ghostCells: Int32Array;
	ghostWeights: Float32Array;
	/** Scratch space for cell values followed by ghost values. */
	nodeValues: Float32Array;
};

type Point = Pick<CorridorCell, "lat" | "lng">;

const SIGMA = 0.7; // kernel width, in cells
const RADIUS = 2.1; // kernel cut-off, in cells
const MAX_PX_PER_DEG = 32;
/**
 * Half-width of the colour blend across a class boundary, as a share of
 * weight (about a tenth of a cell): smooth edges without moving them.
 */
const EDGE = 0.1;

export function buildFieldGrid(
	cells: readonly Point[],
	step: number,
	maxPixels = 90_000,
): FieldGrid {
	const lat0 = Math.min(...cells.map((c) => c.lat));
	const lng0 = Math.min(...cells.map((c) => c.lng));
	const index = new Map<string, number>();
	cells.forEach((c, i) => {
		index.set(
			key(Math.round((c.lat - lat0) / step), Math.round((c.lng - lng0) / step)),
			i,
		);
	});
	const cellAt = (i: number, j: number) => index.get(key(i, j)) ?? -1;

	// Ghost points: empty lattice points next to the Corridor, made on demand.
	const ghosts = new Map<string, number>();
	const ghostStart: number[] = [0];
	const ghostCells: number[] = [];
	const ghostWeights: number[] = [];
	const nodeAt = (i: number, j: number): number => {
		const cell = cellAt(i, j);
		if (cell >= 0) return cell;
		const k = key(i, j);
		const known = ghosts.get(k);
		if (known !== undefined) return known;
		let found = false;
		for (let di = -1; di <= 1; di += 1) {
			for (let dj = -1; dj <= 1; dj += 1) {
				const c = cellAt(i + di, j + dj);
				if (c < 0) continue;
				ghostCells.push(c);
				ghostWeights.push(Math.exp(-(di * di + dj * dj) / (2 * SIGMA * SIGMA)));
				found = true;
			}
		}
		const node = found ? cells.length + ghostStart.length - 1 : -1;
		if (found) ghostStart.push(ghostCells.length);
		ghosts.set(k, node);
		return node;
	};

	const margin = step * 1.25;
	const west = lng0 - margin;
	const east = Math.max(...cells.map((c) => c.lng)) + margin;
	const south = lat0 - margin;
	const north = Math.max(...cells.map((c) => c.lat)) + margin;
	const top = mercatorY(north);
	const spanY = top - mercatorY(south);
	const pxPerDeg = Math.min(
		MAX_PX_PER_DEG,
		Math.sqrt(maxPixels / ((east - west) * spanY)),
	);
	const width = Math.max(2, Math.round((east - west) * pxPerDeg));
	const height = Math.max(2, Math.round(spanY * pxPerDeg));
	const rowLatitude = (row: number) =>
		latitudeOf(top - ((row + 0.5) / height) * spanY);
	const columnLongitude = (column: number) =>
		west + ((column + 0.5) / width) * (east - west);

	const fullWeight = kernelTotal();
	const pixels = width * height;
	const corners = new Int32Array(pixels * 4);
	const fractions = new Float32Array(pixels * 2);
	const coverage = new Float32Array(pixels);

	for (let y = 0; y < height; y += 1) {
		const gi = (rowLatitude(y) - lat0) / step;
		for (let x = 0; x < width; x += 1) {
			const p = y * width + x;
			const gj = (columnLongitude(x) - lng0) / step;
			const i0 = Math.floor(gi);
			const j0 = Math.floor(gj);
			corners[p * 4] = nodeAt(i0, j0);
			corners[p * 4 + 1] = nodeAt(i0, j0 + 1);
			corners[p * 4 + 2] = nodeAt(i0 + 1, j0);
			corners[p * 4 + 3] = nodeAt(i0 + 1, j0 + 1);
			fractions[p * 2] = gi - i0;
			fractions[p * 2 + 1] = gj - j0;

			let total = 0;
			for (
				let i = Math.ceil(gi - RADIUS);
				i <= Math.floor(gi + RADIUS);
				i += 1
			) {
				for (
					let j = Math.ceil(gj - RADIUS);
					j <= Math.floor(gj + RADIUS);
					j += 1
				) {
					const c = cellAt(i, j);
					const d2 = (gi - i) ** 2 + (gj - j) ** 2;
					if (c < 0 || d2 > RADIUS * RADIUS) continue;
					total += Math.exp(-d2 / (2 * SIGMA * SIGMA));
				}
			}
			// Fade out where the Corridor thins, but never near a grid point:
			// a lone point or a one-point-wide line keeps its full colour.
			coverage[p] = Math.max(
				smoothstep(0.3, 0.75, total / fullWeight),
				1 - smoothstep(0.5, 0.8, nearestCellDistance(cellAt, gi, gj)),
			);
		}
	}

	const grid: FieldGrid = {
		bounds: [west, south, east, north],
		width,
		height,
		pixelOf: (lng, lat) => [
			clamp(Math.floor(((lng - west) / (east - west)) * width), 0, width - 1),
			clamp(
				Math.floor(((top - mercatorY(lat)) / spanY) * height),
				0,
				height - 1,
			),
		],
		rowLatitude,
		sample: (values, lng, lat) => {
			const gi = (lat - lat0) / step;
			const gj = (lng - lng0) / step;
			const i0 = Math.floor(gi);
			const j0 = Math.floor(gj);
			return bilinear(
				withGhosts(grid, values),
				[
					nodeAt(i0, j0),
					nodeAt(i0, j0 + 1),
					nodeAt(i0 + 1, j0),
					nodeAt(i0 + 1, j0 + 1),
				],
				gi - i0,
				gj - j0,
			);
		},
		corners,
		fractions,
		cellCount: cells.length,
		coverage,
		ghostStart: Uint32Array.from(ghostStart),
		ghostCells: Int32Array.from(ghostCells),
		ghostWeights: Float32Array.from(ghostWeights),
		nodeValues: new Float32Array(cells.length + ghostStart.length - 1),
	};
	return grid;
}

const COLUMNS = {
	risk: "level",
	wind: "wind_mph",
	rain: "rain_in_per_h",
	snow: "snow_in_per_h",
} as const satisfies Record<HeatmapLayer, keyof CorridorCell>;

/**
 * Each cell's value of a layer at a Forecast Hour. A whole hour reads that
 * hour alone; a moment between two hours blends them, or takes the one that
 * has a value if the other is missing. Unknown (no value to use) is NaN.
 */
export function cellValuesAt(
	cells: readonly CorridorCell[],
	layer: HeatmapLayer,
	hour: number,
	out = new Float32Array(cells.length),
): Float32Array {
	const column = COLUMNS[layer];
	const lastHour = (cells[0]?.[column].length ?? 1) - 1;
	const clamped = clamp(hour, 0, lastHour);
	const h0 = Math.floor(clamped);
	const t = clamped - h0;
	const h1 = t === 0 ? h0 : Math.min(h0 + 1, lastHour);
	for (let i = 0; i < cells.length; i += 1) {
		const series = cells[i][column];
		const a = series[h0] ?? null;
		const b = series[h1] ?? null;
		if (a === null) out[i] = b ?? Number.NaN;
		else out[i] = b === null ? a : a + (b - a) * t;
	}
	return out;
}

/** Per Forecast Hour, whether any grid point has a value of `layer`. */
export function hoursWithData(
	cells: readonly CorridorCell[],
	layer: HeatmapLayer,
): boolean[] {
	const column = COLUMNS[layer];
	const hours = cells[0]?.[column].length ?? 0;
	return Array.from({ length: hours }, (_, hour) =>
		cells.some((cell) => cell[column][hour] != null),
	);
}

/** Paints a continuous layer (wind, rain, snow) into RGBA pixels. */
export function renderField(
	grid: FieldGrid,
	values: Float32Array,
	palette: (value: number) => RGBA,
	noData: RGBA,
	out: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(
		grid.width * grid.height * 4,
	),
): Uint8ClampedArray<ArrayBuffer> {
	const { corners, fractions, coverage, cellCount } = grid;
	const pixels = grid.width * grid.height;
	const nodes = withGhosts(grid, values);
	// The hot loop: inlined bilinear over the corners that have a value.
	for (let p = 0; p < pixels; p += 1) {
		if (coverage[p] === 0) {
			out[p * 4 + 3] = 0;
			continue;
		}
		const fi = fractions[p * 2];
		const fj = fractions[p * 2 + 1];
		let sum = 0;
		let weight = 0;
		let present = 0; // grid points (not ghosts) around the pixel
		let known = 0; // …of which have a forecast
		for (let k = 0; k < 4; k += 1) {
			const cell = corners[p * 4 + k];
			if (cell < 0) continue;
			const w = (k < 2 ? 1 - fi : fi) * (k % 2 === 0 ? 1 - fj : fj);
			const v = nodes[cell];
			if (cell < cellCount) present += w;
			if (Number.isNaN(v)) continue; // Unknown
			if (cell < cellCount) known += w;
			sum += v * w;
			weight += w;
		}
		const share = present > 0 ? known / present : 1;
		if (weight === 0 || share < 0.5) {
			paintColour(out, p, noData, present > 0 ? coverage[p] : 0);
			continue;
		}
		const colour = palette(sum / weight);
		paintColour(out, p, towardsNoData(colour, noData, share), coverage[p]);
	}
	return out;
}

/** Paints Risk Levels (0…4) as smooth-edged classes; see the module notes. */
export function renderLevels(
	grid: FieldGrid,
	levels: Float32Array,
	palette: (value: number) => RGBA,
	noData: RGBA,
	out: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(
		grid.width * grid.height * 4,
	),
): Uint8ClampedArray<ArrayBuffer> {
	const { corners, fractions, coverage, cellCount } = grid;
	const colours = [0, 1, 2, 3, 4].map((level) => palette(level));
	// atLeast[L]: weight of the known grid points at level L or worse.
	const atLeast = new Float32Array(6);
	for (let p = 0; p < grid.width * grid.height; p += 1) {
		if (coverage[p] === 0) {
			out[p * 4 + 3] = 0;
			continue;
		}
		// Eased fractions round an isolated point's blob to a disc.
		const fi = ease(fractions[p * 2]);
		const fj = ease(fractions[p * 2 + 1]);
		atLeast.fill(0);
		let present = 0;
		for (let k = 0; k < 4; k += 1) {
			const cell = corners[p * 4 + k];
			if (cell < 0 || cell >= cellCount) continue;
			const w = (k < 2 ? 1 - fi : fi) * (k % 2 === 0 ? 1 - fj : fj);
			present += w;
			const level = levels[cell];
			if (Number.isNaN(level)) continue;
			// A level blended between hours counts partly towards the next.
			for (let l = 0; l <= 4; l += 1)
				atLeast[l] += w * clamp(level - l + 1, 0, 1);
		}
		const known = atLeast[0];
		const share = present > 0 ? known / present : 0;
		if (share < 0.5) {
			paintColour(out, p, noData, present > 0 ? coverage[p] : 0);
			continue;
		}
		let level = 0;
		while (level < 4 && atLeast[level + 1] >= known / 2) level += 1;
		// Near a boundary, blend halfway towards the class across it.
		const above = level < 4 ? 0.5 - atLeast[level + 1] / known : 1;
		const below = level > 0 ? atLeast[level] / known - 0.5 : 1;
		let colour = colours[level];
		if (above < EDGE)
			colour = mixRGBA(colour, colours[level + 1], edgeBlend(above));
		else if (below < EDGE)
			colour = mixRGBA(colour, colours[level - 1], edgeBlend(below));
		paintColour(out, p, towardsNoData(colour, noData, share), coverage[p]);
	}
	return out;
}

export function renderLayer(
	grid: FieldGrid,
	layer: HeatmapLayer,
	values: Float32Array,
	palette: (value: number) => RGBA,
	noData: RGBA,
	out?: Uint8ClampedArray<ArrayBuffer>,
): Uint8ClampedArray<ArrayBuffer> {
	return layer === "risk"
		? renderLevels(grid, values, palette, noData, out)
		: renderField(grid, values, palette, noData, out);
}

/** How far to blend towards the far side of a boundary `margin` away. */
function edgeBlend(margin: number): number {
	return 0.5 * (1 - margin / EDGE);
}

/** Near the edge of no data (a known `share` just over half), blend towards it. */
function towardsNoData(colour: RGBA, noData: RGBA, share: number): RGBA {
	const margin = share - 0.5;
	return margin < EDGE ? mixRGBA(colour, noData, edgeBlend(margin)) : colour;
}

function ease(t: number): number {
	return t * t * (3 - 2 * t);
}

function paintColour(
	out: Uint8ClampedArray,
	p: number,
	[r, g, b, a]: RGBA,
	coverage: number,
) {
	const o = p * 4;
	out[o] = r;
	out[o + 1] = g;
	out[o + 2] = b;
	out[o + 3] = a * coverage;
}

/** Bilinear interpolation over the corners present; NaN when none has a value. */
function bilinear(
	values: Float32Array,
	[c00, c01, c10, c11]: readonly number[],
	fi: number,
	fj: number,
): number {
	let sum = 0;
	let weight = 0;
	const add = (cell: number, w: number) => {
		if (cell < 0 || w === 0) return;
		const v = values[cell];
		if (Number.isNaN(v)) return;
		sum += v * w;
		weight += w;
	};
	add(c00, (1 - fi) * (1 - fj));
	add(c01, (1 - fi) * fj);
	add(c10, fi * (1 - fj));
	add(c11, fi * fj);
	return weight === 0 ? Number.NaN : sum / weight;
}

/** Cell values followed by each ghost point's weighted average of its neighbours. */
function withGhosts(grid: FieldGrid, values: Float32Array): Float32Array {
	const { nodeValues, ghostStart, ghostCells, ghostWeights } = grid;
	const cellCount = nodeValues.length - (ghostStart.length - 1);
	nodeValues.set(values.subarray(0, cellCount));
	for (let g = 0; g < ghostStart.length - 1; g += 1) {
		let sum = 0;
		let weight = 0;
		for (let k = ghostStart[g]; k < ghostStart[g + 1]; k += 1) {
			const v = values[ghostCells[k]];
			if (Number.isNaN(v)) continue;
			sum += v * ghostWeights[k];
			weight += ghostWeights[k];
		}
		nodeValues[cellCount + g] = weight === 0 ? Number.NaN : sum / weight;
	}
	return nodeValues;
}

/** Distance, in cells, from a lattice position to the nearest grid point (∞ if over 1.5). */
function nearestCellDistance(
	cellAt: (i: number, j: number) => number,
	gi: number,
	gj: number,
): number {
	const ri = Math.round(gi);
	const rj = Math.round(gj);
	let nearest = Number.POSITIVE_INFINITY;
	for (let i = ri - 1; i <= ri + 1; i += 1) {
		for (let j = rj - 1; j <= rj + 1; j += 1) {
			if (cellAt(i, j) < 0) continue;
			nearest = Math.min(nearest, Math.hypot(gi - i, gj - j));
		}
	}
	return nearest;
}

/** Kernel weight at a cell centre with every neighbour present. */
function kernelTotal(): number {
	let total = 0;
	const r = Math.floor(RADIUS);
	for (let i = -r; i <= r; i += 1) {
		for (let j = -r; j <= r; j += 1) {
			const d2 = i * i + j * j;
			if (d2 <= RADIUS * RADIUS) total += Math.exp(-d2 / (2 * SIGMA * SIGMA));
		}
	}
	return total;
}

function key(i: number, j: number): string {
	return `${i},${j}`;
}

/** Web Mercator y, in degree-like units (equal to longitude degrees at the equator). */
function mercatorY(lat: number): number {
	const phi = (lat * Math.PI) / 180;
	return (Math.log(Math.tan(Math.PI / 4 + phi / 2)) * 180) / Math.PI;
}

function latitudeOf(y: number): number {
	return (Math.atan(Math.sinh((y * Math.PI) / 180)) * 180) / Math.PI;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
	return t * t * (3 - 2 * t);
}

function clamp(value: number, low: number, high: number): number {
	return Math.min(high, Math.max(low, value));
}
