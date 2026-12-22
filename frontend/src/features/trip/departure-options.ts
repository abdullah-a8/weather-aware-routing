import { formatZonedDay, zonedDayKey } from "@/lib/time";
import { departureWindow, parseDepartureTime } from "./departure-time";

/**
 * What the Departure Time picker allows. The value is a wall-clock string in
 * the Origin's local time ("YYYY-MM-DDTHH:MM"), so days and times here are
 * wall-clock too: calendar arithmetic in UTC, never in the browser's zone, so
 * a clock change in either zone can't skip or repeat a day or a time.
 *
 * The Origin's IANA zone is usually unknown here (the API finds it), so days
 * go by their date: the browser's "today" may not be the Origin's. When it is
 * known (the form starts from a Plan's Trip), days are named relative to the
 * Origin's today, and the wall-clock times its clocks skip are refused.
 */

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

/** "Wed 23 Dec", or in a known zone "Tomorrow". */
function dayLabel(date: string, now: Date, zone?: string | null): string {
	if (zone) {
		const today = zonedDayKey(now, zone);
		for (const [offset, relative] of RELATIVE)
			if (addDays(today, offset) === date) return relative;
	}
	return formatZonedDay(`${date}T00:00:00Z`, "UTC");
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

/**
 * What is wrong with `value`, in the form's words, or null: not a time,
 * outside the window or, in a known zone, skipped by its clocks.
 */
export function departureProblem(
	value: string,
	now: Date,
	zone?: string | null,
): string | null {
	if (!parseDepartureTime(value)) return "Pick a departure time";
	const { earliest, latest } = departureWindow(now);
	if (value < earliest) return "Can't be more than an hour ago";
	if (value > latest) return "Must be within 14 days";
	if (zone && !existsIn(value, zone)) return "Clocks skip this time that day";
	return null;
}

/** The quarter hours of `date` that can be picked. */
function allowedSteps(date: string, now: Date, zone?: string | null): string[] {
	return STEPS.map((time) => `${date}T${time}`).filter(
		(value) => !departureProblem(value, now, zone),
	);
}

/**
 * The first and last day of the window `departureWindow(now)` opens, leaving
 * out a first day on which no quarter hour is late enough.
 */
export function departureDays(now: Date): { first: string; last: string } {
	const { earliest, latest } = departureWindow(now);
	const opens = earliest.slice(0, 10);
	return {
		first: allowedSteps(opens, now).length > 0 ? opens : addDays(opens, 1),
		last: latest.slice(0, 10),
	};
}

/**
 * "2026-12-22" as the browser-local date react-day-picker works with, and
 * back: by its year, month and day, never through UTC or an instant, so the
 * browser's zone and its clock changes can't move the day.
 */
export function toCalendarDate(day: string): Date {
	const [year, month, date] = day.split("-").map(Number);
	return new Date(year, month - 1, date);
}

export function fromCalendarDate(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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
	if (!departureProblem(moved, now, zone)) return moved;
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
	const day = dayLabel(value.slice(0, 10), now, zone);
	return `${day}, ${formatClock(value.slice(11))}`;
}
