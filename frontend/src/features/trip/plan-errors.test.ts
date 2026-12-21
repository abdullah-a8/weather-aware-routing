import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/http";
import { describePlanError } from "./plan-errors";

const apiError = (init: ConstructorParameters<typeof ApiError>[0]) =>
	new ApiError(init);

describe("describePlanError", () => {
	it("puts a validation error on the field it names", () => {
		expect(
			describePlanError(
				apiError({
					status: 422,
					code: "validation_error",
					message: "Departure Time is outside the forecast range.",
					field: "departure_time",
				}),
			),
		).toEqual({
			field: "departure_time",
			title: "Check the highlighted field",
			message: "Departure Time is outside the forecast range.",
		});
	});

	it("maps a nested field such as origin.lat to its form field", () => {
		expect(
			describePlanError(
				apiError({
					status: 422,
					code: "validation_error",
					message: "Origin must be in the United States.",
					field: "origin.lat",
				}),
			).field,
		).toBe("origin");
	});

	it("keeps a validation error on an unknown field as a form-level message", () => {
		expect(
			describePlanError(
				apiError({
					status: 400,
					code: "no_route",
					message: "No truck route connects these places.",
					field: "route",
				}),
			),
		).toEqual({
			field: null,
			title: "Couldn't plan this Trip",
			message: "No truck route connects these places.",
		});
	});

	it.each([
		[40, "Try again in 40 seconds."],
		[1, "Try again in 1 second."],
		[90, "Try again in 2 minutes."],
		[null, "Try again in a minute."],
	])("tells how long to wait after a rate limit (%s s)", (seconds, wait) => {
		expect(
			describePlanError(
				apiError({
					status: 429,
					code: "rate_limited",
					message: "Too many requests.",
					retryAfterSeconds: seconds,
				}),
			),
		).toEqual({
			field: null,
			title: "Too many plans in a short time",
			message: `The planner allows 10 plans a minute and 100 a day. ${wait}`,
		});
	});

	it("explains an unreachable server", () => {
		expect(
			describePlanError(apiError({ status: 0, code: "network", message: "x" })),
		).toEqual({
			field: null,
			title: "Can't reach the planner",
			message: "Check your connection, then try again.",
		});
	});

	it("passes on the routing outage message and points to the Scenarios", () => {
		expect(
			describePlanError(
				apiError({
					status: 503,
					code: "routing_unavailable",
					message:
						"The truck routing service is unavailable right now. Please try again shortly.",
				}),
			),
		).toEqual({
			field: null,
			title: "Couldn't create the Plan",
			message:
				"The truck routing service is unavailable right now. Please try again shortly. The recorded Scenarios still work without it.",
		});
	});

	it.each([
		[
			"forecast_busy",
			"The weather service is busy. Please try again in a minute.",
		],
		[
			"place_search_unavailable",
			"Place search is unavailable right now. Please try again shortly.",
		],
	])("passes on the API's message for %s", (code, message) => {
		expect(describePlanError(apiError({ status: 503, code, message }))).toEqual(
			{ field: null, title: "Couldn't create the Plan", message },
		);
	});

	it.each([
		apiError({ status: 503, code: "http_503", message: "Service Unavailable" }),
		apiError({
			status: 500,
			code: "internal_error",
			message: "Something went wrong on our side.",
		}),
		new Error("boom"),
	])("falls back to a generic message", (error) => {
		expect(describePlanError(error)).toEqual({
			field: null,
			title: "Couldn't create the Plan",
			message: "Something went wrong while planning. Try again in a moment.",
		});
	});
});
