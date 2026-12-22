import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Corridor, Plan } from "@/api/types";
import {
	LowerSheetContext,
	MapSheetContext,
	type SheetSnap,
} from "@/components/map-sheet";
import { CorridorHeatmap } from "@/features/heatmap/corridor-heatmap";
import { FakeMap, FakeMarker } from "@/test/fake-map";
import wyomingCorridor from "@/test/fixtures/wyoming-high-wind.corridor.json";
import wyoming from "@/test/fixtures/wyoming-high-wind.plan.json";
import {
	createPlanViewStore,
	PlanViewProvider,
	type PlanViewStore,
} from "../plan-view-store";
import { FitToRoutes } from "./fit-to-routes";
import { LAYERS, SOURCES } from "./map-style";
import { PlanPopup } from "./plan-popup";
import { RestStopMarkers } from "./rest-stop-markers";
import { RouteLabels } from "./route-labels";
import { RouteLayers } from "./route-layers";
import { TruckMarker } from "./truck-marker";

const context = vi.hoisted(() => ({
	value: null as unknown as Record<string, unknown>,
}));
vi.mock("@/components/ui/map", async () => ({
	...(await import("@/test/map-mock")),
	useMap: () => context.value,
}));

const PLAN = wyoming as unknown as Plan;
const [I80, I70] = PLAN.routes;
let map: FakeMap;
let store: PlanViewStore;

