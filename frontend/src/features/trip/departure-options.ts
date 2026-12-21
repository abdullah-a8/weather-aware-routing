import { formatZonedDay } from "@/lib/time";
import { parseDepartureTime } from "./departure-time";
import { departureWindow } from "./trip-schema";

/**
 * What the Departure Time picker offers. The value is a wall-clock string in
 * the Origin's local time ("YYYY-MM-DDTHH:MM"), so days and times here are
 * wall-clock too: calendar arithmetic in UTC, never in the browser's zone, so
 * a clock change in either zone can't skip or repeat a day or a time.
 */

/** A day of the window: "2026-12-22", "Tomorrow", "Tomorrow, Tue 22 Dec". */
export type DepartureDay = { date: string; label: string; name: string };

/** A time on a day: its value, "3:00 PM", and whether the window allows it. */
export type DepartureTimeOption = {
	value: string;
	label: string;
	disabled: boolean;
};

const STEP_MINUTES = 15;
/** Where a day without a time to keep starts, as the default does. */
const FALLBACK_TIME = "08:00";

const pad = (n: number) => String(n).padStart(2, "0");

/** "00:00", "00:15" … "23:45". */
const STEPS = Array.from({ length: (24 * 60) / STEP_MINUTES }, (_, i) => {
	const minutes = i * STEP_MINUTES;
	return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
});

/** "2026-12-22" moved by `days` calendar days. */
function addDays(date: string, days: number): string {
	const [year, month, day] = date.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, day + days))
		.toISOString()
		.slice(0, 10);
}

/** The browser's calendar day of `now`, as "YYYY-MM-DD". */
function localDate(now: Date): string {
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const RELATIVE = new Map([
	[-1, "Yesterday"],
	[0, "Today"],
	[1, "Tomorrow"],
]);

/** "Tomorrow" or "Wed 23 Dec", with its full name for screen readers. */
function describeDay(date: string, now: Date): DepartureDay {
	const day = formatZonedDay(`${date}T00:00:00Z`, "UTC");
	const today = localDate(now);
	for (const [offset, relative] of RELATIVE) {
		if (addDays(today, offset) === date)
			return { date, label: relative, name: `${relative}, ${day}` };
	}
	return { date, label: day, name: day };
}

/** "15:07" → "3:07 PM". */
function formatClock(time: string): string {
	const [hour, minute] = time.split(":").map(Number);
	return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? "AM" : "PM"}`;
}

/** The quarter hours of `date` that the window allows. */
function allowedSteps(date: string, now: Date): string[] {
	const { earliest, latest } = departureWindow(now);
	return STEPS.map((time) => `${date}T${time}`).filter(
		(value) => value >= earliest && value <= latest,
	);
}

/**
 * Every day of the window `departureWindow(now)` opens, first to last,
 * leaving out a first day on which no quarter hour is late enough.
 */
export function departureDays(now: Date): DepartureDay[] {
	const { earliest, latest } = departureWindow(now);
	let date = earliest.slice(0, 10);
	if (allowedSteps(date, now).length === 0) date = addDays(date, 1);
	const days: DepartureDay[] = [];
	for (const last = latest.slice(0, 10); date <= last; date = addDays(date, 1))
		days.push(describeDay(date, now));
	return days;
}

/**
 * The quarter hours of `date`, those outside the window disabled. `current`,
 * the value now in the form, is listed in its place even off the quarter hours
 * (e.g. 09:07), so the list always shows what is chosen.
 */
export function departureTimes(
	date: string,
	now: Date,
	current?: string,
): DepartureTimeOption[] {
	const { earliest, latest } = departureWindow(now);
	const values = STEPS.map((time) => `${date}T${time}`);
	if (current?.startsWith(`${date}T`) && !values.includes(current)) {
		values.push(current);
		values.sort();
	}
	return values.map((value) => ({
		value,
		label: formatClock(value.slice(11)),
		disabled: value < earliest || value > latest,
	}));
}

/**
 * `value` moved to `date`, keeping its time where the window allows it, else
 * at the nearest quarter hour it does (the first on the window's first day,
 * the last on its last).
 */
export function moveToDay(value: string, date: string, now: Date): string {
	const time = parseDepartureTime(value) ? value.slice(11) : FALLBACK_TIME;
	const moved = `${date}T${time}`;
	const { earliest, latest } = departureWindow(now);
	if (moved >= earliest && moved <= latest) return moved;
	const allowed = allowedSteps(date, now);
	return (moved < earliest ? allowed[0] : allowed.at(-1)) ?? moved;
}

/** "Today, 3:00 PM", "Wed 23 Dec, 9:00 AM"; empty when `value` isn't a time. */
export function departureLabel(value: string, now: Date): string {
	if (!parseDepartureTime(value)) return "";
	const day = describeDay(value.slice(0, 10), now);
	return `${day.label}, ${formatClock(value.slice(11))}`;
}
