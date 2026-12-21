import { describe, expect, it } from "vitest";
import type { CorridorCell } from "@/api/types";
import {
	buildFieldGrid,
	cellValuesAt,
	type FieldGrid,
	fieldGridBuffers,
	hoursWithData,
	pixelOf,
	renderField,
	renderLevels,
	rowLatitude,
} from "./field";
import { bandPalette, noDataColour } from "./scales";

function cell(lat: number, lng: number, wind: (number | null)[]): CorridorCell {
	return {
		lat,
		lng,
		wind_mph: wind,
		gust_mph: wind,
		rain_in_per_h: wind.map(() => 0),
		snow_in_per_h: wind.map(() => 0),
		level: wind.map((w) => (w === null ? null : w >= 45 ? 3 : 0)),
	};
}

/** A 5 × 5 block of cells 0.5° apart around (40, -105). */
function block(wind: (number | null)[]): CorridorCell[] {
	const cells: CorridorCell[] = [];
	for (let i = -2; i <= 2; i += 1) {
		for (let j = -2; j <= 2; j += 1)
			cells.push(cell(40 + i / 2, -105 + j / 2, wind));
	}
	return cells;
}

function pixelAt(
	grid: FieldGrid,
	pixels: Uint8ClampedArray,
	lng: number,
	lat: number,
) {
	const [x, y] = pixelOf(grid, lng, lat);
	const i = (y * grid.width + x) * 4;
	return [...pixels.slice(i, i + 4)];
}

describe("cellValuesAt", () => {
	it("reads a layer's values at a whole Forecast Hour", () => {
		const cells = [cell(40, -105, [10, 30, 50])];
		expect([...cellValuesAt(cells, "wind", 1)]).toEqual([30]);
		expect([...cellValuesAt(cells, "risk", 2)]).toEqual([3]);
	});

	it("blends the two hours either side of a moment between them", () => {
		const cells = [cell(40, -105, [10, 30, 50])];
		expect([...cellValuesAt(cells, "wind", 1.25)]).toEqual([35]);
	});

	it("reads a whole Forecast Hour alone, whatever the next hour holds", () => {
		const cells = [cell(40, -105, [40, null])];
		expect([...cellValuesAt(cells, "wind", 0)]).toEqual([40]);
		expect([...cellValuesAt(cells, "risk", 0)]).toEqual([0]);
		expect([...cellValuesAt(cells, "rain", 0)]).toEqual([0]);
		expect([...cellValuesAt(cells, "snow", 0)]).toEqual([0]);
	});

	it("uses the hour that has a value when the other one is missing", () => {
		expect([
			...cellValuesAt([cell(40, -105, [10, null])], "wind", 0.5),
		]).toEqual([10]);
		expect([
			...cellValuesAt([cell(40, -105, [null, 30])], "wind", 0.5),
		]).toEqual([30]);
	});

	it("is Unknown (NaN) only when both hours are missing", () => {
		const cells = [cell(40, -105, [null, null])];
		expect(Number.isNaN(cellValuesAt(cells, "wind", 0.5)[0])).toBe(true);
	});
});

describe("buildFieldGrid", () => {
	it("frames the cells with a margin, in Web Mercator rows", () => {
		const grid = buildFieldGrid(block([0]), 0.5);
		const [west, south, east, north] = grid.bounds;
		expect(west).toBeLessThan(-106);
		expect(east).toBeGreaterThan(-104);
		expect(south).toBeLessThan(39);
		expect(north).toBeGreaterThan(41);
		// Mercator stretches rows towards the pole: the middle row is north of the mean latitude.
		const middle = rowLatitude(grid, Math.floor(grid.height / 2));
		expect(middle).toBeGreaterThan((south + north) / 2);
	});

	it("is plain data a Web Worker can hand over without copying", () => {
		const grid = buildFieldGrid(block([0]), 0.5);
		const buffers = fieldGridBuffers(grid);
		const { port1, port2 } = new MessageChannel();
		try {
			expect(() => port1.postMessage(grid, buffers)).not.toThrow();
			// Handed over: the sender's arrays are detached.
			expect(grid.coverage.byteLength).toBe(0);
		} finally {
			port1.close();
			port2.close();
		}
	});

	it("honours the Corridor's grid step", () => {
		// A 5 × 5 block 1° apart, as the API sends for very long trips.
		const cells: CorridorCell[] = [];
		for (let i = -2; i <= 2; i += 1) {
			for (let j = -2; j <= 2; j += 1) cells.push(cell(40 + i, -105 + j, [50]));
		}
		const grid = buildFieldGrid(cells, 1);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", "dark"),
			noDataColour("dark"),
		);
		const severe = [...bandPalette("wind", "dark")(50)];
		expect(pixelAt(grid, pixels, -105, 40)).toEqual(severe);
		expect(pixelAt(grid, pixels, -104.5, 40.5)).toEqual(severe);
		expect(grid.bounds[0]).toBeLessThan(-108);
	});
});

