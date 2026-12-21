import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
});
