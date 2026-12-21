import { z } from "zod";
import type {
	CreatePlanRequest,
	Place,
	SamplingIntervalMi,
} from "@/api/types.pending";
import { formatPounds } from "@/lib/format";
import { nextFullHour, parseDepartureTime } from "./departure-time";

export const DEFAULT_TARE_LB = 35_000;
export const MAX_GROSS_LB = 80_000;
export const SAMPLING_INTERVALS = [
	10, 25, 50,
] as const satisfies readonly SamplingIntervalMi[];
export const MAX_DEPARTURE_PAST_MS = 60 * 60_000;
export const MAX_DEPARTURE_AHEAD_MS = 14 * 24 * 60 * 60_000;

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

export function defaultTripValues(now: Date): TripFormValues {
	return {
		origin: null,
		destination: null,
		departure_time: nextFullHour(now),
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
		.number()
		.nullable()
		.transform((lb, ctx) => {
			const fail = (message: string) => {
				ctx.addIssue({ code: "custom", message });
				return z.NEVER;
			};
			if (lb === null || Number.isNaN(lb))
				return fail(`Enter the ${name} in pounds.`);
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
		const departure = parseDepartureTime(value);
		if (!departure) return fail("Choose a Departure Time.");
		const offset = departure.getTime() - now().getTime();
		if (offset < -MAX_DEPARTURE_PAST_MS)
			return fail("Departure Time can't be more than an hour ago.");
		if (offset > MAX_DEPARTURE_AHEAD_MS)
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
					message: `Gross Weight would be ${formatPounds(gross)} lb. Load + Tare must be ${formatPounds(MAX_GROSS_LB)} lb or less.`,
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
	return { ...trip, scenario: null };
}