beforeEach(() => {
	map = new FakeMap();
	store = createPlanViewStore();
	context.value = {
		map,
		mapLib: { Marker: FakeMarker },
		isLoaded: true,
		isGlobe: false,
		resolvedTheme: "dark",
	};
	vi.stubGlobal(
		"matchMedia",
		vi.fn(() => ({ matches: false })),
	);
	// Frames run synchronously so map updates can be asserted directly.
	vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
		run(0);
		return 0;
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

function withStore(children: ReactNode) {
	return <PlanViewProvider store={store}>{children}</PlanViewProvider>;
}

describe("RouteLayers", () => {
	it("stacks the Routes under the basemap's labels and the Checkpoints on top", () => {
		render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);

		expect(map.layerIds()).toEqual([
			"water",
			"roads",
			LAYERS.otherRoutes,
			LAYERS.otherRoutesHit,
			LAYERS.selectedCasing,
			LAYERS.selectedLine,
			"place-labels",
			LAYERS.checkpoints,
		]);
	});

	it.each([
		[
			"OpenFreeMap's dark style, with symbols among its roads",
			[
				["water", "fill"],
				["water_name", "symbol"],
				["highway_motorway_inner", "line"],
				["road_oneway", "symbol"],
				["highway_motorway_subtle", "line"],
				["highway_name_motorway", "symbol"],
				["boundary_state", "line"],
				["place_city", "symbol"],
			],
			"boundary_state",
			"place_city",
		],
		[
			"OpenFreeMap's positron style",
			[
				["water", "fill"],
				["highway_motorway_inner", "line"],
				["boundary_2", "line"],
				["water_name_line_label", "symbol"],
				["highway-shield-us-interstate", "symbol"],
				["label_city", "symbol"],
			],
			"boundary_2",
			"water_name_line_label",
		],
	])("draws the Routes over every road of %s, and under the labels that follow them", (_, basemap, after, before) => {
		map.layers = basemap.map(([id, type]) => ({ id, type }));

		render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);

		const ids = map.layerIds();
		const routes = ids.indexOf(LAYERS.otherRoutes);
		expect(ids.slice(routes, routes + 4)).toEqual([
			LAYERS.otherRoutes,
			LAYERS.otherRoutesHit,
			LAYERS.selectedCasing,
			LAYERS.selectedLine,
		]);
		expect(ids[routes - 1]).toBe(after);
		expect(ids[routes + 4]).toBe(before);
	});

	it("draws the Routes on top of a basemap with no labels", () => {
		map.layers = [
			{ id: "background", type: "background" },
			{ id: "roads", type: "line" },
		];

		render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);

		expect(map.layerIds()).toEqual([
			"background",
			"roads",
			LAYERS.otherRoutes,
			LAYERS.otherRoutesHit,
			LAYERS.selectedCasing,
			LAYERS.selectedLine,
			LAYERS.checkpoints,
		]);
	});

	it("draws the selected Route as Risk Level stretches and its Checkpoints", () => {
		render(
			withStore(
				<RouteLayers plan={PLAN} selected={I80} onSelectRoute={() => {}} />,
			),
		);

		const stretches = map.getSource(SOURCES.selected)?.data as {
			features: { properties: { risk: string } }[];
		};
		expect(stretches.features.map((f) => f.properties.risk)).toContain(
			"no_travel",
		);
		const checkpoints = map.getSource(SOURCES.checkpoints)?.data as {
			features: unknown[];
		};
		expect(checkpoints.features).toHaveLength(I80.checkpoints.length);
	});

	it("swaps the data in place when another Route is selected", () => {
		const view = render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);
		const source = map.getSource(SOURCES.checkpoints);

		view.rerender(
			withStore(
				<RouteLayers plan={PLAN} selected={I80} onSelectRoute={() => {}} />,
			),
		);

		expect(map.getSource(SOURCES.checkpoints)).toBe(source);
		expect(source?.setData).toHaveBeenLastCalledWith(
			expect.objectContaining({
				features: expect.arrayContaining([expect.anything()]),
			}),
		);
		expect((source?.data as { features: unknown[] }).features).toHaveLength(
			I80.checkpoints.length,
		);
	});

	it("highlights a hovered Checkpoint, and flies to a pinned one, centred beside the floating panel", () => {
		map.floatOver({ panelRight: 396, barTop: 690 });
		render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);

		act(() =>
			map.fire("mousemove", LAYERS.checkpoints, { features: [{ id: 3 }] }),
		);
		expect(store.get()).toMatchObject({ hovered: 3, hoverFrom: "map" });
		expect(map.featureState.get(`${SOURCES.checkpoints}:3`)).toEqual({
			hover: true,
		});

		act(() => map.fire("click", LAYERS.checkpoints, { features: [{ id: 3 }] }));
		expect(store.get().pinned).toBe(3);
		expect(map.easeTo).toHaveBeenCalledWith(
			expect.objectContaining({
				center: [I70.checkpoints[3].lng, I70.checkpoints[3].lat],
				padding: { top: 72, right: 72, bottom: 134, left: 460 },
			}),
		);

		act(() => map.fire("mouseleave", LAYERS.checkpoints));
		expect(store.get().hovered).toBeNull();
		expect(map.featureState.get(`${SOURCES.checkpoints}:3`)).toEqual({
			hover: false,
			pinned: true,
		});

		// A click on empty map unpins.
		act(() => map.fire("click", undefined));
		expect(store.get().pinned).toBeNull();
	});

	it("on a phone, lowers the raised sheet for a pinned Checkpoint and centres it in the map left above the peek", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		// A 720 px sheet at half height, the 154 px bar 8 px above it.
		map.sheetOver({ height: 720, offset: 320, barAbove: 162 });
		// Lowering it takes effect at once: Base UI's offset for the peek.
		const lowerSheet = vi.fn(() =>
			map.sheetOver({ height: 720, offset: 468, barAbove: 162 }),
		);
		render(
			withStore(
				<MapSheetContext value="half">
					<LowerSheetContext value={lowerSheet}>
						<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />
					</LowerSheetContext>
				</MapSheetContext>,
			),
		);

		act(() => store.set({ pinned: 1 }));

		expect(lowerSheet).toHaveBeenCalledTimes(1);
		// The 252 px peek and the bar riding on it, then room for a label.
		expect(map.easeTo).toHaveBeenCalledWith(
			expect.objectContaining({
				padding: { top: 56, right: 92, bottom: 438, left: 64 },
			}),
		);
	});

	it("unpins a pinned Rest Stop on a click on empty map, but leaves a click on a marker to the marker", () => {
		render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);
		const marker = document.createElement("div");
		marker.className = "maplibregl-marker";
		const glyph = marker.appendChild(document.createElement("span"));
		act(() => store.set({ stopPinned: 0 }));

		// The click on a marker reaches the map too, and whatever is under it.
		act(() => {
			const event = { originalEvent: { target: glyph }, features: [{ id: 3 }] };
			map.fire("click", LAYERS.checkpoints, event);
			map.fire("click", LAYERS.selectedCasing, event);
			map.fire("click", undefined, event);
		});
		expect(store.get()).toMatchObject({ stopPinned: 0, pinned: null });

		act(() =>
			map.fire("click", undefined, { originalEvent: { target: map.canvas } }),
		);
		expect(store.get().stopPinned).toBeNull();
	});

	it("on a phone, lowers the raised sheet for a pinned Rest Stop and brings it into view", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		const lowerSheet = vi.fn();
		render(
			withStore(
				<MapSheetContext value="full">
					<LowerSheetContext value={lowerSheet}>
						<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />
					</LowerSheetContext>
				</MapSheetContext>,
			),
		);

		act(() => store.set({ stopPinned: 0 }));

		expect(lowerSheet).toHaveBeenCalledTimes(1);
		const [stop] = I70.rest_stops;
		expect(map.easeTo).toHaveBeenCalledWith(
			expect.objectContaining({ center: [stop.lng, stop.lat] }),
		);
	});

	it("unpins a pinned Checkpoint clicked again", () => {
		render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);
		act(() => map.fire("click", LAYERS.checkpoints, { features: [{ id: 3 }] }));
		expect(store.get().pinned).toBe(3);
		act(() => map.fire("click", LAYERS.checkpoints, { features: [{ id: 3 }] }));
		expect(store.get().pinned).toBeNull();
	});

	it("closes a Checkpoint's card on a second click or Escape with the pointer still over it, until it is hovered again", async () => {
		render(
			withStore(
				<>
					<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />
					<PlanPopup route={I70} />
				</>,
			),
		);
		const over = { features: [{ id: 3 }] };
		const card = () => screen.queryByTestId("map-popup");

		act(() => map.fire("mousemove", LAYERS.checkpoints, over));
		act(() => map.fire("click", LAYERS.checkpoints, over));
		act(() => map.fire("click", LAYERS.checkpoints, over));
		expect(card()).toBeNull();
		// Still over it: the pointer moving on doesn't bring it back.
		act(() => map.fire("mousemove", LAYERS.checkpoints, over));
		expect(card()).toBeNull();

		act(() => map.fire("click", LAYERS.checkpoints, over));
		act(() => {
			document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		});
		act(() => map.fire("mousemove", LAYERS.checkpoints, over));
		expect(card()).toBeNull();

		act(() => map.fire("mouseleave", LAYERS.checkpoints));
		act(() => map.fire("mousemove", LAYERS.checkpoints, over));
		expect(card()).toHaveTextContent("Mile");
	});

	it("keeps the pinned Checkpoint through a theme switch, and drops it for another Route", () => {
		const layers = (selected: typeof I70) =>
			withStore(
				<RouteLayers
					plan={PLAN}
					selected={selected}
					onSelectRoute={() => {}}
				/>,
			);
		const view = render(layers(I70));
		act(() => store.set({ pinned: 3 }));

		// A theme switch reloads the style: the map is briefly not loaded.
		context.value = { ...context.value, isLoaded: false };
		view.rerender(layers(I70));
		context.value = {
			...context.value,
			isLoaded: true,
			resolvedTheme: "light",
		};
		view.rerender(layers(I70));
		expect(store.get().pinned).toBe(3);
		expect(map.featureState.get(`${SOURCES.checkpoints}:3`)).toMatchObject({
			pinned: true,
		});

		act(() => store.set({ stopPinned: 0, stopHovered: 0 }));
		view.rerender(layers(I80));
		expect(store.get()).toMatchObject({
			pinned: null,
			stopPinned: null,
			stopHovered: null,
		});
	});

	it("selects an unselected Route clicked on the map", () => {
		const onSelectRoute = vi.fn();
		render(
			withStore(
				<RouteLayers
					plan={PLAN}
					selected={I70}
					onSelectRoute={onSelectRoute}
				/>,
			),
		);

		act(() =>
			map.fire("mousemove", LAYERS.otherRoutesHit, { features: [{ id: 0 }] }),
		);
		expect(map.canvas.style.cursor).toBe("pointer");
		act(() =>
			map.fire("click", LAYERS.otherRoutesHit, {
				features: [{ id: 0, properties: { id: "route-1" } }],
			}),
		);
		expect(onSelectRoute).toHaveBeenCalledWith("route-1");
		act(() => map.fire("mouseleave", LAYERS.otherRoutesHit));
		expect(map.canvas.style.cursor).toBe("");
	});

	it("opens the selected Route clicked on its own line, unless something drawn on top there takes the click", () => {
		const onSelectRoute = vi.fn();
		render(
			withStore(
				<RouteLayers
					plan={PLAN}
					selected={I70}
					onSelectRoute={onSelectRoute}
				/>,
			),
		);

		act(() => map.fire("mousemove", LAYERS.selectedCasing));
		expect(map.canvas.style.cursor).toBe("pointer");
		act(() => map.fire("click", LAYERS.selectedCasing));
		expect(onSelectRoute).toHaveBeenCalledWith(I70.id);

		onSelectRoute.mockClear();
		map.rendered = [{ id: 3 }];
		act(() => map.fire("click", LAYERS.selectedCasing));
		expect(onSelectRoute).not.toHaveBeenCalled();
		// Nor does another Route under it where they share the road.
		act(() =>
			map.fire("click", LAYERS.otherRoutesHit, {
				features: [{ id: 0, properties: { id: "route-1" } }],
			}),
		);
		expect(onSelectRoute).not.toHaveBeenCalled();
		act(() => map.fire("mouseleave", LAYERS.selectedCasing));
		expect(map.canvas.style.cursor).toBe("");
	});

	it("marks the map once the selected Route is on screen, for end-to-end tests", () => {
		const view = render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);
		const { dataset } = map.container;
		act(() => map.fire("idle", undefined));
		expect(dataset.routesDrawn).toBeUndefined();

		map.rendered = [{ layer: { id: LAYERS.selectedLine } }];
		act(() => map.fire("idle", undefined));
		expect(dataset.routesDrawn).toBe("dark");

		view.unmount();
		expect(dataset.routesDrawn).toBeUndefined();
	});

	it("removes its layers and sources when it goes away", () => {
		const view = render(
			withStore(
				<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />,
			),
		);
		view.unmount();
		expect(map.layerIds()).toEqual(["water", "roads", "place-labels"]);
		expect(map.sources.size).toBe(0);
	});
});

