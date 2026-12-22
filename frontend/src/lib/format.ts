import type { RiskFactor } from "@/api/types";
import { bandLevel } from "./thresholds";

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

/**
 * The number alone: tenths under 100 mi, where they still matter; whole miles
 * above. Miles too few to show are "<0.1", never "0".
 */
export function formatMileCount(miles: number): string {
	if (miles > 0 && miles < 0.05) return "<0.1";
	return (miles < 100 ? tenthMiles : wholeMiles).format(miles);
}

/** 47.89 → "47.9 mi", 534.2 → "534 mi", 0.04 → "<0.1 mi". */
export function formatMiles(miles: number): string {
	return `${formatMileCount(miles)} mi`;
}

const fixedTenthMiles = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
});

/**
 * Two mile counts set against each other, to the tenth (the precision Routes
 * are ranked at) wherever the usual digits would make them read the same:
 * 100.1 and 100.2 → "100.1", "100.2", not "100" twice.
 */
export function formatMileCountPair(a: number, b: number): [string, string] {
	const usual: [string, string] = [formatMileCount(a), formatMileCount(b)];
	if (usual[0] !== usual[1]) return usual;
	const tenths = (miles: number) =>
		miles > 0 && miles < 0.05 ? "<0.1" : fixedTenthMiles.format(miles);
	return [tenths(a), tenths(b)];
}

/** 29508 → "8 h 12 min", rounded to the minute. */
export function formatDuration(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (hours === 0) return `${rest} min`;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** 33720 → "9h 22m": formatDuration where room is tight. */
export function formatDurationShort(seconds: number): string {
	return formatDuration(seconds).replace(" h", "h").replace(" min", "m");
}

/** How much longer or shorter: seconds under a minute ("1 s"), else as formatDuration. */
export function formatDurationDifference(seconds: number): string {
	if (seconds >= 59.5) return formatDuration(seconds);
	const whole = Math.round(seconds);
	return whole === 0 ? "<1 s" : `${whole} s`;
}

const MISSING = "—";

/** A gust (not a Risk Factor): "51 mph". */
export function formatSpeed(mph: number | null): string {
	return mph === null ? MISSING : `${Math.round(mph)} mph`;
}

const FACTOR_FORMAT: Record<RiskFactor, { digits: number; unit: string }> = {
	wind: { digits: 0, unit: "mph" },
	rain: { digits: 2, unit: "in/hr" },
	snow: { digits: 2, unit: "in/hr" },
};

/**
 * A Risk Factor value as the driver reads it: wind in whole mph ("51 mph"),
 * rain and snow to the hundredth ("0.72 in/hr"). Where that rounding would
 * carry the value across a Risk Level edge (34.6 mph, Moderate, would read
 * "35 mph", High), it takes one more digit, cut short of the edge if need be:
 * 34.9996 mph reads "34.9 mph".
 */
export function formatFactorValue(
	factor: RiskFactor,
	value: number | null,
): string {
	if (value === null) return MISSING;
	const { digits, unit } = FACTOR_FORMAT[factor];
	const band = bandLevel(factor, value);
	const step = 10 ** (digits + 1);
	const text = [
		value.toFixed(digits),
		value.toFixed(digits + 1),
		(Math.floor(value * step) / step).toFixed(digits + 1),
		(Math.ceil(value * step) / step).toFixed(digits + 1),
	].find((shown) => bandLevel(factor, Number(shown)) === band);
	return `${text ?? value} ${unit}`;
}

/** "46°F", with a true minus sign below zero. */
export function formatTemperature(fahrenheit: number | null): string {
	if (fahrenheit === null) return MISSING;
	const degrees = Math.round(fahrenheit);
	return `${degrees < 0 ? "−" : ""}${Math.abs(degrees)}°F`;
}
