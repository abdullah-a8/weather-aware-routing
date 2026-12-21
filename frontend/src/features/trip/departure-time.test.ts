import { describe, expect, it } from "vitest";
import { nextFullHourIn } from "./departure-time";

describe("nextFullHourIn", () => {
	it("is the next hour on the zone's clock", () => {
		// 12:30 MST in Denver.
		expect(
			nextFullHourIn(new Date("2026-12-21T19:30:00Z"), "America/Denver"),
		).toBe("2026-12-21T13:00");
	});

	it("skips the repeated hour when clocks fall back, whose first 01:00 is already past", () => {
		// 01:30 MDT; the next full hour is 01:00 MST, but "01:00" first meant
		// 07:00Z, half an hour ago.
		expect(
			nextFullHourIn(new Date("2026-11-01T07:30:00Z"), "America/Denver"),
		).toBe("2026-11-01T02:00");
	});

	it("keeps 01:00 on the fall-back night while its first occurrence is still ahead", () => {
		// 00:30 MDT: the first 01:00 (07:00Z) is half an hour away.
		expect(
			nextFullHourIn(new Date("2026-11-01T06:30:00Z"), "America/Denver"),
		).toBe("2026-11-01T01:00");
	});
});
