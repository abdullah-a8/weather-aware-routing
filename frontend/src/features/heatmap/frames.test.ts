import { describe, expect, it } from "vitest";
import type { Corridor } from "@/api/types";
import wyoming from "@/test/fixtures/wyoming-high-wind.corridor.json";
import { buildFieldGrid, cellValuesAt, renderLayer } from "./field";
import { blendFrames, createFrameCache } from "./frames";
import { bandPalette } from "./scales";

const corridor = wyoming as unknown as Corridor;
const grid = buildFieldGrid(corridor.cells, corridor.step_deg);
const size = grid.width * grid.height * 4;

function rendered(layer: "risk" | "wind", hour: number) {
	return renderLayer(
		grid,
		layer,
		cellValuesAt(corridor.cells, layer, hour),
		bandPalette(layer, "dark"),
	);
}

describe("blendFrames", () => {
	it("fades one frame into the next, channel by channel", () => {
		const out = new Uint8ClampedArray(4);
		blendFrames(
			Uint8ClampedArray.of(0, 100, 200, 255),
			Uint8ClampedArray.of(100, 100, 0, 55),
			0.25,
			out,
		);
		expect([...out]).toEqual([25, 100, 150, 205]);
	});
});

describe("createFrameCache", () => {
	it("paints a whole Forecast Hour exactly as rendering it would", () => {
		const cache = createFrameCache(grid, corridor.cells, 48, "dark");
		const out = new Uint8ClampedArray(size);
		cache.paint("wind", 13, out);
		expect(out).toEqual(rendered("wind", 13));
	});

	it("cross-fades the two hours around a moment between them", () => {
		const cache = createFrameCache(grid, corridor.cells, 48, "dark");
		const out = new Uint8ClampedArray(size);
		cache.paint("risk", 13.5, out);
		const expected = new Uint8ClampedArray(size);
		blendFrames(rendered("risk", 13), rendered("risk", 14), 0.5, expected);
		expect(out).toEqual(expected);
	});

	it("keeps to the 0–48 h range", () => {
		const cache = createFrameCache(grid, corridor.cells, 48, "dark");
		const out = new Uint8ClampedArray(size);
		cache.paint("wind", 60, out);
		expect(out).toEqual(rendered("wind", 48));
	});

	it("warms every hour ahead of time, a slice at a time", () => {
		const cache = createFrameCache(grid, corridor.cells, 48, "dark");
		let budget = 10;
		expect(cache.warm("wind", () => budget-- > 0)).toBe(false);
		expect(cache.warm("wind", () => true)).toBe(true);
	});
});
