import type { Map as MapLibreMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeMap } from "@/test/fake-map";
import { FALLBACK_STYLES, watchBasemap, withoutSourceCredits } from "./basemap";

let map: FakeMap;
const asMap = () => map as unknown as MapLibreMap;

beforeEach(() => {
	vi.useFakeTimers();
	map = new FakeMap();
});
afterEach(() => vi.useRealTimers());

describe("watchBasemap", () => {
	it("gives up on a style that fails to load", () => {
		const onFail = vi.fn();
		watchBasemap(asMap(), onFail, 8000);
		map.fire("error", undefined, { error: new Error("Failed to fetch") });
		expect(onFail).toHaveBeenCalledOnce();
	});

	it("gives up on a style that hasn't loaded in time", () => {
		const onFail = vi.fn();
		watchBasemap(asMap(), onFail, 8000);
		vi.advanceTimersByTime(7999);
		expect(onFail).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(onFail).toHaveBeenCalledOnce();
	});

	it("keeps a style that loaded, whatever fails after (a tile, say)", () => {
		const onFail = vi.fn();
		watchBasemap(asMap(), onFail, 8000);
		map.fire("style.load", undefined);
		map.fire("error", undefined, { error: new Error("tile") });
		vi.advanceTimersByTime(10_000);
		expect(onFail).not.toHaveBeenCalled();
	});

	it("stops watching when told to", () => {
		const onFail = vi.fn();
		const stop = watchBasemap(asMap(), onFail, 8000);
		stop();
		map.fire("error", undefined, { error: new Error("late") });
		vi.advanceTimersByTime(10_000);
		expect(onFail).not.toHaveBeenCalled();
	});
});

describe("FALLBACK_STYLES", () => {
	it("are plain themed backgrounds that need no network", () => {
		for (const style of Object.values(FALLBACK_STYLES)) {
			expect(style.sources).toEqual({});
			expect(style.glyphs).toBeUndefined();
			expect(style.sprite).toBeUndefined();
			expect(style.layers.map((layer) => layer.type)).toEqual(["background"]);
		}
	});
});

describe("withoutSourceCredits", () => {
	it("blanks each source's own credit, which the map's control already carries", () => {
		const style = withoutSourceCredits(undefined, {
			version: 8,
			sources: {
				openmaptiles: {
					type: "vector",
					url: "https://tiles.openfreemap.org/planet",
				},
				ne2_shaded: {
					type: "raster",
					tiles: ["https://tiles.openfreemap.org/ne2sr/{z}/{x}/{y}.png"],
					attribution: "Natural Earth",
				},
			},
			layers: [],
		});

		expect(style.sources).toEqual({
			openmaptiles: {
				type: "vector",
				url: "https://tiles.openfreemap.org/planet",
				attribution: "",
			},
			ne2_shaded: {
				type: "raster",
				tiles: ["https://tiles.openfreemap.org/ne2sr/{z}/{x}/{y}.png"],
				attribution: "",
			},
		});
		expect(style.layers).toEqual([]);
	});
});