describe("PlanPopup", () => {
	it.each([
		[420, "left"],
		[700, undefined],
	])("opens a card for a point %i px across to the side away from the floating panel when it would reach under it", (x, anchor) => {
		map.floatOver({ panelRight: 396 });
		map.projected = { x, y: 300 };
		store.set({ stopHovered: 0 });

		render(withStore(<PlanPopup route={I70} />));

		const popup = screen.getByTestId("map-popup");
		if (anchor) expect(popup).toHaveAttribute("data-anchor", anchor);
		else expect(popup).not.toHaveAttribute("data-anchor");
	});

	it("leaves a pinned card to MapLibre, as the map brings its point clear of the panel", () => {
		map.floatOver({ panelRight: 396 });
		map.projected = { x: 420, y: 300 };
		store.set({ stopPinned: 0 });

		render(withStore(<PlanPopup route={I70} />));

		expect(screen.getByTestId("map-popup")).not.toHaveAttribute("data-anchor");
	});
});

describe("RestStopMarkers", () => {
	/** I-70 W, 525 mi long, with its break moved to `mile`. */
	const breakAt = (mile: number) => ({
		...I70,
		rest_stops: [{ ...I70.rest_stops[0], mile }],
	});
	const marker = (mile: number) =>
		screen
			.getByRole("button", { name: `30-minute break, Mile ${mile}` })
			.closest("[data-offset]");

	it.each([
		[12, "Origin"],
		[510, "Destination"],
	])("sets a Rest Stop at mile %i, close to the %s, just below its point, clear of the endpoint's pin", (mile) => {
		render(withStore(<RestStopMarkers route={breakAt(mile)} />));

		expect(marker(mile)).toHaveAttribute("data-offset", "0,22");
	});

	it("leaves a Rest Stop further along on its point", () => {
		render(withStore(<RestStopMarkers route={breakAt(474)} />));

		expect(marker(474)).toHaveAttribute("data-offset", "0,0");
	});

	it("opens a shifted Rest Stop's card from where its marker is drawn", () => {
		store.set({ stopPinned: 0 });

		render(withStore(<PlanPopup route={breakAt(510)} />));

		const offset = JSON.parse(
			screen.getByTestId("map-popup").getAttribute("data-offset") ?? "{}",
		);
		// 18 px from the marker's centre, which is 22 px below the point.
		expect(offset).toMatchObject({
			center: [0, 22],
			top: [0, 40],
			bottom: [0, 4],
			left: [18, 22],
			right: [-18, 22],
		});
	});
});

