import { vi } from "vitest";

export type ApiCall = {
	method: string;
	/** Path without the origin, e.g. "/api/plans/abc". */
	path: string;
	search: URLSearchParams;
	body: unknown;
};

type Handler = (call: ApiCall) => Response | Promise<Response>;

/**
 * Stubs `fetch` for the typed API client, which sends `Request` objects with
 * absolute URLs. The handler sees each call as method, path, query and body.
 */
export function mockApi(handler: Handler) {
	const calls: ApiCall[] = [];
	const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
		const request = input instanceof Request ? input : new Request(input);
		const url = new URL(request.url);
		const text = await request.text();
		const call: ApiCall = {
			method: request.method,
			path: url.pathname,
			search: url.searchParams,
			body: text ? JSON.parse(text) : null,
		};
		calls.push(call);
		return handler(call);
	});
	vi.stubGlobal("fetch", fetchMock);
	return { calls, fetchMock };
}

export function apiError(
	status: number,
	code: string,
	message: string,
	init: { field?: string | null; headers?: Record<string, string> } = {},
): Response {
	return Response.json(
		{ code, message, field: init.field ?? null },
		{ status, headers: init.headers },
	);
}
