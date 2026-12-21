import { describe, expect, it } from "vitest";
import type { Corridor, CorridorCell } from "@/api/types";
import wyoming from "@/test/fixtures/wyoming-high-wind.corridor.json";
import { buildFieldGrid, cellValuesAt, pixelOf, renderLayer } from "./field";
import { blendFrames, createFrameCache } from "./frames";
import { bandPalette, noDataColour } from "./scales";

const corridor = wyoming as unknown as Corridor;
const grid = buildFieldGrid(corridor.cells, corridor.step_deg);
const size = grid.width * grid.height * 4;

function rendered(layer: "risk" | "wind", hour: number) {
	return renderLayer(
		grid,
		layer,
		cellValuesAt(corridor.cells, layer, hour),
		bandPalette(layer, "dark"),
		noDataColour("dark"),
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

describe("a Forecast Hour whose next hour is missing", () => {
	/** A 5 × 5 block 0.5° apart around (40, -105): 50 mph and No Travel at 0 h, nothing at 1 h. */
	const cells: CorridorCell[] = [];
	for (let i = -2; i <= 2; i += 1) {
		for (let j = -2; j <= 2; j += 1) {
			cells.push({
				lat: 40 + i / 2,
				lng: -105 + j / 2,
				wind_mph: [50, null],
				gust_mph: [60, null],
				rain_in_per_h: [0.6, null],
				snow_in_per_h: [2.5, null],
				level: [4, null],
			});
		}
	}
	const block = buildFieldGrid(cells, 0.5);
	const cache = createFrameCache(block, cells, 1, "dark");
	const pixel = (layer: "risk" | "wind" | "rain" | "snow") => {
		const out = new Uint8ClampedArray(block.width * block.height * 4);
		cache.paint(layer, 0, out);
		const [x, y] = pixelOf(block, -105, 40);
		const i = (y * block.width + x) * 4;
		return [...out.slice(i, i + 4)];
	};

	it("still paints that hour in its own colours", () => {
		// No Travel, dark theme: #b334ad at 46%.
		expect(pixel("risk")).toEqual([179, 52, 173, 117]);
		// 50 mph is in the Severe wind band: #2c5aa8 at 62%.
		expect(pixel("wind")).toEqual([44, 90, 168, 158]);
		// 0.6 in/hr is in the Severe rain band: #0f7a45 at 64%.
		expect(pixel("rain")).toEqual([15, 122, 69, 163]);
		// 2.5 in/hr is in the Severe snow band: #7a6cc2 at 64%.
		expect(pixel("snow")).toEqual([122, 108, 194, 163]);
	});
});
