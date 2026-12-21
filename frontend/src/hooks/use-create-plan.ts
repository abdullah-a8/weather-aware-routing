import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { unwrap } from "@/api/http";
import { asPlan, planQueryKey } from "@/api/queries";
import type { CreatePlanRequest, Plan, ScenarioPlanRequest } from "@/api/types";

/**
 * Every way of creating a Plan seeds the query cache with it, so the Plan
 * view renders straight away instead of fetching it again.
 */
function useSeedingMutation<TVariables>(
	key: string,
	create: (variables: TVariables) => Promise<Plan>,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: ["plans", key],
		mutationFn: create,
		onSuccess: (plan) => {
			queryClient.setQueryData(planQueryKey(plan.id), plan);
		},
	});
}

/** `POST /api/plans`: a live Plan for a Trip. */
export function useCreatePlan() {
	return useSeedingMutation("create", (request: CreatePlanRequest) =>
		asPlan(unwrap(api.POST("/api/plans", { body: request }))),
	);
}

/** `POST /api/scenarios/{slug}/plans`: a Plan replaying a recorded storm. */
export function useCreateScenarioPlan() {
	return useSeedingMutation(
		"scenario",
		({ slug, ...body }: ScenarioPlanRequest & { slug: string }) =>
			asPlan(
				unwrap(
					api.POST("/api/scenarios/{slug}/plans", {
						params: { path: { slug } },
						body,
					}),
				),
			),
	);
}

/** `POST /api/plans/{id}/rerun`: the same Trip with the latest forecasts. */
export function useRerunPlan() {
	return useSeedingMutation("rerun", (planId: string) =>
		asPlan(
			unwrap(
				api.POST("/api/plans/{plan_id}/rerun", {
					params: { path: { plan_id: planId } },
				}),
			),
		),
	);
}
