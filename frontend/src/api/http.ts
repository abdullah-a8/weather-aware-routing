/**
 * Turns `openapi-fetch` results into data or an `ApiError`. Every failure
 * surfaces as an `ApiError`, except aborts, which TanStack Query expects to
 * see as-is. The API always answers errors as `{code, message, field}`.
 */
export class ApiError extends Error {
	readonly status: number;
	readonly code: string;
	/** Request field a validation error is about, e.g. "load_weight_lb". */
	readonly field: string | null;
	/** From the Retry-After header of a 429. */
	readonly retryAfterSeconds: number | null;

	constructor(init: {
		status: number;
		code: string;
		message: string;
		field?: string | null;
		retryAfterSeconds?: number | null;
	}) {
		super(init.message);
		this.name = "ApiError";
		this.status = init.status;
		this.code = init.code;
		this.field = init.field ?? null;
		this.retryAfterSeconds = init.retryAfterSeconds ?? null;
	}
}

type FetchResult<T> = { data?: T; error?: unknown; response: Response };

/** The data of a successful call, or an `ApiError` describing the failure. */
export async function unwrap<T>(call: Promise<FetchResult<T>>): Promise<T> {
	let result: FetchResult<T>;
	try {
		result = await call;
	} catch (error) {
		if (isRecord(error) && error.name === "AbortError") throw error;
		throw new ApiError({
			status: 0,
			code: "network",
			message: "The server could not be reached.",
		});
	}
	const { data, error, response } = result;
	if (response.ok && data !== undefined) return data;
	throw toApiError(response, error);
}

function toApiError(response: Response, body: unknown): ApiError {
	const base = {
		status: response.status,
		code: `http_${response.status}`,
		message: response.statusText || `Request failed (${response.status}).`,
		retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
	};
	if (
		isRecord(body) &&
		typeof body.code === "string" &&
		typeof body.message === "string"
	) {
		const field = typeof body.field === "string" ? body.field : null;
		return new ApiError({
			...base,
			code: body.code,
			message: body.message,
			field,
		});
	}
	return new ApiError(base);
}

/** Retry-After is either delay-seconds or an HTTP date. */
function parseRetryAfter(value: string | null): number | null {
	if (!value) return null;
	const seconds = Number(value);
	if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
	const date = Date.parse(value);
	return Number.isNaN(date)
		? null
		: Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}