describe("RouteLabels", () => {
	it("keeps the basemap's own labels out from under each Route's label, by holding its box in the map's label placement", () => {
		// Each label button 120 × 22 px, centred on its point at (500, 400).
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
			new DOMRect(440, 389, 120, 22),
		);
		render(
			withStore(
				<RouteLabels
					plan={PLAN}
					selectedId={I70.id}
					onSelectRoute={() => {}}
				/>,
			),
		);
		expect(screen.getAllByRole("button", { pressed: false })).toHaveLength(2);

		// One room per Route, all placed after the basemap's labels.
		const rooms = map.layers.slice(map.layerIds().indexOf("place-labels") + 1);
		expect(rooms).toHaveLength(3);
		for (const room of rooms)
			expect(room).toMatchObject({
				type: "symbol",
				layout: {
					"icon-offset": [-60, -11],
					"icon-allow-overlap": true,
					"icon-ignore-placement": false,
				},
				paint: { "icon-opacity": 0 },
			});
		expect(map.addImage).toHaveBeenCalledTimes(3);
		expect(map.addImage).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({ width: 120, height: 22 }),
		);
	});

	it("leaves the page in peace when the map was removed before the labels", () => {
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
			new DOMRect(440, 389, 120, 22),
		);
		const { unmount } = render(
			withStore(
				<RouteLabels
					plan={PLAN}
					selectedId={I70.id}
					onSelectRoute={() => {}}
				/>,
			),
		);
		expect(map.addImage).toHaveBeenCalledTimes(3);

		// React cleans up a parent (the map) before its children (the labels).
		map.remove();

		expect(unmount).not.toThrow();
	});
});

