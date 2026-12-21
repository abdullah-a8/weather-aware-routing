/**
 * Departure Time travels as a naive "YYYY-MM-DDTHH:MM" wall-clock string in
 * the Origin's local time (the `datetime-local` format). The browser doesn't
 * know the Origin's zone, so the form checks bounds against the browser clock;
 * the API re-checks against the Origin's zone.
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

export function formatDepartureTime(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The first full hour strictly after `now`. */
export function nextFullHour(now: Date): string {
	const next = new Date(now);
	next.setMinutes(0, 0, 0);
	next.setHours(next.getHours() + 1);
	return formatDepartureTime(next);
}
