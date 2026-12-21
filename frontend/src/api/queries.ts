import { queryOptions } from "@tanstack/react-query";
import { api } from "./client";
import { unwrap } from "./http";
import type { Plan, Route } from "./types";

/**
 * A Plan as openapi-fetch types a response: the same as `Plan`, except that
 * Route geometry's `[lng, lat]` tuples are widened to `number[]`.
 */
type PlanResponse = Omit<Plan, "routes"> & {
	routes: (Omit<Route, "geometry"> & { geometry: number[][] })[];
};

/**
 * The Plan in a `POST`/`GET` Plan response, with only Route geometry narrowed
 * back to the `[lng, lat]` pairs the API documents; every other field keeps
 * the generated type, so a contract change fails the type check here.
 */
export async function asPlan(pending: Promise<PlanResponse>): Promise<Plan> {
	const plan = await pending;
	return {
		...plan,
		routes: plan.routes.map((route) => ({
			...route,
			geometry: route.geometry as Route["geometry"],
		})),
	};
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
