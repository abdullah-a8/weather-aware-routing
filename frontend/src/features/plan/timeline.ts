import type { Checkpoint, RestStop, Route } from "@/api/types";
import { formatFactorValue } from "@/lib/format";
import { RISK_LEVELS } from "@/lib/risk";
import { windBandLevel } from "@/lib/thresholds";
import { formatZonedDay, zonedDayKey } from "@/lib/time";

export type TimelineRow =
	| { kind: "day"; key: string; label: string }
	| { kind: "checkpoint"; key: string; checkpoint: Checkpoint }
	| { kind: "rest"; key: string; stop: RestStop };

/**
 * A Route's Checkpoints in order, with each Rest Stop after the Checkpoints
 * before or at its mile (a Checkpoint at a Rest Stop is reached before the
 * rest), and a day heading wherever the local date changes.
 */
export function buildTimeline(
	route: Pick<Route, "checkpoints" | "rest_stops">,
): TimelineRow[] {
	const events: {
		mile: number;
		moment: string;
		zone: string;
		row: TimelineRow;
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
			row: { kind: "rest" as const, key: `r${i}`, stop },
		})),
	].sort((a, b) => a.mile - b.mile);

	const rows: TimelineRow[] = [];
	let day = "";
	for (const event of events) {
		const key = zonedDayKey(event.moment, event.zone);
		if (key !== day) {
			day = key;
			rows.push({
				kind: "day",
				key: `d${key}`,
				label: formatZonedDay(event.moment, event.zone),
			});
		}
		rows.push(event.row);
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
	const { governing_factor: factor, levels } = checkpoint;
	if (checkpoint.risk_level === "unknown" || !factor || !levels) return null;
	if (factor === "wind") {
		const mph = checkpoint.wind_mph ?? 0;
		const raised =
			RISK_LEVELS.indexOf(levels.wind) >
			RISK_LEVELS.indexOf(windBandLevel(mph));
		return `Wind ${formatFactorValue("wind", mph)}${raised ? " · load rule" : ""}`;
	}
	const rate =
		factor === "rain" ? checkpoint.rain_in_per_h : checkpoint.snow_in_per_h;
	const name = factor === "rain" ? "Rain" : "Snow";
	return `${name} ${formatFactorValue(factor, rate ?? 0)}`;
}
