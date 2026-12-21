import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getJson, postJson } from "./http";

function stubFetch(response: Response | { throws: unknown }) {
	const fetchMock = vi.fn(async () => {
		if ("throws" in response) throw response.throws;
		return response;
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

function json(body: unknown, init: ResponseInit = {}) {
	return new Response(JSON.stringify(body), {
		...init,
		headers: { "Content-Type": "application/json", ...init.headers },
	});
}

async function caught(promise: Promise<unknown>): Promise<ApiError> {
	const error = await promise.then(
		() => null,
		(e: unknown) => e,
	);
	expect(error).toBeInstanceOf(ApiError);
	return error as ApiError;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("getJson / postJson", () => {
	it("returns the parsed body of a successful response", async () => {
		stubFetch(json({ suggestions: [] }));
		await expect(getJson("/api/places/suggest?q=Den")).resolves.toEqual({
			suggestions: [],
		});
	});

	it("posts a JSON body", async () => {
		const fetchMock = stubFetch(json({ id: "p1" }, { status: 201 }));
		await postJson("/api/plans", { load_weight_lb: 42000 });

		expect(fetchMock).toHaveBeenCalledWith(
			"/api/plans",
			expect.objectContaining({
				method: "POST",
				body: '{"load_weight_lb":42000}',
			}),
		);
	});

	it("turns the API's error body into an ApiError naming the field", async () => {
		stubFetch(
			json(
				{
					code: "validation_error",
					message: "Load Weight must be positive.",
					field: "load_weight_lb",
				},
				{ status: 422 },
			),
		);

		const error = await caught(postJson("/api/plans", {}));
		expect(error).toMatchObject({
			status: 422,
			code: "validation_error",
			message: "Load Weight must be positive.",
			field: "load_weight_lb",
		});
	});

	it("reads the field from a framework-default validation body", async () => {
		stubFetch(
			json(
				{
					detail: [
						{
							loc: ["body", "payload", "departure_time"],
							msg: "Input should be a valid datetime",
						},
					],
				},
				{ status: 422 },
			),
		);

		const error = await caught(postJson("/api/plans", {}));
		expect(error.field).toBe("departure_time");
		expect(error.message).toBe("Input should be a valid datetime");
	});

	it("carries Retry-After seconds on a 429", async () => {
		stubFetch(
			json(
				{ code: "rate_limited", message: "Too many requests." },
				{ status: 429, headers: { "Retry-After": "40" } },
			),
		);

		const error = await caught(postJson("/api/plans", {}));
		expect(error.status).toBe(429);
		expect(error.retryAfterSeconds).toBe(40);
	});

	it("survives an error response that isn't JSON", async () => {
		stubFetch(new Response("<html>Bad Gateway</html>", { status: 502 }));

		const error = await caught(getJson("/api/plans/x"));
		expect(error.status).toBe(502);
		expect(error.field).toBeNull();
		expect(error.retryAfterSeconds).toBeNull();
	});

	it("reports an unreachable server as a network error", async () => {
		stubFetch({ throws: new TypeError("Failed to fetch") });

		const error = await caught(getJson("/api/health"));
		expect(error.status).toBe(0);
		expect(error.code).toBe("network");
	});

	it("lets an aborted request reject as an abort, not an ApiError", async () => {
		stubFetch({
			throws: new DOMException("The operation was aborted.", "AbortError"),
		});

		await expect(getJson("/api/health")).rejects.toHaveProperty(
			"name",
			"AbortError",
		);
	});
});
