import { describe, expect, it } from "vitest";
import type { Checkpoint, Plan, Route } from "@/api/types";
import francine from "@/test/fixtures/hurricane-francine-rain.plan.json";
import wyoming from "@/test/fixtures/wyoming-high-wind.plan.json";
import {
	checkpointLocator,
	type LngLat,
	labelAnchors,
	mileLocator,
	riskStretches,
	riskStretchFeatures,
	sliceLine,
} from "./route-geometry";

const LINE: LngLat[] = [
	[0, 0],
	[0, 1],
	[0, 2],
];

function checkpoint(
	mile: number,
	risk_level: Checkpoint["risk_level"],
	lat = 0,
): Checkpoint {
	return { mile, risk_level, lat, lng: 0 } as Checkpoint;
}

describe("riskStretches", () => {
	it("splits a Route at the Coverage boundaries, halfway between Checkpoints", () => {
		expect(
			riskStretches(
				[
					checkpoint(0, "low"),
					checkpoint(25, "low"),
					checkpoint(50, "severe"),
					checkpoint(60, "low"),
				],
				60,
			),
		).toEqual([
			{ risk: "low", fromMi: 0, toMi: 37.5 },
			{ risk: "severe", fromMi: 37.5, toMi: 55 },
			{ risk: "low", fromMi: 55, toMi: 60 },
		]);
	});

	it("keeps Unknown stretches apart from Low ones", () => {
		expect(
			riskStretches([checkpoint(0, "unknown"), checkpoint(10, "low")], 10),
		).toEqual([
			{ risk: "unknown", fromMi: 0, toMi: 5 },
			{ risk: "low", fromMi: 5, toMi: 10 },
		]);
	});

	it("covers exactly the recorded Wyoming I-80 Route and its Risk Miles", () => {
		const i80 = (wyoming as unknown as Plan).routes[0];
		const stretches = riskStretches(i80.checkpoints, i80.distance_mi);
		const milesAt = (risk: string) =>
			stretches
				.filter((s) => s.risk === risk)
				.reduce((sum, s) => sum + s.toMi - s.fromMi, 0);

		expect(stretches[0].fromMi).toBe(0);
		expect(stretches.at(-1)?.toMi).toBe(534.8);
		expect(milesAt("no_travel")).toBeCloseTo(75, 6);
		expect(milesAt("severe")).toBeCloseTo(100, 6);
	});
});

describe("sliceLine", () => {
	it("cuts a line between two distances, interpolating the ends", () => {
		const locate = mileLocator(LINE, [
			{ mile: 0, at: [0, 0] },
			{ mile: 20, at: [0, 2] },
		]);
		expect(sliceLine(LINE, locate, 5, 15)).toEqual([
			[0, 0.5],
			[0, 1],
			[0, 1.5],
		]);
	});
});

describe("mileLocator", () => {
	it("pins each Checkpoint's mile to where the Checkpoint sits on the line", () => {
		// Road miles needn't be proportional to the drawn line: mile 10 is the
		// middle vertex even though the Route is 30 mi long.
		const locate = mileLocator(LINE, [
			{ mile: 0, at: [0, 0] },
			{ mile: 10, at: [0, 1] },
			{ mile: 30, at: [0, 2] },
		]);
		expect(locate.pointAt(5)).toEqual([0, 0.5]);
		expect(locate.pointAt(10)).toEqual([0, 1]);
		expect(locate.pointAt(20)).toEqual([0, 1.5]);
	});

	it("clamps miles outside the Route to its ends", () => {
		const locate = mileLocator(LINE, [
			{ mile: 0, at: [0, 0] },
			{ mile: 30, at: [0, 2] },
		]);
		expect(locate.pointAt(-4)).toEqual([0, 0]);
		expect(locate.pointAt(99)).toEqual([0, 2]);
	});

	it("finds a Checkpoint further along than its road mile suggests", () => {
		// Six vertices along the equator; mile 10 of 100 sits at the fourth.
		const line: LngLat[] = [
			[0, 0],
			[1, 0],
			[2, 0],
			[3, 0],
			[4, 0],
			[5, 0],
		];
		const locate = mileLocator(line, [
			{ mile: 0, at: [0, 0] },
			{ mile: 10, at: [3, 0] },
			{ mile: 100, at: [5, 0] },
		]);
		expect(locate.pointAt(10)).toEqual([3, 0]);
		expect(locate.pointAt(55)).toEqual([4, 0]);
	});

	it("keeps searching forward, not back, where a Route passes near itself", () => {
		// Out along y = 0, back along y = 0.0005 (about 55 m away), then north.
		const line: LngLat[] = [
			[0, 0],
			[4, 0],
			[4, 0.0005],
			[0, 0.0005],
			[0, 1],
		];
		const locate = mileLocator(line, [
			{ mile: 0, at: [0, 0] },
			{ mile: 100, at: [3, 0] },
			{ mile: 200, at: [3, 0.0005] },
			{ mile: 300, at: [0, 1] },
		]);
		const [x1, y1] = locate.pointAt(100);
		expect(x1).toBeCloseTo(3, 9);
		expect(y1).toBe(0);
		const [x2, y2] = locate.pointAt(200);
		expect(x2).toBeCloseTo(3, 9);
		expect(y2).toBeCloseTo(0.0005, 9);
	});

	it("snaps a Checkpoint that sits beside the line onto it", () => {
		const locate = mileLocator(LINE, [
			{ mile: 0, at: [0, 0] },
			{ mile: 10, at: [0.01, 1] },
			{ mile: 20, at: [0, 2] },
		]);
		const [lng, lat] = locate.pointAt(10);
		expect(lng).toBe(0);
		expect(lat).toBeCloseTo(1, 6);
	});
});

