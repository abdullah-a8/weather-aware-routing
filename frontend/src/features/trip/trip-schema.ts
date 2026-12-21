import { z } from "zod";
import type { CreatePlanRequest, Place, SamplingIntervalMi } from "@/api/types";
import { formatPounds } from "@/lib/format";
import {
	departureBounds,
	parseDepartureTime,
	tomorrowMorning,
} from "./departure-time";

export const DEFAULT_TARE_LB = 35_000;
export const MAX_GROSS_LB = 80_000;
export const SAMPLING_INTERVALS = [
	10, 25, 50,
] as const satisfies readonly SamplingIntervalMi[];
/** The API's window, judged in the Origin's zone. */
const MAX_DEPARTURE_PAST_MS = 60 * 60_000;
const MAX_DEPARTURE_AHEAD_MS = 14 * 24 * 60 * 60_000;

/** The wall-clock Departure Times the form lets through at `now`. */
export function departureWindow(now: Date) {
	return departureBounds(now, MAX_DEPARTURE_PAST_MS, MAX_DEPARTURE_AHEAD_MS);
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
			if (lb === null) return fail(`Enter the ${name} in pounds.`);
			// The input reports what is not whole pounds as NaN.
			if (Number.isNaN(lb)) return fail("Whole pounds only.");
			if (!Number.isInteger(lb)) return fail("Use whole pounds.");
			if (lb <= 0) return fail(`${name} must be more than 0 lb.`);
			return lb;
		});
}

/** Validation for a Trip; `now` is injectable so time rules are testable. */
export function createTripSchema(now: () => Date = () => new Date()) {
	const departureTime = z.string().transform((value, ctx) => {
		const fail = (message: string) => {
			ctx.addIssue({ code: "custom", message });
			return z.NEVER;
		};
		if (!parseDepartureTime(value)) return fail("Choose a Departure Time.");
		// Only what is out of the window in every zone; the API checks the
		// Origin's zone and its 422 is shown on this field.
		const { earliest, latest } = departureWindow(now());
		if (value < earliest)
			return fail("Departure Time can't be more than an hour ago.");
		if (value > latest)
			return fail("Choose a Departure Time within the next 14 days.");
		return value;
	});

	return z
		.object({
			origin: chosenPlace("Choose an Origin from the list."),
			destination: chosenPlace("Choose a Destination from the list."),
			departure_time: departureTime,
			load_weight_lb: pounds("Load Weight"),
			tare_weight_lb: pounds("Tare Weight"),
			sampling_interval_mi: z.union(
				SAMPLING_INTERVALS.map((mi) => z.literal(mi)),
			),
			hours_of_service: z.boolean(),
		})
		.superRefine((trip, ctx) => {
			const gross = trip.load_weight_lb + trip.tare_weight_lb;
			if (gross > MAX_GROSS_LB) {
				ctx.addIssue({
					code: "custom",
					path: ["load_weight_lb"],
					message: `Load + Tare is ${formatPounds(gross)} lb; the limit is ${formatPounds(MAX_GROSS_LB)} lb. Lower the Load Weight or the Tare Weight under Advanced.`,
				});
			}
			if (
				trip.origin.lat === trip.destination.lat &&
				trip.origin.lng === trip.destination.lng
			) {
				ctx.addIssue({
					code: "custom",
					path: ["destination"],
					message: "Choose a Destination different from the Origin.",
				});
			}
		});
}

export type TripSchema = ReturnType<typeof createTripSchema>;
export type ValidTrip = z.output<TripSchema>;

export function toCreatePlanRequest(trip: ValidTrip): CreatePlanRequest {
	return trip;
}
