import type { RestStop, Route } from "@/api/types";

export type TruckPosition =
	| { state: "driving"; mile: number }
	| { state: "resting"; mile: number; stop: RestStop }
	| { state: "arrived"; mile: number };

/** A Route's (hours after departure, road mile) schedule, prepared once per Route. */
export type TruckTimeline = {
	knots: readonly { hour: number; mile: number }[];
	rests: readonly { from: number; to: number; stop: RestStop }[];
	arrival: number;
	distanceMi: number;
};

const HOUR_MS = 3_600_000;

export function truckTimeline(
	route: Pick<
		Route,
		"checkpoints" | "rest_stops" | "arrival_utc" | "distance_mi"
	>,
	departureUtc: string,
): TruckTimeline {
	const start = Date.parse(departureUtc);
	const hoursAt = (utc: string) => (Date.parse(utc) - start) / HOUR_MS;
	const rests = route.rest_stops.map((stop) => {
		const from = hoursAt(stop.start_utc);
		return { from, to: from + stop.duration_s / 3600, stop };
	});
	const knots = [
		...route.checkpoints.map((c) => ({
			hour: hoursAt(c.eta_utc),
			mile: c.mile,
		})),
		...rests.flatMap(({ from, to, stop }) => [
			{ hour: from, mile: stop.mile },
			{ hour: to, mile: stop.mile },
		]),
		{ hour: hoursAt(route.arrival_utc), mile: route.distance_mi },
	].sort((a, b) => a.hour - b.hour || a.mile - b.mile);
	return {
		knots,
		rests,
		arrival: hoursAt(route.arrival_utc),
		distanceMi: route.distance_mi,
	};
}

/**
 * Where the truck is `hour` hours after the Departure Time: interpolated
 * between Checkpoint ETAs, parked for each Rest Stop, waiting at the
 * Destination after arrival.
 */
export function truckPositionAt(
	timeline: TruckTimeline,
	hour: number,
): TruckPosition {
	if (hour >= timeline.arrival) {
		return { state: "arrived", mile: timeline.distanceMi };
	}
	const rest = timeline.rests.find((r) => hour >= r.from && hour < r.to);
	if (rest) return { state: "resting", mile: rest.stop.mile, stop: rest.stop };

	const { knots } = timeline;
	if (knots.length === 0 || hour <= knots[0].hour) {
		return { state: "driving", mile: knots[0]?.mile ?? 0 };
	}
	let i = 1;
	while (i < knots.length - 1 && knots[i].hour < hour) i += 1;
	const a = knots[i - 1];
	const b = knots[i];
	const span = b.hour - a.hour;
	const mile =
		span === 0 ? b.mile : a.mile + ((hour - a.hour) / span) * (b.mile - a.mile);
	return { state: "driving", mile };
}
