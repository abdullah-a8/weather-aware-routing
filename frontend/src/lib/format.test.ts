import { describe, expect, it } from "vitest";
import {
	formatCalendarDate,
	formatDuration,
	formatMiles,
	formatPounds,
	formatRate,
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
		[0.04, "0 mi"],
		[1_234.5, "1,235 mi"],
		[9.96, "10 mi"],
	])("%s → %s", (miles, text) => {
		expect(formatMiles(miles)).toBe(text);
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

describe("weather values", () => {
	it("rounds wind to whole mph", () => {
		expect(formatSpeed(51.3)).toBe("51 mph");
		expect(formatSpeed(null)).toBe("—");
	});

	it("shows rain and snow rates to the hundredth, the precision of the thresholds", () => {
		expect(formatRate(0.724)).toBe("0.72 in/hr");
		expect(formatRate(0)).toBe("0.00 in/hr");
		expect(formatRate(null)).toBe("—");
	});

	it("shows temperature in whole °F", () => {
		expect(formatTemperature(45.5)).toBe("46°F");
		expect(formatTemperature(-3.2)).toBe("−3°F");
		expect(formatTemperature(null)).toBe("—");
	});
});
