import { describe, expect, it } from "vitest";
import type { Plan, RestStop, Route } from "@/api/types";
import wyoming from "@/test/fixtures/wyoming-high-wind.plan.json";
import { truckPositionAt, truckTimeline } from "./truck-position";

const DEPARTURE = "2026-03-12T08:00:00Z";

function route(
	checkpoints: [number, string][],
	arrival: string,
	rest_stops: Partial<RestStop>[] = [],
): Route {
	return {
		distance_mi: checkpoints.at(-1)?.[0] ?? 0,
		arrival_utc: arrival,
		checkpoints: checkpoints.map(([mile, eta_utc]) => ({ mile, eta_utc })),
		rest_stops,
	} as Route;
}

const STRAIGHT = route(
	[
		[0, "2026-03-12T08:00:00Z"],
		[50, "2026-03-12T09:00:00Z"],
		[100, "2026-03-12T10:00:00Z"],
	],
	"2026-03-12T10:00:00Z",
);

const BREAK: Partial<RestStop> = {
	kind: "break",
	mile: 75,
	start_utc: "2026-03-12T09:30:00Z",
	duration_s: 1800,
};
const WITH_BREAK = route(
	[
		[0, "2026-03-12T08:00:00Z"],
		[50, "2026-03-12T09:00:00Z"],
		[100, "2026-03-12T10:30:00Z"],
	],
	"2026-03-12T10:30:00Z",
	[BREAK],
);

const at = (r: Route, hour: number) =>
	truckPositionAt(truckTimeline(r, DEPARTURE), hour);

describe("truckPositionAt", () => {
	it("starts at the Origin at the Departure Time", () => {
		expect(at(STRAIGHT, 0)).toEqual({ state: "driving", mile: 0 });
	});

	it("moves between Checkpoints in proportion to their ETAs", () => {
		expect(at(STRAIGHT, 0.5)).toEqual({ state: "driving", mile: 25 });
		expect(at(STRAIGHT, 1)).toEqual({ state: "driving", mile: 50 });
		expect(at(STRAIGHT, 1.25)).toEqual({ state: "driving", mile: 62.5 });
	});

	it("waits at the Destination once it has arrived", () => {
		expect(at(STRAIGHT, 2)).toEqual({ state: "arrived", mile: 100 });
		expect(at(STRAIGHT, 30)).toEqual({ state: "arrived", mile: 100 });
	});

	it("parks at a Rest Stop for its whole duration", () => {
		expect(at(WITH_BREAK, 1.25)).toEqual({ state: "driving", mile: 62.5 });
		expect(at(WITH_BREAK, 1.5)).toMatchObject({
			state: "resting",
			mile: 75,
			stop: BREAK,
		});
		expect(at(WITH_BREAK, 1.75)).toMatchObject({ state: "resting", mile: 75 });
	});

	it("drives on when the rest ends", () => {
		expect(at(WITH_BREAK, 2)).toEqual({ state: "driving", mile: 75 });
		expect(at(WITH_BREAK, 2.25)).toEqual({ state: "driving", mile: 87.5 });
	});

	it("follows the recorded Wyoming I-70 Route through its break to Salt Lake City", () => {
		const plan = wyoming as unknown as Plan;
		const i70 = plan.routes[1];
		const timeline = truckTimeline(i70, plan.trip.departure_utc);
		// Break from 22:00Z (8 h after the 14:00Z departure) at mile 473.96.
		expect(truckPositionAt(timeline, 8.25)).toMatchObject({
			state: "resting",
			mile: 473.96,
		});
		// Arrives 23:22:12Z, 9.37 h after departing.
		expect(truckPositionAt(timeline, 9.3).state).toBe("driving");
		expect(truckPositionAt(timeline, 9.4)).toEqual({
			state: "arrived",
			mile: 524.93,
		});
	});
});
