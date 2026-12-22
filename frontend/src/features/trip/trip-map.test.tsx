import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	MapSheetContext,
	type SheetSnap,
	TopBarContext,
} from "@/components/map-sheet";
import { FakeMap } from "@/test/fake-map";
import { TripMap } from "./trip-map";

const context = vi.hoisted(() => ({
	value: null as unknown as Record<string, unknown>,
}));
vi.mock("@/components/ui/map", async () => ({
	...(await import("@/test/map-mock")),
	useMap: () => context.value,
}));

const DENVER = { label: "Denver, CO", lat: 39.74, lng: -104.99 };
const SLC = { label: "Salt Lake City, UT", lat: 40.76, lng: -111.89 };
let map: FakeMap;

beforeEach(() => {
	map = new FakeMap();
	context.value = { map, isLoaded: true, resolvedTheme: "dark" };
	vi.stubGlobal(
		"matchMedia",
		vi.fn(() => ({ matches: false })),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("TripMap", () => {
	it("frames the Origin and Destination in the map left beside the floating panel", () => {
		map.floatOver({ panelRight: 396 });
		render(<TripMap origin={DENVER} destination={SLC} />);

		expect(map.fitBounds).toHaveBeenCalledWith(
			[
				[-111.89, 39.74],
				[-104.99, 40.76],
			],
			expect.objectContaining({
				padding: { top: 80, right: 104, bottom: 80, left: 476 },
			}),
		);
	});

	it("frames the Origin and Destination under the top bar, with the whole width to itself", () => {
		map.floatOver({ topBarBottom: 68 });
		render(<TripMap origin={DENVER} destination={SLC} />);

		expect(map.fitBounds).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				padding: { top: 148, right: 104, bottom: 80, left: 80 },
			}),
		);
	});

	it("frames them again when the trip card becomes the top bar, which would cover a pin near the top", () => {
		map.floatOver({ panelRight: 396 });
		const at = (topBar: boolean) => (
			<TopBarContext value={topBar}>
				<TripMap origin={DENVER} destination={SLC} />
			</TopBarContext>
		);
		const { rerender } = render(at(false));
		expect(map.fitBounds).toHaveBeenCalledTimes(1);

		map.floatOver({ topBarBottom: 68 });
		rerender(at(true));

		expect(map.fitBounds).toHaveBeenCalledTimes(2);
		expect(map.fitBounds).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({
				padding: { top: 148, right: 104, bottom: 80, left: 80 },
			}),
		);
	});

	describe("when errors grow the top bar", () => {
		let resized: () => void;

		beforeEach(() => {
			vi.useFakeTimers();
			vi.stubGlobal(
				"ResizeObserver",
				class {
					constructor(callback: () => void) {
						resized = callback;
					}
					observe() {}
					disconnect() {}
				},
			);
			map.floatOver({ topBarBottom: 68 });
			render(<TripMap origin={DENVER} destination={SLC} />);
			map.fire("moveend", undefined);
			expect(map.fitBounds).toHaveBeenCalledTimes(1);
		});
		afterEach(() => {
			vi.useRealTimers();
		});

		/** Grows the bar to 136 px, with both labels' tops at `labelTop`. */
		function growOver(labelTop: number) {
			vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
				new DOMRect(500, labelTop, 70, 22),
			);
			map.floatOver({ topBarBottom: 136 });
			resized();
			vi.advanceTimersByTime(200);
		}

		it("frames the places again under it once it covers one", () => {
			growOver(110);

			expect(map.fitBounds).toHaveBeenCalledTimes(2);
			expect(map.fitBounds).toHaveBeenLastCalledWith(
				expect.anything(),
				expect.objectContaining({
					padding: { top: 216, right: 104, bottom: 80, left: 80 },
				}),
			);
		});

		it("leaves the map alone while both places stay in view", () => {
			growOver(140);

			expect(map.fitBounds).toHaveBeenCalledTimes(1);
		});

		it("leaves the map where the driver moved it", () => {
			map.center = { lng: -98, lat: 41 };
			growOver(110);

			expect(map.fitBounds).toHaveBeenCalledTimes(1);
		});

		it("leaves the map as the driver turned it", () => {
			map.bearing = 137.8;
			growOver(110);

			expect(map.fitBounds).toHaveBeenCalledTimes(1);
		});
	});

	it("frames the first place chosen without leaving its room on the camera, which framing both would add to until no map is left to fit them in", () => {
		map.floatOver({ panelRight: 396 });
		const padding = { top: 80, right: 104, bottom: 80, left: 476 };
		const { rerender } = render(<TripMap origin={DENVER} destination={null} />);
		expect(map.fitBounds).toHaveBeenLastCalledWith(
			[
				[-104.99, 39.74],
				[-104.99, 39.74],
			],
			expect.objectContaining({ padding, maxZoom: 6 }),
		);

		rerender(<TripMap origin={DENVER} destination={SLC} />);

		expect(map.fitBounds).toHaveBeenLastCalledWith(
			[
				[-111.89, 39.74],
				[-104.99, 40.76],
			],
			expect.objectContaining({ padding }),
		);
		// MapLibre keeps the padding easeTo is given.
		expect(map.easeTo).not.toHaveBeenCalled();
	});

	it("on a phone, frames the Origin and Destination in the map left above the sheet", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		// The planner's 312 px sheet: 720 px tall, translated down 408 px.
		map.sheetOver({ height: 720, offset: 408 });
		render(<TripMap origin={DENVER} destination={SLC} />);

		expect(map.fitBounds).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				padding: { top: 56, right: 48, bottom: 324, left: 48 },
			}),
		);
	});

	it("on a phone, waits for a sheet raised to full height to come down before framing a place chosen in it", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		const at = (sheet: SheetSnap, origin: typeof DENVER | null) => (
			<MapSheetContext value={sheet}>
				<TripMap origin={origin} destination={SLC} />
			</MapSheetContext>
		);
		map.sheetOver({ height: 720, offset: 408 });
		const { rerender } = render(at("half", null));
		expect(map.fitBounds).toHaveBeenCalledTimes(1);

		map.sheetOver({ height: 720, offset: 0 });
		rerender(at("full", null));
		rerender(at("full", DENVER));
		expect(map.fitBounds).toHaveBeenCalledTimes(1);

		map.sheetOver({ height: 720, offset: 552 });
		rerender(at("peek", DENVER));

		expect(map.fitBounds).toHaveBeenCalledTimes(2);
		expect(map.fitBounds).toHaveBeenLastCalledWith(
			[
				[-111.89, 39.74],
				[-104.99, 40.76],
			],
			expect.objectContaining({
				padding: { top: 56, right: 48, bottom: 180, left: 48 },
			}),
		);
	});

	it("on a phone, leaves room at each side for half the wider place label, as labels centre on their point", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		// "Salt Lake City, UT" is 126 px wide; glyphs are 16 px.
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
			function (this: HTMLElement) {
				if (this.dataset.testid === "marker-label")
					return this.textContent === "Salt Lake City, UT"
						? new DOMRect(437, 362, 126, 22)
						: new DOMRect(465, 362, 70, 22);
				if (this.closest("[data-testid=marker-label]"))
					return new DOMRect(0, 0, 0, 0);
				return new DOMRect(492, 392, 16, 16);
			},
		);
		map.sheetOver({ height: 720, offset: 408 });
		render(<TripMap origin={DENVER} destination={SLC} />);

		// Half of 126, and 8 px to spare.
		expect(map.fitBounds).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				padding: { top: 56, right: 71, bottom: 324, left: 71 },
			}),
		);
	});

	it("before any place is chosen, shows the lower 48 as large as the map beside the panel allows", () => {
		map.floatOver({ panelRight: 364 });
		render(<TripMap origin={null} destination={null} />);

		expect(map.fitBounds).toHaveBeenCalledWith(
			[
				[-124.8, 24.5],
				[-66.9, 49.4],
			],
			expect.objectContaining({
				padding: { top: 24, right: 56, bottom: 24, left: 388 },
			}),
		);
	});

	it("keeps the basemap's own labels out from under a place's label, by holding its box in the map's label placement", () => {
		// On screen, the place's point at (500, 400): its glyph centred on
		// it, its label 100 × 22 px above.
		map.projected = { x: 500, y: 400 };
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
			function (this: HTMLElement) {
				if (this.dataset.testid === "marker-label")
					return new DOMRect(450, 362, 100, 22);
				if (this.closest("[data-testid=marker-label]"))
					return new DOMRect(0, 0, 0, 0);
				return new DOMRect(492, 392, 16, 16);
			},
		);
		const { rerender } = render(<TripMap origin={DENVER} destination={null} />);
		expect(screen.getByTestId("marker-label")).toHaveTextContent("Denver, CO");

		// Placed after the basemap's labels, so it wins any overlap with them.
		const room = map.layers.at(-1);
		expect(map.layerIds().indexOf("place-labels")).toBeLessThan(
			map.layers.length - 1,
		);
		expect(room).toMatchObject({
			type: "symbol",
			layout: {
				"icon-anchor": "top-left",
				"icon-offset": [-50, -38],
				"icon-allow-overlap": true,
				"icon-ignore-placement": false,
			},
			paint: { "icon-opacity": 0 },
		});
		const image = (room?.layout as Record<string, unknown>)["icon-image"];
		expect(map.addImage).toHaveBeenCalledWith(
			image,
			expect.objectContaining({ width: 100, height: 46 }),
		);
		expect(map.getSource(room?.source as string)?.data).toMatchObject({
			geometry: { type: "Point", coordinates: [-104.99, 39.74] },
		});

		rerender(<TripMap origin={null} destination={null} />);
		expect(map.getLayer(room?.id as string)).toBeUndefined();
		expect(map.getSource(room?.source as string)).toBeUndefined();
		expect(map.removeImage).toHaveBeenCalledWith(image);
	});

	it("adds nothing for a place's label over a basemap without labels (the fallback)", () => {
		map.layers = [{ id: "background", type: "background" }];
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
			new DOMRect(450, 362, 100, 22),
		);
		render(<TripMap origin={DENVER} destination={SLC} />);

		expect(map.layerIds()).toEqual(["background"]);
		expect(map.addImage).not.toHaveBeenCalled();
	});
});