describe("renderField", () => {
	const theme = "dark";

	it("paints a uniform field in the colour of its value inside the Corridor", () => {
		const cells = block([50]);
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", theme),
			noDataColour(theme),
		);
		expect(pixelAt(grid, pixels, -105, 40)).toEqual([
			...bandPalette("wind", theme)(50),
		]);
	});

	it("fades to transparent beyond the outermost cells", () => {
		const cells = block([50]);
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", theme),
			noDataColour(theme),
		);
		const [, , , alpha] = pixelAt(grid, pixels, grid.bounds[0] + 0.01, 40);
		expect(alpha).toBe(0);
	});

	it("interpolates smoothly between neighbouring cells", () => {
		const cells = [
			...block([30]).filter((c) => c.lng < -105),
			...block([50]).filter((c) => c.lng >= -105),
		];
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", theme),
			noDataColour(theme),
		);
		const colour = (mph: number) => [...bandPalette("wind", theme)(mph)];
		expect(pixelAt(grid, pixels, -105.5, 40)).toEqual(colour(30));
		// Halfway, the field is about 40 mph: the High band.
		expect(pixelAt(grid, pixels, -105.25, 40)).toEqual(colour(40));
		expect(pixelAt(grid, pixels, -105, 40)).toEqual(colour(50));
	});

	it("paints Unknown cells as no data, never in a wind colour", () => {
		const cells = block([30]).map((c) =>
			c.lat === 40 && c.lng === -105 ? { ...c, wind_mph: [null] } : c,
		);
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", theme),
			noDataColour(theme),
		);
		// The Unknown grey of the dark theme, #5c5e60, at 40%.
		expect(pixelAt(grid, pixels, -105, 40)).toEqual([92, 94, 96, 102]);
		expect(pixelAt(grid, pixels, -104.9, 40.1)).toEqual([92, 94, 96, 102]);
		expect(pixelAt(grid, pixels, -104.5, 40)).toEqual([
			...bandPalette("wind", theme)(30),
		]);
	});

	it("keeps an isolated No Travel point visible among Low ones", () => {
		const cells = block([0]).map((c) =>
			c.lat === 40 && c.lng === -105 ? { ...c, level: [4] } : c,
		);
		const grid = buildFieldGrid(cells, 0.5);
		const palette = bandPalette("risk", theme);
		const pixels = renderLevels(
			grid,
			cellValuesAt(cells, "risk", 0),
			palette,
			noDataColour(theme),
		);
		expect(nearestLevel(pixelAt(grid, pixels, -105, 40))).toBe(4);
		expect(pixelAt(grid, pixels, -104, 40)).toEqual([...palette(0)]);
	});
});

describe("renderLevels", () => {
	const theme = "dark";
	const palette = bandPalette("risk", theme);

	/** A 5 × 5 block at `around`, with `centre` at (40, -105). */
	function levelsAround(around: number, centre: number | null) {
		const cells = block([0]).map((c) => ({
			...c,
			level: [c.lat === 40 && c.lng === -105 ? centre : around],
		}));
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderLevels(
			grid,
			cellValuesAt(cells, "risk", 0),
			palette,
			noDataColour(theme),
		);
		return (lng: number, lat: number) => pixelAt(grid, pixels, lng, lat);
	}

	/** Around the centre, a fifth of a cell out (0.1°), in eight directions. */
	const footprint = [
		[0.1, 0],
		[-0.1, 0],
		[0, 0.1],
		[0, -0.1],
		[0.07, 0.07],
		[-0.07, 0.07],
		[0.07, -0.07],
		[-0.07, -0.07],
	];

	it("keeps a No Travel point among Severe ones No Travel, at it and around it", () => {
		const at = levelsAround(3, 4);
		// No Travel, dark theme: #b334ad at 46%.
		expect(at(-105, 40)).toEqual([179, 52, 173, 117]);
		for (const [dx, dy] of footprint)
			expect(at(-105 + dx, 40 + dy)).toEqual([179, 52, 173, 117]);
		expect(at(-104.5, 40)).toEqual([...palette(3)]);
	});

	it("keeps a Low point among No Travel ones Low", () => {
		const at = levelsAround(4, 0);
		for (const [dx, dy] of [[0, 0], ...footprint])
			expect(at(-105 + dx, 40 + dy)).toEqual([...palette(0)]);
	});

	it("paints an Unknown point among Low ones as no data, not Low", () => {
		const at = levelsAround(0, null);
		// The Unknown grey of the dark theme, #5c5e60, at 40%.
		for (const [dx, dy] of [[0, 0], ...footprint])
			expect(at(-105 + dx, 40 + dy)).toEqual([92, 94, 96, 102]);
		expect(at(-104.5, 40)).toEqual([...palette(0)]);
	});

	it("does not invent levels between Low and No Travel", () => {
		const at = levelsAround(0, 4);
		for (let dx = 0; dx <= 0.5; dx += 0.02) {
			expect([0, 4]).toContain(nearestLevel(at(-105 + dx, 40)));
		}
	});

	it("blends a boundary only between the levels on either side of it", () => {
		for (const [around, centre] of [
			[0, 4],
			[4, 0],
			[1, 3],
		]) {
			const at = levelsAround(around, centre);
			for (let dx = 0; dx <= 0.5; dx += 0.01) {
				const rgba = at(-105 + dx, 40);
				expect(offSegment(rgba, palette(around), palette(centre))).toBeLessThan(
					2,
				);
			}
		}
	});
});

