import { ApiError } from "@/api/http";
import type { TripFieldName } from "./trip-schema";

export type PlanErrorDescription = {
	/** The form field to mark, when the API named one the form shows. */
	field: TripFieldName | null;
	title: string;
	message: string;
};

const FORM_FIELDS: readonly TripFieldName[] = [
	"origin",
	"destination",
	"departure_time",
	"load_weight_lb",
	"tare_weight_lb",
	"sampling_interval_mi",
	"hours_of_service",
];

/** Turns a failed `POST /api/plans` into what the driver should read and fix. */
export function describePlanError(error: unknown): PlanErrorDescription {
	if (error instanceof ApiError) {
		if (error.status === 429) {
			return {
				field: null,
				title: "Too many plans in a short time",
				message: `The planner allows 10 plans a minute and 100 a day. Try again in ${formatWait(error.retryAfterSeconds)}.`,
			};
		}
		if (error.status === 0) {
			return {
				field: null,
				title: "Can't reach the planner",
				message: "Check your connection, then try again.",
			};
		}
		if (error.status >= 400 && error.status < 500) {
			const field = toFormField(error.field);
			return field
				? {
						field,
						title: "Check the highlighted field",
						message: error.message,
					}
				: {
						field: null,
						title: "Couldn't plan this Trip",
						message: error.message,
					};
		}
		const outage = OUTAGE_HINTS.get(error.code);
		if (error.status === 503 && outage !== undefined) {
			return {
				field: null,
				title: GENERIC_TITLE,
				message: outage ? `${error.message} ${outage}` : error.message,
			};
		}
	}
	return {
		field: null,
		title: GENERIC_TITLE,
		message: "Something went wrong while planning. Try again in a moment.",
	};
}

const GENERIC_TITLE = "Couldn't create the Plan";

/** 503 codes whose API message the driver can act on, with what to add to it. */
const OUTAGE_HINTS: ReadonlyMap<string, string> = new Map([
	["routing_unavailable", "The recorded Scenarios still work without it."],
	["forecast_busy", ""],
	["place_search_unavailable", ""],
]);

/** "origin.lat" → "origin"; unknown names → null. */
function toFormField(field: string | null): TripFieldName | null {
	const head = field?.split(".")[0];
	return FORM_FIELDS.find((name) => name === head) ?? null;
}

function formatWait(seconds: number | null): string {
	if (seconds === null) return "a minute";
	if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
	const minutes = Math.ceil(seconds / 60);
	return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
