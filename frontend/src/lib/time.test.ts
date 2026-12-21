import { describe, expect, it } from "vitest";
import {
	forecastHourReadout,
	formatZonedClock,
	formatZonedDateTime,
	formatZonedDay,
	formatZonedTime,
	formatZonedWeekdayTime,
	zoneAbbreviation,
	zonedDayKey,
} from "./time";

const DENVER = "America/Denver";
const CHICAGO = "America/Chicago";

describe("zoned times", () => {
	it("shows a moment in the given zone with its abbreviation", () => {
		expect(formatZonedTime("2026-03-12T14:00:00Z", DENVER)).toBe("8:00 AM MDT");
		expect(formatZonedTime("2026-01-12T14:00:00Z", DENVER)).toBe("7:00 AM MST");
		expect(formatZonedTime("2024-09-11T17:17:04Z", CHICAGO)).toBe(
			"12:17 PM CDT",
		);
	});

	it("splits the clock from the zone where the zone is shown once for many times", () => {
		expect(formatZonedClock("2026-03-12T14:00:00Z", DENVER)).toBe("8:00 AM");
		expect(zoneAbbreviation("2026-03-12T14:00:00Z", DENVER)).toBe("MDT");
		expect(zoneAbbreviation("2026-01-12T14:00:00Z", DENVER)).toBe("MST");
	});

	it("reads moments the API sends with fractional seconds", () => {
		// ETAs are kept to the millisecond; Python writes six fractional digits.
		expect(formatZonedTime("2026-03-12T14:59:59.968000Z", DENVER)).toBe(
			"8:59 AM MDT",
		);
		expect(zonedDayKey("2026-03-13T05:59:59.999000Z", DENVER)).toBe(
			"2026-03-12",
		);
	});

	it("can lead with just the weekday", () => {
		expect(formatZonedWeekdayTime("2026-03-12T22:41:48Z", DENVER)).toBe(
			"Thu 4:41 PM MDT",
		);
	});

	it("leaves out the zone where it is the one the reader already knows", () => {
		// Arriving in Salt Lake City, on the Origin Denver's clock.
		expect(formatZonedWeekdayTime("2026-03-12T23:22:00Z", DENVER, DENVER)).toBe(
			"Thu 5:22 PM",
		);
		expect(
			formatZonedWeekdayTime("2026-03-12T23:22:00Z", DENVER, CHICAGO),
		).toBe("Thu 5:22 PM MDT");
	});

	it("adds the weekday and date when asked", () => {
		expect(formatZonedDateTime("2026-03-12T14:00:00Z", DENVER)).toBe(
			"Thu 12 Mar, 8:00 AM MDT",
		);
	});

	it("names the local calendar day, which can differ from the UTC one", () => {
		// 03:30 UTC on the 13th is still the evening of the 12th in Denver.
		expect(zonedDayKey("2026-03-13T03:30:00Z", DENVER)).toBe("2026-03-12");
		expect(formatZonedDay("2026-03-13T03:30:00Z", DENVER)).toBe("Thu 12 Mar");
		expect(zonedDayKey("2026-03-13T03:30:00Z", "UTC")).toBe("2026-03-13");
	});
});

describe("forecastHourReadout", () => {
	it("counts hours from the Departure Time and shows the Origin's clock", () => {
		expect(forecastHourReadout("2026-03-12T14:00:00Z", 13, DENVER)).toEqual({
			offset: "+13h",
			clock: "Thu 9:00 PM MDT",
		});
		expect(forecastHourReadout("2026-03-12T14:00:00Z", 0, DENVER)).toEqual({
			offset: "+0h",
			clock: "Thu 8:00 AM MDT",
		});
		expect(forecastHourReadout("2024-09-11T12:00:00Z", 48, CHICAGO)).toEqual({
			offset: "+48h",
			clock: "Fri 7:00 AM CDT",
		});
	});

	it("keeps elapsed hours exact across a daylight-saving change", () => {
		// US clocks spring forward at 2 AM on Sunday 8 March 2026.
		expect(forecastHourReadout("2026-03-07T15:00:00Z", 24, DENVER)).toEqual({
			offset: "+24h",
			clock: "Sun 9:00 AM MDT",
		});
		// …and fall back at 2 AM on Sunday 1 November 2026.
		expect(forecastHourReadout("2026-10-31T14:00:00Z", 24, DENVER)).toEqual({
			offset: "+24h",
			clock: "Sun 7:00 AM MST",
		});
	});

	it("names the nearest Forecast Hour while playback is between hours", () => {
		expect(forecastHourReadout("2026-03-12T14:00:00Z", 13.4, DENVER)).toEqual({
			offset: "+13h",
			clock: "Thu 9:00 PM MDT",
		});
		expect(forecastHourReadout("2026-03-12T14:00:00Z", 13.6, DENVER)).toEqual({
			offset: "+14h",
			clock: "Thu 10:00 PM MDT",
		});
	});
});
