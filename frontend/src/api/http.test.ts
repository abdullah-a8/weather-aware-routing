import { afterEach, describe, expect, it, vi } from "vitest";
import { apiError, mockApi } from "@/test/api";
import { api } from "./client";
import { ApiError, unwrap } from "./http";

async function caught(promise: Promise<unknown>): Promise<ApiError> {
	const error = await promise.then(
		() => null,
		(e: unknown) => e,
	);
	expect(error).toBeInstanceOf(ApiError);
	return error as ApiError;
}

const suggest = () =>
	unwrap(api.GET("/api/places/suggest", { params: { query: { q: "Den" } } }));

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("unwrap", () => {
	it("returns the parsed body of a successful response", async () => {
		const { calls } = mockApi(() => Response.json({ suggestions: [] }));

		await expect(suggest()).resolves.toEqual({ suggestions: [] });
		expect(calls[0]).toMatchObject({
			method: "GET",
			path: "/api/places/suggest",
		});
		expect(calls[0].search.get("q")).toBe("Den");
	});

	it("turns the API's error body into an ApiError naming the field", async () => {
		mockApi(() =>
			apiError(422, "validation_error", "Load Weight must be positive.", {
				field: "load_weight_lb",
			}),
		);

		const error = await caught(suggest());
		expect(error).toMatchObject({
			status: 422,
			code: "validation_error",
			message: "Load Weight must be positive.",
			field: "load_weight_lb",
		});
	});

	it("carries Retry-After seconds on a 429", async () => {
		mockApi(() =>
			apiError(429, "rate_limited", "Too many requests.", {
				headers: { "Retry-After": "40" },
			}),
		);

		const error = await caught(suggest());
		expect(error.status).toBe(429);
		expect(error.retryAfterSeconds).toBe(40);
	});

	it("reads a Retry-After given as an HTTP date", async () => {
		const inTwoMinutes = new Date(Date.now() + 120_000).toUTCString();
		mockApi(() =>
			apiError(429, "rate_limited", "Too many requests.", {
				headers: { "Retry-After": inTwoMinutes },
			}),
		);

		const error = await caught(suggest());
		expect(error.retryAfterSeconds).toBeGreaterThan(100);
		expect(error.retryAfterSeconds).toBeLessThanOrEqual(120);
	});

	it("survives an error response that isn't JSON", async () => {
		mockApi(
			() =>
				new Response("<html>Bad Gateway</html>", {
					status: 502,
					statusText: "Bad Gateway",
				}),
		);

		const error = await caught(suggest());
		expect(error).toMatchObject({
			status: 502,
			code: "http_502",
			message: "Bad Gateway",
			field: null,
			retryAfterSeconds: null,
		});
	});

	it("reports an unreachable server as a network error", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new TypeError("Failed to fetch");
			}),
		);

		const error = await caught(suggest());
		expect(error.status).toBe(0);
		expect(error.code).toBe("network");
	});

	it("lets an aborted request reject as an abort, not an ApiError", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new DOMException("The operation was aborted.", "AbortError");
			}),
		);

		await expect(suggest()).rejects.toHaveProperty("name", "AbortError");
	});
});