describe("checkpointLocator", () => {
	// Out east along the equator and back west over the same road.
	const OUT_AND_BACK: LngLat[] = [
		[0, 0],
		[2, 0],
		[0, 0],
	];
	const at = (mile: number, lng: number, line_index: number | null) =>
		({
			mile,
			risk_level: "low",
			lat: 0,
			lng,
			line_index,
		}) as Checkpoint;
	const route = (
		checkpoints: Checkpoint[],
		rest_stops: Partial<Route["rest_stops"][number]>[] = [],
	) =>
		({
			geometry: OUT_AND_BACK,
			distance_mi: 40,
			checkpoints,
			rest_stops,
		}) as unknown as Route;

	it("pins a Checkpoint on the way back to the pass the API says it is on", () => {
		// Mile 30 is at x = 1 on the way back (line index 1.5); x = 1 on the way
		// out is nearer the previous Checkpoint, and is the wrong pass.
		const locate = checkpointLocator(
			route([at(0, 0, 0), at(5, 0.5, 0.25), at(30, 1, 1.5), at(40, 0, 2)]),
		);
		expect(locate.alongAt(30)).toBeCloseTo(3, 9);
		const [x, y] = locate.pointAt(35);
		expect(x).toBeCloseTo(0.5, 9);
		expect(y).toBe(0);
	});

	it("pins the Rest Stops the API placed on the line too", () => {
		const locate = checkpointLocator(
			route(
				[at(0, 0, 0), at(40, 0, 2)],
				[{ mile: 10, lat: 0, lng: 2, line_index: 1 }],
			),
		);
		expect(locate.alongAt(10)).toBeCloseTo(2, 9);
		expect(locate.alongAt(25)).toBeCloseTo(3, 9);
	});

	it("searches the line for Checkpoints saved before they carried a line index", () => {
		const locate = checkpointLocator(
			route([at(0, 0, null), at(20, 2, null), at(40, 0, null)]),
		);
		expect(locate.alongAt(20)).toBeCloseTo(2, 9);
	});
});

describe("checkpointLocator on the recorded Routes", () => {
	const routes = [wyoming, francine].flatMap(
		(plan) => (plan as unknown as Plan).routes,
	);

	it.each(
		routes.map((r) => [r.label, r] as const),
	)("puts every Checkpoint of %s on the drawn line, in order", (_, route) => {
		const locate = checkpointLocator(route);
		let previous = -1;
		for (const c of route.checkpoints) {
			const [lng, lat] = locate.pointAt(c.mile);
			// Within ~0.02° (about a mile) of the Checkpoint itself.
			expect(Math.hypot(lng - c.lng, lat - c.lat)).toBeLessThan(0.02);
			const along = locate.alongAt(c.mile);
			expect(along).toBeGreaterThanOrEqual(previous);
			previous = along;
		}
	});
});

describe("riskStretchFeatures", () => {
	it("draws each stretch as its own line, coloured by its Risk Level", () => {
		const route = {
			geometry: LINE,
			distance_mi: 30,
			checkpoints: [
				checkpoint(0, "low", 0),
				checkpoint(10, "severe", 1),
				checkpoint(30, "low", 2),
			],
			rest_stops: [],
		} as unknown as Route;

		const features = riskStretchFeatures(route).features;
		expect(features.map((f) => f.properties.risk)).toEqual([
			"low",
			"severe",
			"low",
		]);
		expect(features.map((f) => f.geometry.coordinates)).toEqual([
			[
				[0, 0],
				[0, 0.5],
			],
			[
				[0, 0.5],
				[0, 1],
				[0, 1.5],
			],
			[
				[0, 1.5],
				[0, 2],
			],
		]);
	});
});

describe("labelAnchors", () => {
	it("labels each Route where it runs farthest from the others", () => {
		const straight = {
			id: "a",
			geometry: [
				[0, 0],
				[10, 0],
			] as LngLat[],
		};
		const bowed = {
			id: "b",
			geometry: [
				[0, 0],
				[5, 3],
				[10, 0],
			] as LngLat[],
		};
		const anchors = labelAnchors([straight, bowed]);
		const [ax, ay] = anchors.get("a") ?? [];
		expect(ax).toBeCloseTo(5, 0);
		expect(ay).toBeCloseTo(0, 6);
		const [bx, by] = anchors.get("b") ?? [];
		expect(bx).toBeCloseTo(5, 6);
		expect(by).toBeCloseTo(3, 6);
	});

	it("puts a lone Route's label halfway along it", () => {
		const anchors = labelAnchors([
			{
				id: "a",
				geometry: [
					[0, 0],
					[0, 4],
				],
			},
		]);
		const [x, y] = anchors.get("a") ?? [];
		expect(x).toBe(0);
		expect(y).toBeCloseTo(2, 9);
	});
});
