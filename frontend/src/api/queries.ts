import { queryOptions } from "@tanstack/react-query";
import { api } from "./client";
import { unwrap } from "./http";
import type { Plan } from "./types";

/**
 * openapi-fetch's response typing widens tuples (Route geometry's
 * `[lng, lat]` pairs become `number[]`); the payload itself is a Plan.
 */
export function asPlan(pending: Promise<unknown>): Promise<Plan> {
	return pending as Promise<Plan>;
}

/** Cache key for one Plan; creating, replaying and re-running all seed it. */
export function planQueryKey(planId: string) {
	return ["plans", planId] as const;
}

/** A Plan never changes, so once fetched it is never stale. */
export function planQueryOptions(planId: string) {
	return queryOptions({
		queryKey: planQueryKey(planId),
		queryFn: ({ signal }) =>
			asPlan(
				unwrap(
					api.GET("/api/plans/{plan_id}", {
						params: { path: { plan_id: planId } },
						signal,
					}),
				),
			),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 30 * 60_000,
		// A 404 will not turn into a Plan by asking again.
		retry: (failures, error) =>
			failures < 2 && !("status" in error && error.status === 404),
	});
}

/** The Corridor of a Plan is as immutable as the Plan. */
export function corridorQueryOptions(planId: string) {
	return queryOptions({
		queryKey: ["plans", planId, "corridor"] as const,
		queryFn: ({ signal }) =>
			unwrap(
				api.GET("/api/plans/{plan_id}/corridor", {
					params: { path: { plan_id: planId } },
					signal,
				}),
			),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 30 * 60_000,
	});
}

export const scenariosQueryOptions = queryOptions({
	queryKey: ["scenarios"] as const,
	queryFn: ({ signal }) => unwrap(api.GET("/api/scenarios", { signal })),
	staleTime: Number.POSITIVE_INFINITY,
});
