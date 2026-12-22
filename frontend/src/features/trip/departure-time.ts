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
/** The API's window, judged in the Origin's zone. */
const MAX_DEPARTURE_PAST_MS = HOUR_MS;
const MAX_DEPARTURE_AHEAD_MS = 14 * 24 * HOUR_MS;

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

/** The wall-clock Departure Times the form lets through at `now`. */
export function departureWindow(now: Date) {
	return departureBounds(now, MAX_DEPARTURE_PAST_MS, MAX_DEPARTURE_AHEAD_MS);
}
