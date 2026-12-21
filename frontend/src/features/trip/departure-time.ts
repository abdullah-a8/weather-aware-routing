/**
 * Departure Time travels as a naive "YYYY-MM-DDTHH:MM" wall-clock string in
 * the Origin's local time (the `datetime-local` format). The browser doesn't
 * know the Origin's zone, so the form only refuses a time outside the window in
 * every zone (see `departureBounds`); the API judges it in the Origin's zone.
 */
const PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function parseDepartureTime(value: string): Date | null {
	const match = PATTERN.exec(value);
	if (!match) return null;
	const [year, month, day, hour, minute] = match.slice(1).map(Number);
	const date = new Date(year, month - 1, day, hour, minute);
	// Reject roll-overs such as 2026-02-30.
	return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function formatDepartureTime(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const HOUR_MS = 3_600_000;

/**
 * The default before the Origin's zone is known: tomorrow at 08:00 on the
 * browser's calendar. Even from the westernmost zone (UTC-12) late at night,
 * that is still ahead of every US state's clock, so the API never refuses it
 * as past, as "the next full hour" would for an Origin east of the browser.
 */
export function tomorrowMorning(now: Date): string {
	const next = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate() + 1,
		8,
	);
	return formatDepartureTime(next);
}

/**
 * The first full hour strictly after `now` on the clocks of `timeZone` that
 * means only a future moment: the API reads a repeated wall-clock time (the
 * hour clocks fall back over) as its first occurrence.
 */
export function nextFullHourIn(now: Date, timeZone: string): string {
	const minute = Number(zonedPart(now, timeZone, "minute"));
	const intoHourMs =
		minute * 60_000 + now.getUTCSeconds() * 1000 + now.getUTCMilliseconds();
	// Instant arithmetic, so an hour the clocks skip in spring is skipped too.
	let next = now.getTime() - intoHourMs + HOUR_MS;
	// The same reading an hour earlier: this is the repeat, its first is past.
	while (wallClockIn(next, timeZone) === wallClockIn(next - HOUR_MS, timeZone))
		next += HOUR_MS;
	return wallClockIn(next, timeZone);
}

function wallClockIn(instant: number, timeZone: string): string {
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		zonedPart(new Date(instant), timeZone, type);
	return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

function zonedPart(
	instant: Date,
	timeZone: string,
	type: Intl.DateTimeFormatPartTypes,
): string {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(instant);
	return parts.find((p) => p.type === type)?.value ?? "";
}
/** Offsets of the westernmost (UTC-12) and easternmost (UTC+14) zones. */
const WESTMOST_OFFSET_MS = -12 * HOUR_MS;
const EASTMOST_OFFSET_MS = 14 * HOUR_MS;

/** The wall-clock reading of `instant` in UTC, to the minute. */
function utcWallClock(instant: number): string {
	return new Date(instant).toISOString().slice(0, 16);
}

/**
 * The earliest and latest wall-clock Departure Times that some zone could
 * still accept, given the API's window of `pastMs` before and `aheadMs` after
 * `now`. Inclusive; they compare as strings, like the values themselves.
 */
export function departureBounds(
	now: Date,
	pastMs: number,
	aheadMs: number,
): { earliest: string; latest: string } {
	const at = now.getTime();
	return {
		earliest: utcWallClock(at - pastMs + WESTMOST_OFFSET_MS),
		latest: utcWallClock(at + aheadMs + EASTMOST_OFFSET_MS),
	};
}
