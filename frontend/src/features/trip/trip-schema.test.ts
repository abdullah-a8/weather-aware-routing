import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	createTripSchema,
	defaultTripValues,
	type TripFormValues,
	toCreatePlanRequest,
} from "./trip-schema";

// 21 Dec 2026, 12:30:20 in the browser's local time.
const NOW = new Date(2026, 11, 21, 12, 30, 20);
const schema = createTripSchema(() => NOW);

const DENVER = { label: "Denver, CO", lat: 39.7392, lng: -104.9903 };
const SLC = { label: "Salt Lake City, UT", lat: 40.7608, lng: -111.891 };

function trip(overrides: Partial<TripFormValues> = {}): TripFormValues {
	return {
		origin: DENVER,
		destination: SLC,
		departure_time: "2026-12-21T14:00",
		load_weight_lb: 42_000,
		tare_weight_lb: 35_000,
		sampling_interval_mi: 25,
		hours_of_service: true,
		...overrides,
	};
}

/** The message on each failing field, e.g. { load_weight_lb: "..." }. */
function errors(values: TripFormValues): Record<string, string> {
	const result = schema.safeParse(values);
	if (result.success) return {};
	return Object.fromEntries(
		result.error.issues.map((issue) => [issue.path.join("."), issue.message]),
	);
}

describe("Trip defaults", () => {
	it("departs tomorrow at 08:00 with a 35,000 lb Tare, 25 mi sampling and Hours of Service on", () => {
		expect(defaultTripValues(NOW)).toEqual({
			origin: null,
			destination: null,
			departure_time: "2026-12-22T08:00",
			load_weight_lb: null,
			tare_weight_lb: 35_000,
			sampling_interval_mi: 25,
			hours_of_service: true,
		});
	});

	it("rolls the default departure over the year end", () => {
		const lateEvening = new Date(2026, 11, 31, 23, 15);
		expect(defaultTripValues(lateEvening).departure_time).toBe(
			"2027-01-01T08:00",
		);
	});
});

describe("Trip validation", () => {
	it("accepts a complete Trip", () => {
		expect(errors(trip())).toEqual({});
	});

	it("requires an Origin and a Destination chosen from the list", () => {
		expect(errors(trip({ origin: null, destination: null }))).toEqual({
			origin: "Choose an Origin from the list.",
			destination: "Choose a Destination from the list.",
		});
	});

	it("rejects the same place as Origin and Destination", () => {
		expect(errors(trip({ destination: { ...DENVER } }))).toEqual({
			destination: "Choose a Destination different from the Origin.",
		});
	});

	describe("Load Weight", () => {
		it("is required", () => {
			expect(errors(trip({ load_weight_lb: null }))).toEqual({
				load_weight_lb: "Enter the Load Weight in pounds.",
			});
		});

		it.each([0, -5])("must be more than 0 lb (%i)", (load) => {
			expect(errors(trip({ load_weight_lb: load }))).toEqual({
				load_weight_lb: "Load Weight must be more than 0 lb.",
			});
		});

		it("must be whole pounds", () => {
			expect(errors(trip({ load_weight_lb: 1000.5 }))).toEqual({
				load_weight_lb: "Use whole pounds.",
			});
		});
	});

	describe("Tare Weight", () => {
		it("is required", () => {
			expect(errors(trip({ tare_weight_lb: null }))).toEqual({
				tare_weight_lb: "Enter the Tare Weight in pounds.",
			});
		});

		it("must be more than 0 lb", () => {
			expect(errors(trip({ tare_weight_lb: 0 }))).toEqual({
				tare_weight_lb: "Tare Weight must be more than 0 lb.",
			});
		});
	});

	describe("Gross Weight limit", () => {
		it("allows exactly 80,000 lb", () => {
			expect(
				errors(trip({ load_weight_lb: 45_000, tare_weight_lb: 35_000 })),
			).toEqual({});
		});

		it("rejects one pound over 80,000 lb, on the Load Weight", () => {
			expect(
				errors(trip({ load_weight_lb: 45_001, tare_weight_lb: 35_000 })),
			).toEqual({
				load_weight_lb:
					"Load + Tare is 80,001 lb; the limit is 80,000 lb. Lower the Load Weight or the Tare Weight under Advanced.",
			});
		});
	});

	describe("Departure Time", () => {
		it("is required", () => {
			expect(errors(trip({ departure_time: "" }))).toEqual({
				departure_time: "Choose a Departure Time.",
			});
		});

		it("may be an hour in the past", () => {
			expect(errors(trip({ departure_time: "2026-12-21T11:30" }))).toEqual({});
		});

		it("may be 14 days ahead", () => {
			expect(errors(trip({ departure_time: "2027-01-04T12:30" }))).toEqual({});
		});
	});
});

/**
 * The browser can't know the Origin's zone, so the form only refuses a
 * Departure Time that is out of the window in every zone on Earth (UTC-12 to
 * UTC+14); the API judges it in the Origin's zone and its 422 lands on the field.
 */
describe.each([
	"America/New_York",
	"Pacific/Honolulu",
	"Asia/Karachi",
])("Departure Time window with the browser in %s", (browserZone) => {
	const zoneBefore = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = browserZone;
	});
	afterAll(() => {
		process.env.TZ = zoneBefore;
	});

	// 21 Dec 2026, 17:00 UTC: noon in New York, 10:00 in Denver.
	const instant = () =>
		createTripSchema(() => new Date(Date.UTC(2026, 11, 21, 17)));
	const departureErrors = (departure_time: string) => {
		const result = instant().safeParse(trip({ departure_time }));
		return result.success ? [] : result.error.issues.map((i) => i.message);
	};

	it("accepts 10:00 for a Denver Origin, which is now there", () => {
		expect(departureErrors("2026-12-21T10:00")).toEqual([]);
	});

	it("accepts the earliest time the API could accept: an hour ago at UTC-12", () => {
		expect(departureErrors("2026-12-21T04:00")).toEqual([]);
	});

	it("refuses a time more than an hour ago in every zone", () => {
		expect(departureErrors("2026-12-21T03:59")).toEqual([
			"Departure Time can't be more than an hour ago.",
		]);
	});

	it("accepts the latest time the API could accept: 14 days ahead at UTC+14", () => {
		expect(departureErrors("2027-01-05T07:00")).toEqual([]);
	});

	it("refuses a time more than 14 days ahead in every zone", () => {
		expect(departureErrors("2027-01-05T07:01")).toEqual([
			"Choose a Departure Time within the next 14 days.",
		]);
	});
});

describe("toCreatePlanRequest", () => {
	it("builds the POST /api/plans body from a valid Trip", () => {
		const parsed = schema.parse(trip({ sampling_interval_mi: 10 }));

		expect(toCreatePlanRequest(parsed)).toEqual({
			origin: DENVER,
			destination: SLC,
			departure_time: "2026-12-21T14:00",
			load_weight_lb: 42_000,
			tare_weight_lb: 35_000,
			sampling_interval_mi: 10,
			hours_of_service: true,
		});
	});
});
