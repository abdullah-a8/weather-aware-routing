import { formatZonedDay, zonedDayKey } from "@/lib/time";
import { parseDepartureTime } from "./departure-time";
import { departureWindow } from "./trip-schema";

/**
 * What the Departure Time picker offers. The value is a wall-clock string in
 * the Origin's local time ("YYYY-MM-DDTHH:MM"), so days and times here are
 * wall-clock too: calendar arithmetic in UTC, never in the browser's zone, so
 * a clock change in either zone can't skip or repeat a day or a time.
 *
 * The Origin's IANA zone is usually unknown here (the API finds it), so days
 * go by their date: the browser's "today" may not be the Origin's. When it is
 * known (the form starts from a Plan's Trip), days are named relative to the
 * Origin's today, and the wall-clock times its clocks skip are disabled.
 */

/** A day of the window: "2026-12-22", "Tue 22 Dec" (or "Tomorrow", "Tomorrow, Tue 22 Dec"). */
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

const RELATIVE = new Map([
	[-1, "Yesterday"],
	[0, "Today"],
	[1, "Tomorrow"],
]);

/**
 * "Wed 23 Dec", or in a known zone "Tomorrow", with its full name for screen
 * readers.
 */
function describeDay(
	date: string,
	now: Date,
	zone?: string | null,
): DepartureDay {
	const day = formatZonedDay(`${date}T00:00:00Z`, "UTC");
	if (!zone) return { date, label: day, name: day };
	const today = zonedDayKey(now, zone);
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

const wallClocks = new Map<string, Intl.DateTimeFormat>();

/** The wall clock in `zone` at `instant`, as "YYYY-MM-DDTHH:MM". */
function wallClockIn(instant: number, zone: string): string {
	let format = wallClocks.get(zone);
	if (!format) {
		format = new Intl.DateTimeFormat("en-CA", {
			timeZone: zone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		});
		wallClocks.set(zone, format);
	}
	const part = Object.fromEntries(
		format.formatToParts(instant).map((p) => [p.type, p.value]),
	);
	return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

/**
 * Whether `zone`'s clocks ever read `value`: not in the hour they skip in
 * spring. Tries the instants `value` would be at the zone's offset just
 * before and just after it.
 */
function existsIn(value: string, zone: string): boolean {
	const asUtc = Date.parse(`${value}:00Z`);
	const offset = (instant: number) =>
		Date.parse(`${wallClockIn(instant, zone)}:00Z`) - instant;
	return [asUtc - 86_400_000, asUtc + 86_400_000].some(
		(probe) => wallClockIn(asUtc - offset(probe), zone) === value,
	);
}

/** Whether the window allows `value` and, in a known zone, its clocks read it. */
function allowed(value: string, now: Date, zone?: string | null): boolean {
	const { earliest, latest } = departureWindow(now);
	return (
		value >= earliest && value <= latest && (!zone || existsIn(value, zone))
	);
}

/** The quarter hours of `date` that can be picked. */
function allowedSteps(date: string, now: Date, zone?: string | null): string[] {
	return STEPS.map((time) => `${date}T${time}`).filter((value) =>
		allowed(value, now, zone),
	);
}

/**
 * Every day of the window `departureWindow(now)` opens, first to last,
 * leaving out a first day on which no quarter hour is late enough.
 */
export function departureDays(now: Date, zone?: string | null): DepartureDay[] {
	const { earliest, latest } = departureWindow(now);
	let date = earliest.slice(0, 10);
	if (allowedSteps(date, now).length === 0) date = addDays(date, 1);
	const days: DepartureDay[] = [];
	for (const last = latest.slice(0, 10); date <= last; date = addDays(date, 1))
		days.push(describeDay(date, now, zone));
	return days;
}

/**
 * The quarter hours of `date`, those outside the window (or, in a known zone,
 * skipped by its clocks) disabled. `current`,
 * the value now in the form, is listed in its place even off the quarter hours
 * (e.g. 09:07), so the list always shows what is chosen.
 */
export function departureTimes(
	date: string,
	now: Date,
	current?: string,
	zone?: string | null,
): DepartureTimeOption[] {
	const values = STEPS.map((time) => `${date}T${time}`);
	if (current?.startsWith(`${date}T`) && !values.includes(current)) {
		values.push(current);
		values.sort();
	}
	return values.map((value) => ({
		value,
		label: formatClock(value.slice(11)),
		disabled: !allowed(value, now, zone),
	}));
}

/**
 * `value` moved to `date`, keeping its time where it can be picked, else at
 * the nearest quarter hour after it that can (before it, on the window's last
 * day).
 */
export function moveToDay(
	value: string,
	date: string,
	now: Date,
	zone?: string | null,
): string {
	const time = parseDepartureTime(value) ? value.slice(11) : FALLBACK_TIME;
	const moved = `${date}T${time}`;
	if (allowed(moved, now, zone)) return moved;
	const steps = allowedSteps(date, now, zone);
	return steps.find((step) => step > moved) ?? steps.at(-1) ?? moved;
}

/**
 * "Wed 23 Dec, 9:00 AM", or in a known zone "Today, 3:00 PM"; empty when
 * `value` isn't a time.
 */
export function departureLabel(
	value: string,
	now: Date,
	zone?: string | null,
): string {
	if (!parseDepartureTime(value)) return "";
	const day = describeDay(value.slice(0, 10), now, zone);
	return `${day.label}, ${formatClock(value.slice(11))}`;
}
