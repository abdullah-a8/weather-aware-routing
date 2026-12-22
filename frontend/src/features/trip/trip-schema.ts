import { z } from "zod";
import type { CreatePlanRequest, Place, SamplingIntervalMi } from "@/api/types";
import { formatPounds } from "@/lib/format";
import { departureProblem } from "./departure-options";
import { tomorrowMorning } from "./departure-time";

export const DEFAULT_TARE_LB = 35_000;
export const MAX_GROSS_LB = 80_000;
export const SAMPLING_INTERVALS = [
	10, 25, 50,
] as const satisfies readonly SamplingIntervalMi[];

/** Whether the Gross Weight is over the limit; a missing weight counts as none. */
export function isOverGross(load: number | null, tare: number | null): boolean {
	return (load ?? 0) + (tare ?? 0) > MAX_GROSS_LB;
}

/** What the form holds. Field names match the API so its errors map 1:1. */
export type TripFormValues = {
	origin: Place | null;
	destination: Place | null;
	departure_time: string;
	load_weight_lb: number | null;
	tare_weight_lb: number | null;
	sampling_interval_mi: SamplingIntervalMi;
	hours_of_service: boolean;
};

export type TripFieldName = keyof TripFormValues;

/**
 * Departs tomorrow at 08:00: the browser doesn't know a typed Origin's zone,
 * and that time is in the future in every US zone (see `tomorrowMorning`).
 */
export function defaultTripValues(now: Date): TripFormValues {
	return {
		origin: null,
		destination: null,
		departure_time: tomorrowMorning(now),
		load_weight_lb: null,
		tare_weight_lb: DEFAULT_TARE_LB,
		sampling_interval_mi: 25,
		hours_of_service: true,
	};
}

const placeSchema = z.object({
	label: z.string(),
	lat: z.number(),
	lng: z.number(),
});

function chosenPlace(message: string) {
	return placeSchema.nullable().transform((place, ctx) => {
		if (place) return place;
		ctx.addIssue({ code: "custom", message });
		return z.NEVER;
	});
}

function pounds(name: string) {
	return z
		.union([z.number(), z.nan()])
		.nullable()
		.transform((lb, ctx) => {
			const fail = (message: string) => {
				ctx.addIssue({ code: "custom", message });
				return z.NEVER;
			};
			if (lb === null) return fail(`Enter the ${name} in pounds`);
			// The input reports what is not whole pounds as NaN.
			if (Number.isNaN(lb)) return fail("Whole pounds only");
			if (!Number.isInteger(lb)) return fail("Whole pounds only");
			if (lb <= 0) return fail("Must be more than 0 lb");
			return lb;
		});
}

/**
 * Validation for a Trip; `now` is injectable so time rules are testable, and
 * `originZone` tells the Origin's IANA zone while it is known.
 */
export function createTripSchema(
	now: () => Date = () => new Date(),
	originZone: () => string | null = () => null,
) {
	const departureTime = z.string().superRefine((value, ctx) => {
		// The Origin's zone unknown, only what no zone could accept; the API
		// judges the rest and its 422 is shown on this field.
		const problem = departureProblem(value, now(), originZone());
		if (problem) ctx.addIssue({ code: "custom", message: problem });
	});

	return z
		.object({
			origin: chosenPlace("Pick a start from the list"),
			destination: chosenPlace("Pick a destination from the list"),
			departure_time: departureTime,
			load_weight_lb: pounds("load"),
			tare_weight_lb: pounds("tare weight"),
			sampling_interval_mi: z.union(
				SAMPLING_INTERVALS.map((mi) => z.literal(mi)),
			),
			hours_of_service: z.boolean(),
		})
		.superRefine((trip, ctx) => {
			const gross = trip.load_weight_lb + trip.tare_weight_lb;
			if (isOverGross(trip.load_weight_lb, trip.tare_weight_lb)) {
				ctx.addIssue({
					code: "custom",
					path: ["load_weight_lb"],
					message: `${formatPounds(gross)} lb gross is over the ${formatPounds(MAX_GROSS_LB)} lb limit. Lower the load or the tare.`,
				});
			}
			if (
				trip.origin.lat === trip.destination.lat &&
				trip.origin.lng === trip.destination.lng
			) {
				ctx.addIssue({
					code: "custom",
					path: ["destination"],
					message: "Pick a destination other than the start",
				});
			}
		});
}

export type TripSchema = ReturnType<typeof createTripSchema>;
export type ValidTrip = z.output<TripSchema>;

export function toCreatePlanRequest(trip: ValidTrip): CreatePlanRequest {
	return trip;
}
