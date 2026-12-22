import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	departureDays,
	departureLabel,
	departureProblem,
	fromCalendarDate,
	moveToDay,
	toCalendarDate,
} from "./departure-options";

const zoneBefore = process.env.TZ;
beforeAll(() => {
	process.env.TZ = "America/Denver";
});
afterAll(() => {
	process.env.TZ = zoneBefore;
});

/**
 * 21 Dec 2026, 12:30 in Denver (19:30 UTC). The window the form lets through
 * runs from an hour ago at UTC-12 (21 Dec 06:30) to 14 days ahead at UTC+14
 * (5 Jan 2027 09:30), wall clock.
 */
const NOON = () => new Date(2026, 11, 21, 12, 30);

describe("departureDays", () => {
	it("spans the window's days, a day behind and ahead of the browser's for the zones there", () => {
		expect(departureDays(NOON())).toEqual({
			first: "2026-12-21",
			last: "2027-01-05",
		});
		// 00:30 in Denver: an hour ago at UTC-12 is 20 Dec 18:30.
		expect(departureDays(new Date(2026, 11, 21, 0, 30)).first).toBe(
			"2026-12-20",
		);
	});

	it("keeps a first day with only its last minutes left", () => {
		// The window opens at 21 Dec 23:50, after that day's 23:45.
		const days = departureDays(new Date(Date.UTC(2026, 11, 22, 12, 50)));

		expect(days.first).toBe("2026-12-21");
	});
});