describe("TruckMarker", () => {
	it("follows the Forecast Hour along the selected Route without re-rendering", () => {
		render(
			withStore(
				<TruckMarker route={I70} departureUtc={PLAN.trip.departure_utc} />,
			),
		);
		const marker = FakeMarker.last;
		expect(marker?.added).toBe(true);
		expect(marker?.lngLat[0]).toBeCloseTo(I70.checkpoints[0].lng, 4);

		// 8 h 15 min in: on the 30-minute break, parked exactly at the Rest Stop.
		act(() => store.set({ hour: 8.25 }));
		expect(marker?.lngLat).toEqual([-111.64812, 40.12816]);
		expect(marker?.element).toHaveTextContent("On break");

		act(() => store.set({ hour: 20 }));
		expect(marker?.element).toHaveTextContent("Arrived");
		expect(marker?.element).toHaveAttribute("data-state", "arrived");
	});

	it("draws the Hugeicons truck, at the app's 16 px and 1.5 stroke, as decoration", () => {
		render(
			withStore(
				<TruckMarker route={I70} departureUtc={PLAN.trip.departure_utc} />,
			),
		);
		const svg = FakeMarker.last?.element.querySelector(
			".truck-marker__badge svg",
		);

		expect(svg).toHaveAttribute("aria-hidden", "true");
		expect(svg).toHaveAttribute("width", "16");
		expect(svg).toHaveAttribute("stroke-width", "1.5");
		// Hugeicons' truck: the cab's two wheels, at (7, 18) and (17, 18).
		const wheels = [...(svg?.querySelectorAll("circle") ?? [])].map(
			(c) => `${c.getAttribute("cx")},${c.getAttribute("cy")}`,
		);
		expect(wheels.sort()).toEqual(["17,18", "7,18"]);
	});
});

