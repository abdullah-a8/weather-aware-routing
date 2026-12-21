/**
 * PENDING API TYPES — hand-written stand-ins for endpoints that are not yet in
 * `backend/openapi.json`, taken from the HTTP contract in the project brief.
 *
 * When the backend publishes them: run `pnpm gen:api`, point each alias below
 * at `components["schemas"][...]` from `./schema.gen`, fix any type errors the
 * compiler then reports, and delete this file. Nothing else defines API shapes.
 */

/** A chosen location. `lat`/`lng` are WGS84 degrees. */
export type Place = {
	label: string;
	lat: number;
	lng: number;
};

/** `GET /api/places/suggest?q=<text>` (q ≥ 3 chars, US only). */
export type PlaceSuggestion = Place & { id: string };
export type PlaceSuggestResponse = { suggestions: PlaceSuggestion[] };

export type SamplingIntervalMi = 10 | 25 | 50;

/** `POST /api/plans` request body. */
export type CreatePlanRequest = {
	origin: Place;
	destination: Place;
	/** "YYYY-MM-DDTHH:MM", naive, in the Origin's local time. */
	departure_time: string;
	load_weight_lb: number;
	tare_weight_lb: number;
	sampling_interval_mi: SamplingIntervalMi;
	hours_of_service: boolean;
	scenario: string | null;
};

/**
 * `POST /api/plans` → 201 Plan. Only the field the planner reads; the Plan
 * view owns the full payload.
 */
export type CreatePlanResponse = { id: string };

/**
 * The API's one error shape: a machine code and a human message; validation
 * errors also name the request field (e.g. "load_weight_lb").
 */
export type ApiErrorBody = {
	code: string;
	message: string;
	field?: string | null;
};
