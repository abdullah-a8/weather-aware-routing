import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ApiError } from "@/api/http";
import { corridorQueryOptions, planQueryOptions } from "@/api/queries";
import { BaseMap } from "@/components/base-map";
import { MapLayout } from "@/components/map-layout";
import {
	PlanLoadError,
	PlanNotFound,
	PlanPanelSkeleton,
} from "@/features/plan/plan-states";
import { PlanView } from "@/features/plan/plan-view";
import { useDocumentTitle } from "@/hooks/use-document-title";

type PlanSearch = { route?: string };

export const Route = createFileRoute("/plan/$planId")({
	validateSearch: (search: Record<string, unknown>): PlanSearch =>
		typeof search.route === "string" ? { route: search.route } : {},
	// Start both requests at once without blocking the render: the Plan view
	// shows its skeleton, then the Routes, then the heatmap as each arrives.
	loader: ({ context: { queryClient }, params: { planId } }) => {
		void queryClient.prefetchQuery(planQueryOptions(planId));
		void queryClient.prefetchQuery(corridorQueryOptions(planId));
	},
	component: PlanPage,
});

function PlanPage() {
	const { planId } = Route.useParams();
	const { route } = Route.useSearch();
	const navigate = Route.useNavigate();
	const plan = useQuery(planQueryOptions(planId));

	if (plan.isSuccess) {
		return (
			<PlanView
				plan={plan.data}
				selectedRouteId={route}
				onSelectRoute={(routeId) =>
					navigate({
						search: { route: routeId },
						replace: true,
						resetScroll: false,
					})
				}
			/>
		);
	}
	return <PlanPlaceholder query={plan} />;
}

function PlanPlaceholder({
	query,
}: {
	query: ReturnType<typeof useQuery<unknown, Error>>;
}) {
	const notFound =
		query.error instanceof ApiError && query.error.status === 404;
	useDocumentTitle(
		query.isPending
			? "Loading Plan"
			: notFound
				? "Plan not found"
				: "Plan unavailable",
	);
	return (
		<MapLayout
			label="Plan"
			// The skeleton leads with the brand mark in its summary row.
			brand={!query.isPending}
			panel={
				query.isPending ? (
					<PlanPanelSkeleton />
				) : notFound ? (
					<PlanNotFound />
				) : (
					<PlanLoadError onRetry={() => query.refetch()} />
				)
			}
			map={<BaseMap />}
		/>
	);
}
