import { useMutation, useQueryClient } from "@tanstack/react-query";
import { postJson } from "@/api/http";
import type {
	CreatePlanRequest,
	CreatePlanResponse,
} from "@/api/types.pending";

/** Cache key for one Plan; the Plan view should read from the same key. */
export function planQueryKey(planId: string) {
	return ["plans", planId] as const;
}

/**
 * `POST /api/plans`. The created Plan is seeded into the query cache so the
 * Plan view can render without fetching it again.
 */
export function useCreatePlan() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: ["plans", "create"],
		mutationFn: (request: CreatePlanRequest) =>
			postJson<CreatePlanResponse>("/api/plans", request),
		onSuccess: (plan) => {
			queryClient.setQueryData(planQueryKey(plan.id), plan);
		},
	});
}