describe("FitToRoutes", () => {
	it("frames every Route once", () => {
		const view = render(withStore(<FitToRoutes plan={PLAN} />));
		view.rerender(withStore(<FitToRoutes plan={PLAN} />));

		expect(map.fitBounds).toHaveBeenCalledTimes(1);
		const [[west, south], [east, north]] = map.fitBounds.mock.calls[0][0];
		expect(west).toBeLessThan(-111.8);
		expect(east).toBeGreaterThan(-105);
		expect(south).toBeLessThan(39.5);
		expect(north).toBeGreaterThan(41);
	});

	it("frames them again clear of a phone's sheet each time it settles on another snap point", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		const inSheet = (sheet: SheetSnap) =>
			withStore(
				<MapSheetContext value={sheet}>
					<FitToRoutes plan={PLAN} />
				</MapSheetContext>,
			);
		// A 720 px sheet on the 800 px map: a 252 px peek, the bar above it.
		map.sheetOver({ height: 720, offset: 468, barAbove: 162 });
		const view = render(inSheet("peek"));
		// At half (480 px), still gliding up from the peek: framed for where
		// it will rest.
		map.sheetOver({ height: 720, offset: 240, top: 548, barAbove: 162 });
		view.rerender(inSheet("half"));

		const bottoms = map.fitBounds.mock.calls.map(
			([, options]) => options.padding.bottom,
		);
		expect(bottoms).toEqual([438, 666]);
	});

	it("keeps the camera while a phone's sheet leaves too little map to frame the Routes in, and frames them again once it comes down", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		const inSheet = (sheet: SheetSnap) =>
			withStore(
				<MapSheetContext value={sheet}>
					<FitToRoutes plan={PLAN} />
				</MapSheetContext>,
			);
		map.container.clientHeight = 804;
		map.sheetOver({ height: 720, offset: 240, barAbove: 162 });
		const view = render(inSheet("half"));
		// At full height 84 px of map is left above the sheet: after the 56 px
		// top margin and 24 px label clearance, 4 px for the Routes, which
		// would frame them as a speck.
		map.sheetOver({ height: 720, offset: 0, barAbove: 162, barSetAside: true });
		view.rerender(inSheet("full"));
		expect(map.fitBounds).toHaveBeenCalledTimes(1);

		map.sheetOver({ height: 720, offset: 240, barAbove: 162 });
		view.rerender(inSheet("half"));
		expect(map.fitBounds).toHaveBeenCalledTimes(2);
		expect(map.fitBounds.mock.calls[1][1].padding.bottom).toBe(666);
	});

	it("frames them on a phone held sideways, too short to show them, once it is turned upright", () => {
		vi.useFakeTimers();
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		map.container.clientHeight = 360;
		map.sheetOver({ height: 324, offset: 72, barAbove: 102 });
		render(
			withStore(
				<MapSheetContext value="peek">
					<FitToRoutes plan={PLAN} />
				</MapSheetContext>,
			),
		);
		expect(map.fitBounds).not.toHaveBeenCalled();

		map.container.clientHeight = 740;
		map.sheetOver({ height: 666, offset: 414, barAbove: 102 });
		act(() => {
			map.fire("resize", undefined);
			vi.advanceTimersByTime(200);
		});

		expect(map.fitBounds).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});

	it("frames them in the map left beside the floating panel and above the forecast bar", () => {
		map.container.clientWidth = 1024;
		map.container.clientHeight = 768;
		map.floatOver({ panelRight: 396, barTop: 648 });
		render(withStore(<FitToRoutes plan={PLAN} />));

		// Half an endpoint label clear of each, more under the zoom buttons.
		expect(map.fitBounds.mock.calls[0][1].padding).toEqual({
			top: 72,
			right: 72,
			bottom: 144,
			left: 460,
		});
	});

	it("frames them in its own padding, not on top of what a pinned Checkpoint left on the camera", () => {
		render(withStore(<FitToRoutes plan={PLAN} />));

		expect(map.fitBounds.mock.calls[0][1]).toMatchObject({
			absolutePadding: true,
		});
	});

	it("keeps a plain margin where nothing floats over the map", () => {
		render(withStore(<FitToRoutes plan={PLAN} />));

		expect(map.fitBounds.mock.calls[0][1].padding).toEqual({
			top: 72,
			right: 72,
			bottom: 72,
			left: 72,
		});
	});

	it("leaves a phone's map room for half an endpoint label at each side", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		render(withStore(<FitToRoutes plan={PLAN} />));

		expect(map.fitBounds.mock.calls[0][1].padding).toMatchObject({
			left: 64,
			right: 92,
		});
	});

	it("keeps a pinned Checkpoint in view instead of refitting when the sheet moves", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({ matches: true })),
		);
		const inSheet = (sheet: SheetSnap) =>
			withStore(
				<MapSheetContext value={sheet}>
					<FitToRoutes plan={PLAN} />
				</MapSheetContext>,
			);
		const view = render(inSheet("half"));
		act(() => store.set({ pinned: 2 }));
		view.rerender(inSheet("peek"));

		expect(map.fitBounds).toHaveBeenCalledTimes(1);
	});
});

