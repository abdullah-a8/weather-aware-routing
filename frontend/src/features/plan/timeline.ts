import type { Checkpoint, RestStop, Route } from "@/api/types";
import {
	formatFactorValue,
	formatSpeed,
	formatTemperature,
} from "@/lib/format";
import { RISK_LEVELS } from "@/lib/risk";
import { windBandLevel } from "@/lib/thresholds";
import {
	formatZonedClock,
	formatZonedDay,
	zoneAbbreviation,
	zonedDayKey,
} from "@/lib/time";

/** A row's local clock time ("8:00 AM"), and its zone only where it differs from its day's. */
type Clock = { time: string; zone: string | null };

type EventRow =
	| { kind: "checkpoint"; key: string; checkpoint: Checkpoint }
	| { kind: "rest"; key: string; stop: RestStop; index: number };

export type TimelineRow =
	| { kind: "day"; key: string; label: string; zone: string }
	| (EventRow & Clock);

/**
 * A Route's Checkpoints in order, with each Rest Stop after the Checkpoints
 * before or at its mile (a Checkpoint at a Rest Stop is reached before the
 * rest), and a day heading wherever the local date changes. The heading
 * names the zone ("MDT"); a row names its own only on a Route that crosses
 * into another.
 */
export function buildTimeline(
	route: Pick<Route, "checkpoints" | "rest_stops">,
): TimelineRow[] {
	const events: {
		mile: number;
		moment: string;
		zone: string;
		row: EventRow;
	}[] = [
		...route.checkpoints.map((checkpoint) => ({
			mile: checkpoint.mile,
			moment: checkpoint.eta_utc,
			zone: checkpoint.time_zone,
			row: {
				kind: "checkpoint" as const,
				key: `c${checkpoint.index}`,
				checkpoint,
			},
		})),
		...route.rest_stops.map((stop, i) => ({
			// Just past its mile, so a Checkpoint at the same mile comes first.
			mile: stop.mile + 1e-6,
			moment: stop.start_utc,
			zone: stop.time_zone,
			row: { kind: "rest" as const, key: `r${i}`, stop, index: i },
		})),
	].sort((a, b) => a.mile - b.mile);

	const rows: TimelineRow[] = [];
	let day = "";
	let dayZone = "";
	for (const event of events) {
		const key = zonedDayKey(event.moment, event.zone);
		const zone = zoneAbbreviation(event.moment, event.zone);
		if (key !== day) {
			day = key;
			dayZone = zone;
			rows.push({
				kind: "day",
				key: `d${key}`,
				label: formatZonedDay(event.moment, event.zone),
				zone,
			});
		}
		rows.push({
			...event.row,
			time: formatZonedClock(event.moment, event.zone),
			zone: zone === dayZone ? null : zone,
		});
	}
	return rows;
}

export function restStopName(kind: RestStop["kind"]): string {
	return kind === "break" ? "30-minute break" : "10-hour rest";
}

/**
 * "Wind 51 mph · load rule": the Governing Factor and its value, noting when
 * the Load Rules raised the wind above the level its speed has on its own.
 */
export function describeGoverningFactor(checkpoint: Checkpoint): string | null {
	return describe(checkpoint, false);
}

/**
 * A Checkpoint's weather in one short line, the Governing Factor first:
 * "Wind 40 mph, gusts 67 · load rule · 53°F". Gusts join the wind they
 * outblow; rain or snow shows only while it falls.
 */
export function describeConditions(checkpoint: Checkpoint): string | null {
	const head = describe(checkpoint, true);
	if (head === null) return null;
	const parts = [head];
	for (const factor of ["rain", "snow"] as const) {
		const rate = precipitation(checkpoint, factor);
		if (factor !== checkpoint.governing_factor && rate >= FALLING)
			parts.push(`${factor} ${formatFactorValue(factor, rate)}`);
	}
	if (
		checkpoint.temperature_f !== null &&
		checkpoint.temperature_f !== undefined
	)
		parts.push(formatTemperature(checkpoint.temperature_f));
	return parts.join(" · ");
}

/**
 * The readings the Governing Factor line leaves out, named for the map's
 * card: the wind where it isn't the reason, the gusts, rain or snow while it
 * falls, and the temperature. None for an Unknown Checkpoint.
 */
export function checkpointReadings(
	checkpoint: Checkpoint,
): [label: string, value: string][] {
	const factor = checkpoint.governing_factor;
	if (checkpoint.risk_level === "unknown" || !factor) return [];
	const readings: [string, string][] = [];
	if (factor !== "wind")
		readings.push(["Wind", formatFactorValue("wind", checkpoint.wind_mph)]);
	if (checkpoint.gust_mph !== null)
		readings.push(["Gust", formatSpeed(checkpoint.gust_mph)]);
	for (const other of ["rain", "snow"] as const) {
		const rate = precipitation(checkpoint, other);
		if (other !== factor && rate >= FALLING)
			readings.push([
				other === "rain" ? "Rain" : "Snow",
				formatFactorValue(other, rate),
			]);
	}
	if (checkpoint.temperature_f !== null)
		readings.push(["Temp", formatTemperature(checkpoint.temperature_f)]);
	return readings;
}

/** Less than this rounds to "0.00 in/hr": nothing worth naming. */
const FALLING = 0.005;

function describe(checkpoint: Checkpoint, withGusts: boolean): string | null {
	const { governing_factor: factor, levels } = checkpoint;
	if (checkpoint.risk_level === "unknown" || !factor || !levels) return null;
	if (factor === "wind") {
		const mph = checkpoint.wind_mph ?? 0;
		const raised =
			RISK_LEVELS.indexOf(levels.wind) >
			RISK_LEVELS.indexOf(windBandLevel(mph));
		const gust = Math.round(checkpoint.gust_mph ?? 0);
		const gusts = withGusts && gust > Math.round(mph) ? `, gusts ${gust}` : "";
		return `Wind ${formatFactorValue("wind", mph)}${gusts}${raised ? " · load rule" : ""}`;
	}
	const name = factor === "rain" ? "Rain" : "Snow";
	return `${name} ${formatFactorValue(factor, precipitation(checkpoint, factor))}`;
}

function precipitation(checkpoint: Checkpoint, factor: "rain" | "snow") {
	return (
		(factor === "rain" ? checkpoint.rain_in_per_h : checkpoint.snow_in_per_h) ??
		0
	);
}
