import { describe, expect, it } from "vitest";
import type { Checkpoint, Plan, RestStop, Route } from "@/api/types";
import wyoming from "@/test/fixtures/wyoming-high-wind.plan.json";
import {
	buildTimeline,
	describeGoverningFactor,
	restStopName,
} from "./timeline";

const DENVER = "America/Denver";

function checkpoint(
	index: number,
	mile: number,
	eta_utc: string,
	time_zone = DENVER,
): Checkpoint {
	return { index, mile, eta_utc, time_zone } as Checkpoint;
}

function stop(
	kind: RestStop["kind"],
	mile: number,
	start_utc: string,
): RestStop {
	return {
		kind,
		mile,
		start_utc,
		time_zone: DENVER,
		duration_s: kind === "rest" ? 36_000 : 1_800,
	} as RestStop;
}

function shape(route: Pick<Route, "checkpoints" | "rest_stops">) {
	return buildTimeline(route).map((row) =>
		row.kind === "day"
			? `day ${row.label}`
			: row.kind === "rest"
				? `rest @${row.stop.mile}`
				: `checkpoint ${row.checkpoint.index}`,
	);
}

describe("buildTimeline", () => {
	it("interleaves Rest Stops by mile, after a Checkpoint at the same point", () => {
		expect(
			shape({
				checkpoints: [
					checkpoint(0, 0, "2026-03-12T15:00:00Z"),
					checkpoint(1, 25, "2026-03-12T15:30:00Z"),
					checkpoint(2, 50, "2026-03-12T16:30:00Z"),
				],
				rest_stops: [
					stop("break", 25, "2026-03-12T15:30:00Z"),
					stop("break", 40, "2026-03-12T16:00:00Z"),
				],
			}),
		).toEqual([
			"day Thu 12 Mar",
			"checkpoint 0",
			"checkpoint 1",
			"rest @25",
			"rest @40",
			"checkpoint 2",
		]);
	});

	it("starts a new day where the local date changes, e.g. after an overnight rest", () => {
		expect(
			shape({
				checkpoints: [
					checkpoint(0, 0, "2026-03-12T20:00:00Z"),
					// 05:30 UTC on the 13th is still the 12th in Denver (UTC-6)…
					checkpoint(1, 300, "2026-03-13T05:30:00Z"),
					// …and 16:30 UTC is the morning of the 13th.
					checkpoint(2, 350, "2026-03-13T16:30:00Z"),
				],
				rest_stops: [stop("rest", 320, "2026-03-13T05:45:00Z")],
			}),
		).toEqual([
			"day Thu 12 Mar",
			"checkpoint 0",
			"checkpoint 1",
			"rest @320",
			"day Fri 13 Mar",
			"checkpoint 2",
		]);
	});

	it("lays out the recorded Wyoming I-80 Route with its one break", () => {
		const i80 = (wyoming as unknown as Plan).routes[0];
		const rows = buildTimeline(i80);
		expect(rows.filter((r) => r.kind === "checkpoint")).toHaveLength(23);
		expect(rows.filter((r) => r.kind === "day")).toHaveLength(1);
		const restAt = rows.findIndex((r) => r.kind === "rest");
		// The break at mile 528.4 sits between the Checkpoints at 525 and 534.8.
		expect(rows[restAt - 1]).toMatchObject({ checkpoint: { mile: 525 } });
		expect(rows[restAt + 1]).toMatchObject({ checkpoint: { mile: 534.8 } });
	});
});

describe("restStopName", () => {
	it("names the two kinds of Rest Stop", () => {
		expect(restStopName("break")).toBe("30-minute break");
		expect(restStopName("rest")).toBe("10-hour rest");
	});
});

function weather(overrides: Partial<Checkpoint>): Checkpoint {
	return {
		risk_level: "low",
		governing_factor: "wind",
		wind_mph: 10,
		gust_mph: 15,
		rain_in_per_h: 0,
		snow_in_per_h: 0,
		levels: { wind: "low", rain: "low", snow: "low" },
		...overrides,
	} as Checkpoint;
}

describe("describeGoverningFactor", () => {
	it("names the factor and its value", () => {
		expect(
			describeGoverningFactor(
				weather({
					risk_level: "severe",
					governing_factor: "rain",
					rain_in_per_h: 0.724,
					levels: { wind: "low", rain: "severe", snow: "low" },
				}),
			),
		).toBe("Rain 0.72 in/hr");
		expect(
			describeGoverningFactor(
				weather({
					risk_level: "high",
					governing_factor: "snow",
					snow_in_per_h: 1.2,
					levels: { wind: "low", rain: "low", snow: "high" },
				}),
			),
		).toBe("Snow 1.20 in/hr");
		expect(describeGoverningFactor(weather({ wind_mph: 34.2 }))).toBe(
			"Wind 34 mph",
		);
	});

	it("never shows the value across the edge of the level it names", () => {
		// 34.6 mph is Moderate; "35 mph" would read High.
		expect(describeGoverningFactor(weather({ wind_mph: 34.6 }))).toBe(
			"Wind 34.6 mph",
		);
		expect(
			describeGoverningFactor(
				weather({
					risk_level: "low",
					governing_factor: "rain",
					rain_in_per_h: 0.0996,
					levels: { wind: "low", rain: "low", snow: "low" },
				}),
			),
		).toBe("Rain 0.0996 in/hr");
	});

	it("says when the Load Rules raised the wind level above its band", () => {
		// 51 mph is Severe on its own; over 30,000 lb it is No Travel.
		expect(
			describeGoverningFactor(
				weather({
					risk_level: "no_travel",
					wind_mph: 51.3,
					levels: { wind: "no_travel", rain: "low", snow: "low" },
				}),
			),
		).toBe("Wind 51 mph · load rule");
		// 38 mph is High; over 40,000 lb it is Severe.
		expect(
			describeGoverningFactor(
				weather({
					risk_level: "severe",
					wind_mph: 38,
					levels: { wind: "severe", rain: "low", snow: "low" },
				}),
			),
		).toBe("Wind 38 mph · load rule");
		// 47 mph left at Severe: no rule applied.
		expect(
			describeGoverningFactor(
				weather({
					risk_level: "severe",
					wind_mph: 47,
					levels: { wind: "severe", rain: "low", snow: "low" },
				}),
			),
		).toBe("Wind 47 mph");
	});

	it("has nothing to say for an Unknown Checkpoint", () => {
		expect(
			describeGoverningFactor(
				weather({
					risk_level: "unknown",
					governing_factor: null,
					wind_mph: null,
					levels: null,
				}),
			),
		).toBeNull();
	});
});
