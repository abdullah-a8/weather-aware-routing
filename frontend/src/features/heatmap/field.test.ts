import { describe, expect, it } from "vitest";
import type { Corridor, CorridorCell } from "@/api/types";
import wyoming from "@/test/fixtures/wyoming-high-wind.corridor.json";
import {
	buildFieldGrid,
	cellValuesAt,
	renderField,
	renderLevels,
} from "./field";
import { bandPalette } from "./scales";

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
	grid: ReturnType<typeof buildFieldGrid>,
	pixels: Uint8ClampedArray,
	lng: number,
	lat: number,
) {
	const [x, y] = grid.pixelOf(lng, lat);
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

	it("treats a value missing at either hour as Unknown (NaN)", () => {
		const cells = [cell(40, -105, [10, null, 50])];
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
		const middle = grid.rowLatitude(Math.floor(grid.height / 2));
		expect(middle).toBeGreaterThan((south + north) / 2);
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
		);
		const [, , , alpha] = pixelAt(grid, pixels, grid.bounds[0] + 0.01, 40);
		expect(alpha).toBe(0);
	});

	it("interpolates smoothly between neighbouring cells", () => {
		const cells = [
			...block([20]).filter((c) => c.lng < -105),
			...block([60]).filter((c) => c.lng >= -105),
		];
		const grid = buildFieldGrid(cells, 0.5);
		const values = cellValuesAt(cells, "wind", 0);
		// Sample the field itself (before colouring) across the boundary.
		const west = grid.sample(values, -105.5, 40);
		const middle = grid.sample(values, -105.25, 40);
		const east = grid.sample(values, -105, 40);
		expect(west).toBeLessThan(middle);
		expect(middle).toBeLessThan(east);
		expect(middle).toBeGreaterThan(30);
		expect(middle).toBeLessThan(50);
	});

	it("leaves Unknown cells out, and paints nothing where all are Unknown", () => {
		const cells = block([null]);
		const grid = buildFieldGrid(cells, 0.5);
		const pixels = renderField(
			grid,
			cellValuesAt(cells, "wind", 0),
			bandPalette("wind", theme),
		);
		expect(pixelAt(grid, pixels, -105, 40)[3]).toBe(0);
	});

	it("renders the recorded Wyoming Corridor quickly enough to scrub", () => {
		const corridor = wyoming as unknown as Corridor;
		const grid = buildFieldGrid(corridor.cells, corridor.step_deg);
		const palette = bandPalette("wind", theme);
		const pixels = new Uint8ClampedArray(grid.width * grid.height * 4);
		const started = performance.now();
		for (let hour = 0; hour <= 48; hour += 0.5) {
			renderField(
				grid,
				cellValuesAt(corridor.cells, "wind", hour),
				palette,
				pixels,
			);
		}
		const perFrame = (performance.now() - started) / 97;
		expect(perFrame).toBeLessThan(8);
	});

	it("keeps an isolated No Travel point visible among Low ones", () => {
		const cells = block([0]).map((c) =>
			c.lat === 40 && c.lng === -105 ? { ...c, level: [4] } : c,
		);
		const grid = buildFieldGrid(cells, 0.5);
		const palette = bandPalette("risk", theme);
		const pixels = renderLevels(grid, cellValuesAt(cells, "risk", 0), palette);
		const nearestLevel = (rgba: number[]) =>
			[0, 1, 2, 3, 4].reduce((best, level) =>
				distance(rgba, palette(level)) < distance(rgba, palette(best))
					? level
					: best,
			);
		expect(nearestLevel(pixelAt(grid, pixels, -105, 40))).toBe(4);
		expect(pixelAt(grid, pixels, -104, 40)).toEqual([...palette(0)]);
	});
});

function distance(a: readonly number[], b: readonly number[]): number {
	return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
