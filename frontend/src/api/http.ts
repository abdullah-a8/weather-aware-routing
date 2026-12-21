/**
 * Minimal JSON transport for endpoints not yet in the generated schema (see
 * types.pending.ts). Every failure surfaces as an `ApiError`, except aborts,
 * which TanStack Query expects to see as-is.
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

type Options = { signal?: AbortSignal };

export function getJson<T>(path: string, options: Options = {}): Promise<T> {
	return request<T>(path, { method: "GET", signal: options.signal });
}

export function postJson<T>(
	path: string,
	body: unknown,
	options: Options = {},
): Promise<T> {
	return request<T>(path, {
		method: "POST",
		body: JSON.stringify(body),
		headers: { "Content-Type": "application/json" },
		signal: options.signal,
	});
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
	let response: Response;
	try {
		response = await fetch(path, {
			...init,
			headers: { Accept: "application/json", ...init.headers },
		});
	} catch (error) {
		if (isRecord(error) && error.name === "AbortError") throw error;
		throw new ApiError({
			status: 0,
			code: "network",
			message: "The server could not be reached.",
		});
	}
	if (!response.ok) throw await toApiError(response);
	return (await response.json()) as T;
}

async function toApiError(response: Response): Promise<ApiError> {
	const body: unknown = await response.json().catch(() => null);
	const retryAfterSeconds = parseRetryAfter(
		response.headers.get("Retry-After"),
	);
	const base = {
		status: response.status,
		code: `http_${response.status}`,
		message: response.statusText || `Request failed (${response.status}).`,
		retryAfterSeconds,
	};
	if (!isRecord(body)) return new ApiError(base);

	if (typeof body.code === "string" && typeof body.message === "string") {
		const field = typeof body.field === "string" ? body.field : null;
		return new ApiError({
			...base,
			code: body.code,
			message: body.message,
			field,
		});
	}

	// Framework default: {"detail": [{"loc": [..., "field"], "msg": "..."}]}.
	const first = Array.isArray(body.detail) ? body.detail[0] : null;
	if (isRecord(first) && typeof first.msg === "string") {
		const loc = Array.isArray(first.loc) ? first.loc : [];
		const field = loc.at(-1);
		return new ApiError({
			...base,
			code: "validation_error",
			message: first.msg,
			field: typeof field === "string" ? field : null,
		});
	}
	if (typeof body.detail === "string") {
		return new ApiError({ ...base, message: body.detail });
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