describe("a sparse Corridor", () => {
	it("paints a lone grid point at full strength, at it and around it", () => {
		const cells = [{ ...cell(40, -105, [0]), level: [4] }];
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderLevels(
			grid,
			cellValuesAt(cells, "risk", 0),
			bandPalette("risk", "dark"),
			noDataColour("dark"),
		);
		// No Travel, dark theme: #b334ad at 46%.
		expect(pixelAt(grid, pixels, -105, 40)).toEqual([179, 52, 173, 117]);
		for (const [dx, dy] of [
			[0.1, 0],
			[0, -0.1],
			[-0.07, 0.07],
		]) {
			const [r, g, b, a] = pixelAt(grid, pixels, -105 + dx, 40 + dy);
			expect([r, g, b]).toEqual([179, 52, 173]);
			expect(a).toBeGreaterThanOrEqual(110);
		}
	});

	it("paints a one-point-wide line of grid points at full strength along it", () => {
		const cells = [-106, -105.5, -105, -104.5, -104].map((lng) =>
			cell(40, lng, [50]),
		);
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", "dark"),
			noDataColour("dark"),
		);
		expect(pixelAt(grid, pixels, -105, 40)).toEqual([
			...bandPalette("wind", "dark")(50),
		]);
		expect(pixelAt(grid, pixels, -105.25, 40)).toEqual([
			...bandPalette("wind", "dark")(50),
		]);
	});
});

describe("the Corridor's edge", () => {
	it("fades along the edge evenly, not in a lobe around each grid point", () => {
		// Seven columns by four rows, 0.25° apart: a straight southern edge at 40°N.
		const cells: CorridorCell[] = [];
		for (let i = 0; i < 4; i += 1) {
			for (let j = 0; j < 7; j += 1)
				cells.push(cell(40 + i / 4, -106 + j / 4, [50]));
		}
		const grid = buildFieldGrid(cells, 0.25);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", "dark"),
			noDataColour("dark"),
		);
		const alpha = (lng: number, lat: number) =>
			pixelAt(grid, pixels, lng, lat)[3];
		// Half a cell south of the edge: below a grid point and between two.
		const below = alpha(-105.25, 39.875);
		const between = alpha(-105.125, 39.875);
		expect(Math.abs(below - between)).toBeLessThan(12);
		expect(alpha(-105.25, 40)).toBe(158); // the edge row itself at full strength
	});
});

describe("hoursWithData", () => {
	it("says which Forecast Hours of a layer have any value", () => {
		const cells = [
			cell(40, -105, [null, 20, null]),
			cell(40, -104.5, [null, null, 30]),
		];
		expect(hoursWithData(cells, "wind")).toEqual([false, true, true]);
		expect(hoursWithData(cells, "rain")).toEqual([true, true, true]);
	});
});

function nearestLevel(rgba: number[]): number {
	const palette = bandPalette("risk", "dark");
	return [0, 1, 2, 3, 4].reduce((best, level) =>
		distance(rgba, palette(level)) < distance(rgba, palette(best))
			? level
			: best,
	);
}

function distance(a: readonly number[], b: readonly number[]): number {
	return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** How far a colour lies from every blend of `a` and `b`, in RGB. */
function offSegment(
	rgba: readonly number[],
	a: readonly number[],
	b: readonly number[],
): number {
	const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const ap = [rgba[0] - a[0], rgba[1] - a[1], rgba[2] - a[2]];
	const length2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
	const t = Math.min(
		1,
		Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / length2),
	);
	return distance(rgba, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
}
