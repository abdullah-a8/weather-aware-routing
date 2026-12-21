import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	departureDays,
	departureLabel,
	departureTimes,
	moveToDay,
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
	it("lists every day of the window by date while the Origin's zone is unknown", () => {
		const days = departureDays(NOON());

		expect(days).toHaveLength(16);
		// No Today or Tomorrow: the browser's today may not be the Origin's.
		expect(days.slice(0, 3)).toEqual([
			{ date: "2026-12-21", label: "Mon 21 Dec", name: "Mon 21 Dec" },
			{ date: "2026-12-22", label: "Tue 22 Dec", name: "Tue 22 Dec" },
			{ date: "2026-12-23", label: "Wed 23 Dec", name: "Wed 23 Dec" },
		]);
		expect(days.at(-1)).toEqual({
			date: "2027-01-05",
			label: "Tue 5 Jan",
			name: "Tue 5 Jan",
		});
	});

	it("starts the day before when an hour ago at UTC-12 is still that day", () => {
		// 00:30 in Denver: an hour ago at UTC-12 is 20 Dec 18:30.
		const days = departureDays(new Date(2026, 11, 21, 0, 30));

		expect(days[0]).toEqual({
			date: "2026-12-20",
			label: "Sun 20 Dec",
			name: "Sun 20 Dec",
		});
	});

	it("names yesterday, today and tomorrow as they are in the Origin's zone once it is known", () => {
		// 01:00 on 22 Dec in New York is still 21 Dec, 23:00, in Denver. The
		// window opens at 21 Dec 17:00, wall clock.
		const late = new Date(Date.UTC(2026, 11, 22, 6, 0));

		expect(departureDays(late, "America/Denver").slice(0, 3)).toEqual([
			{ date: "2026-12-21", label: "Today", name: "Today, Mon 21 Dec" },
			{ date: "2026-12-22", label: "Tomorrow", name: "Tomorrow, Tue 22 Dec" },
			{ date: "2026-12-23", label: "Wed 23 Dec", name: "Wed 23 Dec" },
		]);
		expect(departureDays(late, "America/New_York").slice(0, 3)).toEqual([
			{ date: "2026-12-21", label: "Yesterday", name: "Yesterday, Mon 21 Dec" },
			{ date: "2026-12-22", label: "Today", name: "Today, Tue 22 Dec" },
			{ date: "2026-12-23", label: "Tomorrow", name: "Tomorrow, Wed 23 Dec" },
		]);
	});

	it("leaves out a first day whose last 15-minute step is already too early", () => {
		// The window opens at 21 Dec 23:50, after that day's 23:45.
		const days = departureDays(new Date(Date.UTC(2026, 11, 22, 12, 50)));

		expect(days[0].date).toBe("2026-12-22");
	});

	it("runs over the end of February into March without a gap", () => {
		const days = departureDays(new Date(2027, 1, 20, 12, 0));

		expect(days.map((day) => day.date)).toEqual([
			"2027-02-20",
			"2027-02-21",
			"2027-02-22",
			"2027-02-23",
			"2027-02-24",
			"2027-02-25",
			"2027-02-26",
			"2027-02-27",
			"2027-02-28",
			"2027-03-01",
			"2027-03-02",
			"2027-03-03",
			"2027-03-04",
			"2027-03-05",
			"2027-03-06",
			"2027-03-07",
		]);
	});

	it("lists each day once across the spring and autumn clock changes", () => {
		const spring = departureDays(new Date(2026, 2, 1, 12, 0));
		const autumn = departureDays(new Date(2026, 9, 25, 12, 0));

		expect(spring.filter((day) => day.date === "2026-03-08")).toEqual([
			{ date: "2026-03-08", label: "Sun 8 Mar", name: "Sun 8 Mar" },
		]);
		expect(spring.map((day) => day.date).slice(6, 9)).toEqual([
			"2026-03-07",
			"2026-03-08",
			"2026-03-09",
		]);
		expect(autumn.map((day) => day.date).slice(6, 9)).toEqual([
			"2026-10-31",
			"2026-11-01",
			"2026-11-02",
		]);
	});
});

describe("departureTimes", () => {
	it("offers a day's 96 quarter hours in 12-hour time", () => {
		const times = departureTimes("2026-12-23", NOON(), "2026-12-23T09:00");

		expect(times).toHaveLength(96);
		expect(times.slice(0, 3)).toEqual([
			{ value: "2026-12-23T00:00", label: "12:00 AM", disabled: false },
			{ value: "2026-12-23T00:15", label: "12:15 AM", disabled: false },
			{ value: "2026-12-23T00:30", label: "12:30 AM", disabled: false },
		]);
		expect(times[52]).toEqual({
			value: "2026-12-23T13:00",
			label: "1:00 PM",
			disabled: false,
		});
		expect(times.at(-1)?.label).toBe("11:45 PM");
	});

	it("disables the first day's times before the window opens", () => {
		const times = departureTimes("2026-12-21", NOON(), "2026-12-22T08:00");
		const enabled = times.filter((time) => !time.disabled);

		expect(times.find((t) => t.label === "6:15 AM")?.disabled).toBe(true);
		expect(enabled[0]).toEqual({
			value: "2026-12-21T06:30",
			label: "6:30 AM",
			disabled: false,
		});
	});

	it("disables the last day's times after the window closes", () => {
		const times = departureTimes("2027-01-05", NOON(), "2026-12-22T08:00");
		const enabled = times.filter((time) => !time.disabled);

		expect(enabled.at(-1)?.label).toBe("9:30 AM");
		expect(times.find((t) => t.label === "9:45 AM")?.disabled).toBe(true);
	});

	it("keeps a time off the quarter hours in its place when it is the value", () => {
		const times = departureTimes("2026-12-23", NOON(), "2026-12-23T09:07");

		expect(times).toHaveLength(97);
		expect(times.slice(36, 39).map((time) => time.label)).toEqual([
			"9:00 AM",
			"9:07 AM",
			"9:15 AM",
		]);
	});

	it("lists every wall-clock time once on the days the clocks change", () => {
		const spring = departureTimes("2026-03-08", new Date(2026, 2, 1, 12));
		const autumn = departureTimes("2026-11-01", new Date(2026, 9, 25, 12));

		for (const times of [spring, autumn]) {
			expect(new Set(times.map((time) => time.value)).size).toBe(96);
		}
		// 2:30 AM doesn't exist in Denver that day, but may at the Origin,
		// whose zone isn't known.
		expect(spring[10]).toEqual({
			value: "2026-03-08T02:30",
			label: "2:30 AM",
			disabled: false,
		});
		expect(autumn.filter((time) => time.label === "1:30 AM")).toHaveLength(1);
	});

	it("disables the hour the clocks skip at the Origin once its zone is known", () => {
		const times = (date: string) =>
			departureTimes(
				date,
				new Date(Date.UTC(2027, 2, 1, 19)),
				undefined,
				"America/Denver",
			);
		const skipped = (date: string) =>
			times(date)
				.filter((time) => time.disabled)
				.map((time) => time.label);

		expect(skipped("2027-03-14")).toEqual([
			"2:00 AM",
			"2:15 AM",
			"2:30 AM",
			"2:45 AM",
		]);
		expect(skipped("2027-03-13")).toEqual([]);
		// The autumn hour repeats instead: each wall clock exists.
		expect(
			departureTimes(
				"2026-11-01",
				new Date(Date.UTC(2026, 9, 25, 18)),
				undefined,
				"America/Denver",
			).filter((time) => time.disabled),
		).toEqual([]);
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
