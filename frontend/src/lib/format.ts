const pounds = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** 42000 → "42,000". */
export function formatPounds(lb: number): string {
	return pounds.format(lb);
}

const calendarDate = new Intl.DateTimeFormat("en-US", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});

/** "2026-03-12" → "12 Mar 2026". A date has no zone, so it is read as UTC. */
export function formatCalendarDate(isoDate: string): string {
	const parts = calendarDate.formatToParts(new Date(`${isoDate}T00:00:00Z`));
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((p) => p.type === type)?.value;
	return `${part("day")} ${part("month")} ${part("year")}`;
}

const wholeMiles = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 0,
});
const tenthMiles = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
});

/** The number alone: tenths under 100 mi, where they still matter; whole miles above. */
export function formatMileCount(miles: number): string {
	return (miles < 100 ? tenthMiles : wholeMiles).format(miles);
}

/** 47.89 → "47.9 mi", 534.2 → "534 mi". */
export function formatMiles(miles: number): string {
	return `${formatMileCount(miles)} mi`;
}

/** 29508 → "8 h 12 min", rounded to the minute. */
export function formatDuration(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (hours === 0) return `${rest} min`;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const MISSING = "—";

/** Wind or gust: "51 mph". */
export function formatSpeed(mph: number | null): string {
	return mph === null ? MISSING : `${Math.round(mph)} mph`;
}

/** Rain or snow rate: "0.72 in/hr". */
export function formatRate(inchesPerHour: number | null): string {
	return inchesPerHour === null ? MISSING : `${inchesPerHour.toFixed(2)} in/hr`;
}

/** "46°F", with a true minus sign below zero. */
export function formatTemperature(fahrenheit: number | null): string {
	if (fahrenheit === null) return MISSING;
	const degrees = Math.round(fahrenheit);
	return `${degrees < 0 ? "−" : ""}${Math.abs(degrees)}°F`;
}
