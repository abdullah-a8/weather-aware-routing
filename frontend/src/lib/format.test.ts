import { describe, expect, it } from "vitest";
import {
	formatCalendarDate,
	formatDuration,
	formatDurationDifference,
	formatDurationShort,
	formatFactorValue,
	formatMileCountPair,
	formatMiles,
	formatPounds,
	formatSpeed,
	formatTemperature,
} from "./format";

describe("formatPounds", () => {
	it("groups thousands", () => {
		expect(formatPounds(42_000)).toBe("42,000");
		expect(formatPounds(800)).toBe("800");
	});
});

describe("formatCalendarDate", () => {
	it("reads an ISO date as that calendar day, whatever the browser's zone", () => {
		expect(formatCalendarDate("2026-03-12")).toBe("12 Mar 2026");
		expect(formatCalendarDate("2024-09-01")).toBe("1 Sep 2024");
	});
});

describe("formatMiles", () => {
	it.each([
		[534.23, "534 mi"],
		[47.89, "47.9 mi"],
		[75, "75 mi"],
		[0.04, "<0.1 mi"],
		[0, "0 mi"],
		[1_234.5, "1,235 mi"],
		[9.96, "10 mi"],
	])("%s → %s", (miles, text) => {
		expect(formatMiles(miles)).toBe(text);
	});
});

describe("formatMileCountPair", () => {
	it("keeps the usual digits when they already tell the two apart", () => {
		expect(formatMileCountPair(25, 50)).toEqual(["25", "50"]);
		expect(formatMileCountPair(12.5, 40)).toEqual(["12.5", "40"]);
	});

	it("shows tenths, the precision Routes are ranked at, where whole miles would match", () => {
		expect(formatMileCountPair(100.1, 100.2)).toEqual(["100.1", "100.2"]);
		expect(formatMileCountPair(250, 250.4)).toEqual(["250.0", "250.4"]);
	});
});

describe("formatDurationDifference", () => {
	it.each([
		[1, "1 s"],
		[59, "59 s"],
		[0.3, "<1 s"],
		[60, "1 min"],
		[2_520, "42 min"],
		[3_870, "1 h 5 min"],
	])("%s s → %s", (seconds, text) => {
		expect(formatDurationDifference(seconds)).toBe(text);
	});
});

describe("formatDuration", () => {
	it.each([
		[29_508, "8 h 12 min"],
		[3_600, "1 h"],
		[1_800, "30 min"],
		[36_000, "10 h"],
		[59, "1 min"],
		[0, "0 min"],
		[2_520, "42 min"],
		[3_870, "1 h 5 min"],
	])("%s s → %s", (seconds, text) => {
		expect(formatDuration(seconds)).toBe(text);
	});
});

describe("formatDurationShort", () => {
	it.each([
		[33_720, "9h 22m"],
		[3_600, "1h"],
		[1_800, "30m"],
		[3_870, "1h 5m"],
	])("%s s → %s, for a phone's map labels", (seconds, text) => {
		expect(formatDurationShort(seconds)).toBe(text);
	});
});

describe("weather values", () => {
	it("rounds gusts to whole mph", () => {
		expect(formatSpeed(51.3)).toBe("51 mph");
		expect(formatSpeed(null)).toBe("—");
	});

	it("rounds wind to whole mph and rain and snow to the hundredth", () => {
		expect(formatFactorValue("wind", 51.3)).toBe("51 mph");
		expect(formatFactorValue("wind", 33.6)).toBe("34 mph");
		expect(formatFactorValue("rain", 0.724)).toBe("0.72 in/hr");
		expect(formatFactorValue("snow", 1.2)).toBe("1.20 in/hr");
		expect(formatFactorValue("rain", 0)).toBe("0.00 in/hr");
		expect(formatFactorValue("snow", null)).toBe("—");
	});

	it.each([
		// Rounded as usual these would read a level higher than they are.
		["wind", 34.6, "34.6 mph"], // Moderate, not "35 mph" High
		["wind", 44.5, "44.5 mph"],
		["wind", 54.96, "54.9 mph"], // Severe, not "55.0 mph" No Travel
		["wind", 34.9996, "34.9 mph"], // one more digit at most, cut short
		["rain", 0.0996, "0.099 in/hr"], // Low, not "0.10" Moderate
		["rain", 0.249, "0.249 in/hr"],
		["snow", 0.4999, "0.499 in/hr"],
		// Exactly the top edge is Severe; a hair over it is No Travel.
		["rain", 1.004, "1.004 in/hr"],
		["snow", 3.004, "3.004 in/hr"],
		["rain", 1.0004, "1.001 in/hr"],
	] as const)("never shows %s %s across a Risk Level edge: %s", (factor, value, text) => {
		expect(formatFactorValue(factor, value)).toBe(text);
	});

	it("shows values at an edge as the edge, which is in the higher level", () => {
		expect(formatFactorValue("wind", 35)).toBe("35 mph");
		expect(formatFactorValue("wind", 35.4)).toBe("35 mph");
		expect(formatFactorValue("rain", 1)).toBe("1.00 in/hr");
		expect(formatFactorValue("snow", 0.5)).toBe("0.50 in/hr");
	});

	it("shows temperature in whole °F", () => {
		expect(formatTemperature(45.5)).toBe("46°F");
		expect(formatTemperature(-3.2)).toBe("−3°F");
		expect(formatTemperature(null)).toBe("—");
	});
});