describe("CorridorHeatmap", () => {
	const corridor = wyomingCorridor as unknown as Corridor;

	beforeEach(() => {
		// jsdom has no 2D canvas: a context that accepts pixels is enough.
		vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
			() =>
				({
					createImageData: (w: number, h: number) => ({
						data: new Uint8ClampedArray(w * h * 4),
					}),
					putImageData: vi.fn(),
				}) as unknown as CanvasRenderingContext2D,
		);
	});

	it("builds its field after the first render, then goes under the Routes and fades in", async () => {
		render(
			withStore(
				<>
					<RouteLayers plan={PLAN} selected={I70} onSelectRoute={() => {}} />
					<CorridorHeatmap corridor={corridor} />
				</>,
			),
		);
		// The Routes are drawn at once; the heatmap waits for its field.
		expect(map.getLayer(LAYERS.selectedLine)).toBeTruthy();
		expect(map.getLayer(LAYERS.heatmap)).toBeFalsy();
		await waitFor(() => expect(map.getLayer(LAYERS.heatmap)).toBeTruthy());

		const ids = map.layerIds();
		expect(ids.indexOf(LAYERS.heatmap)).toBe(
			ids.indexOf(LAYERS.otherRoutes) - 1,
		);
		expect(map.paint.get(LAYERS.heatmap)).toEqual({ "raster-opacity": 0.9 });
		expect(map.getSource(SOURCES.heatmap)?.pause).toHaveBeenCalled();
	});

	it("marks the map once a frame is on screen, for end-to-end tests", async () => {
		const view = render(withStore(<CorridorHeatmap corridor={corridor} />));
		await waitFor(() => expect(map.getLayer(LAYERS.heatmap)).toBeTruthy());
		act(() => map.fire("idle", undefined));
		expect(map.container.dataset.heatmapDrawn).toBe("dark");

		view.unmount();
		expect(map.container.dataset.heatmapDrawn).toBeUndefined();
	});

	it("drops the mark while the layer is Off, and sets it again when shown", async () => {
		render(withStore(<CorridorHeatmap corridor={corridor} />));
		await waitFor(() => expect(map.getLayer(LAYERS.heatmap)).toBeTruthy());
		act(() => map.fire("idle", undefined));
		expect(map.container.dataset.heatmapDrawn).toBe("dark");

		act(() => store.set({ layer: "off" }));
		act(() => map.fire("idle", undefined));
		expect(map.container.dataset.heatmapDrawn).toBeUndefined();

		act(() => store.set({ layer: "wind" }));
		act(() => map.fire("idle", undefined));
		expect(map.container.dataset.heatmapDrawn).toBe("dark");
	});

	it("repaints for a new hour and hides when switched off", async () => {
		render(withStore(<CorridorHeatmap corridor={corridor} />));
		await waitFor(() => expect(map.getSource(SOURCES.heatmap)).toBeTruthy());
		const source = map.getSource(SOURCES.heatmap);
		const painted = source?.pause.mock.calls.length ?? 0;

		act(() => store.set({ hour: 12.5 }));
		expect(source?.pause.mock.calls.length).toBe(painted + 1);

		act(() => store.set({ layer: "off" }));
		expect(map.paint.get(LAYERS.heatmap)).toEqual({ "raster-opacity": 0 });

		act(() => store.set({ layer: "wind" }));
		expect(map.paint.get(LAYERS.heatmap)).toEqual({ "raster-opacity": 0.9 });
	});
});