describe("calendar dates", () => {
	it.each([
		"America/Denver",
		"Pacific/Kiritimati",
		"Pacific/Pago_Pago",
		// Its clocks skip midnight on 6 Sep 2026.
		"America/Santiago",
	])("turn a day into the browser's own date and back, by its parts, in %s", (zone) => {
		process.env.TZ = zone;
		for (const day of ["2026-09-06", "2026-03-08", "2026-11-01"]) {
			const date = toCalendarDate(day);
			expect(
				[date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-"),
			).toBe(day.replaceAll("-0", "-"));
			expect(fromCalendarDate(date)).toBe(day);
		}
		process.env.TZ = "America/Denver";
	});
});

describe("departureProblem", () => {
	it("finds nothing wrong with a time in the window, off the quarter hours or not", () => {
		expect(departureProblem("2026-12-21T06:30", NOON())).toBeNull();
		expect(departureProblem("2026-12-23T09:07", NOON())).toBeNull();
		expect(departureProblem("2027-01-05T09:30", NOON())).toBeNull();
	});

	it("says what is wrong with a time outside the window, or with none", () => {
		expect(departureProblem("2026-12-21T06:29", NOON())).toBe(
			"Can't be more than an hour ago",
		);
		expect(departureProblem("2027-01-05T09:31", NOON())).toBe(
			"Must be within 14 days",
		);
		expect(departureProblem("", NOON())).toBe("Pick a departure time");
	});

	it.each([
		// Its clocks skip 11 PM to midnight on 27 Mar 2027.
		"America/Nuuk",
		// Its clocks skip midnight to 1 AM on 28 Mar 2027.
		"Asia/Beirut",
	])("takes a time the browser's own clocks skip, in %s", (zone) => {
		process.env.TZ = zone;
		const march = new Date(Date.UTC(2027, 2, 20, 19, 30));
		for (const value of ["2027-03-27T23:30", "2027-03-28T00:30"]) {
			expect(departureProblem(value, march, "America/Denver")).toBeNull();
			expect(departureLabel(value, march)).not.toBe("");
		}
		process.env.TZ = "America/Denver";
	});

	it.each([
		"2026-12-22T24:00",
		"2026-12-22T08:60",
		"2026-13-01T08:00",
	])("finds %s to be no time at all", (value) => {
		expect(departureProblem(value, NOON())).toBe("Pick a departure time");
	});

	it("refuses the hour the clocks skip at the Origin, once its zone is known", () => {
		const march = new Date(Date.UTC(2027, 2, 10, 19));
		const problem = (value: string, zone?: string) =>
			departureProblem(value, march, zone);

		for (const time of ["02:00", "02:30", "02:59"])
			expect(problem(`2027-03-14T${time}`, "America/Denver")).toBe(
				"Clocks skip this time that day",
			);
		expect(problem("2027-03-14T01:59", "America/Denver")).toBeNull();
		expect(problem("2027-03-14T03:00", "America/Denver")).toBeNull();
		expect(problem("2027-03-14T02:30", "America/Phoenix")).toBeNull();
		// The Origin's zone unknown, it may well exist there.
		expect(problem("2027-03-14T02:30")).toBeNull();
	});

	it("allows the hour the clocks repeat in autumn", () => {
		expect(
			departureProblem(
				"2026-11-01T01:30",
				new Date(Date.UTC(2026, 9, 25, 18)),
				"America/Denver",
			),
		).toBeNull();
	});
});

describe("moveToDay", () => {
	it("keeps the time on the new day", () => {
		expect(moveToDay("2026-12-22T08:00", "2026-12-28", NOON())).toBe(
			"2026-12-28T08:00",
		);
	});

	it("keeps a time off the quarter hours too", () => {
		expect(moveToDay("2026-12-22T09:07", "2026-12-23", NOON())).toBe(
			"2026-12-23T09:07",
		);
	});

	it("moves a time before the window opens to its first quarter hour", () => {
		expect(moveToDay("2026-12-22T05:00", "2026-12-21", NOON())).toBe(
			"2026-12-21T06:30",
		);
	});

	it("moves to the minute the window opens on a first day with no quarter hour left", () => {
		const late = new Date(Date.UTC(2026, 11, 22, 12, 50));

		expect(moveToDay("2026-12-22T08:00", "2026-12-21", late)).toBe(
			"2026-12-21T23:50",
		);
	});

	it("moves a time after the window closes to its last quarter hour", () => {
		expect(moveToDay("2026-12-22T18:00", "2027-01-05", NOON())).toBe(
			"2027-01-05T09:30",
		);
	});

	it("moves a time the clocks skip at the Origin to the first one after it", () => {
		expect(
			moveToDay(
				"2027-03-13T02:30",
				"2027-03-14",
				new Date(Date.UTC(2027, 2, 1, 19)),
				"America/Denver",
			),
		).toBe("2027-03-14T03:00");
	});

	it("starts at 08:00 when there is no time to keep", () => {
		expect(moveToDay("", "2026-12-24", NOON())).toBe("2026-12-24T08:00");
	});
});

describe("departureLabel", () => {
	it("names the day by date, with a 12-hour time, while the Origin's zone is unknown", () => {
		expect(departureLabel("2026-12-21T15:00", NOON())).toBe(
			"Mon 21 Dec, 3:00 PM",
		);
		expect(departureLabel("2026-12-22T08:00", NOON())).toBe(
			"Tue 22 Dec, 8:00 AM",
		);
		expect(departureLabel("2026-12-23T09:00", NOON())).toBe(
			"Wed 23 Dec, 9:00 AM",
		);
		expect(departureLabel("2027-01-02T00:05", NOON())).toBe(
			"Sat 2 Jan, 12:05 AM",
		);
	});

	it("names today and tomorrow as they are at the Origin once its zone is known", () => {
		// 01:00 on 22 Dec in New York, 23:00 on 21 Dec in Denver.
		const late = new Date(Date.UTC(2026, 11, 22, 6, 0));

		expect(departureLabel("2026-12-21T23:30", late, "America/Denver")).toBe(
			"Today, 11:30 PM",
		);
		expect(departureLabel("2026-12-22T08:00", late, "America/Denver")).toBe(
			"Tomorrow, 8:00 AM",
		);
		expect(departureLabel("2026-12-22T08:00", late, "America/New_York")).toBe(
			"Today, 8:00 AM",
		);
	});

	it("is empty for a value that isn't a time", () => {
		expect(departureLabel("", NOON())).toBe("");
		expect(departureLabel("2026-02-30T08:00", NOON())).toBe("");
	});
});
