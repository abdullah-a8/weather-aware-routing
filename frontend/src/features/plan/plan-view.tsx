import { useEffect, useMemo, useState } from "react";
import type { Plan, Route } from "@/api/types";
import { Attribution } from "@/components/attribution";
import { MapLayout } from "@/components/map-layout";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { shortPlaceLabel } from "@/lib/place";
import { PlanMap } from "./map/plan-map";
import { PlanHeader } from "./plan-header";
import { PlanNotices } from "./plan-notices";
import { PlanViewProvider } from "./plan-view-store";
import { explainRecommendation } from "./recommendation";
import { RecommendationCallout } from "./recommendation-callout";
import { RouteCard } from "./route-card";

type PlanViewProps = {
	plan: Plan;
	/** From the `?route=` search param; the Recommendation when absent or unknown. */
	selectedRouteId: string | undefined;
	onSelectRoute: (routeId: string) => void;
};

export function PlanView({
	plan,
	selectedRouteId,
	onSelectRoute,
}: PlanViewProps) {
	const recommended = findRoute(plan, plan.recommendation.route_id);
	const selected =
		plan.routes.find((r) => r.id === selectedRouteId) ?? recommended;
	const explanation = useMemo(
		() => explainRecommendation(plan.recommendation, plan.routes),
		[plan],
	);
	const ordered = useMemo(() => rankedRoutes(plan), [plan]);
	// The selected Route's timeline can be closed; selecting a Route opens it.
	const [collapsedId, setCollapsedId] = useState<string | null>(null);
	const [scrollToId, setScrollToId] = useState<string | null>(null);
	const select = (routeId: string) => {
		setCollapsedId(null);
		if (routeId === selected.id) return;
		setScrollToId(routeId);
		onSelectRoute(routeId);
	};
	const activate = (routeId: string) => {
		if (routeId !== selected.id) select(routeId);
		else setCollapsedId(collapsedId === routeId ? null : routeId);
	};
	// Once the newly selected Route is in place (the old timeline closed),
	// bring its heading to the top of the panel.
	useEffect(() => {
		if (scrollToId === null || scrollToId !== selected.id) return;
		setScrollToId(null);
		const reduce = window.matchMedia?.(
			"(prefers-reduced-motion: reduce)",
		).matches;
		document.getElementById(`route-${scrollToId}-heading`)?.scrollIntoView({
			block: "start",
			behavior: reduce ? "auto" : "smooth",
		});
	}, [scrollToId, selected.id]);
	useDocumentTitle(
		`${shortPlaceLabel(plan.trip.origin.label)} → ${shortPlaceLabel(plan.trip.destination.label)}`,
	);

	return (
		<PlanViewProvider key={plan.id}>
			<MapLayout
				label="Plan"
				panel={
					<div className="flex min-h-full flex-col gap-4 px-4 pt-2 pb-5 md:px-5 md:pt-5">
						<PlanHeader plan={plan} />
						<PlanNotices plan={plan} />
						<RecommendationCallout
							route={recommended}
							explanation={explanation}
							noSafeRoute={plan.no_safe_route}
						/>
						<section aria-label="Routes" className="flex flex-col gap-3">
							<h2 className="text-label font-semibold">
								Routes{" "}
								<span className="font-normal text-muted-foreground">
									ranked best first
								</span>
							</h2>
							{ordered.map((route) => (
								<RouteCard
									key={route.id}
									route={route}
									recommended={route.id === recommended.id}
									selected={route.id === selected.id}
									expanded={
										route.id === selected.id && collapsedId !== route.id
									}
									reason={explanation.reasons[route.id]}
									onSelect={activate}
								/>
							))}
						</section>
						<Attribution className="mt-auto pt-2" />
					</div>
				}
				map={<PlanMap plan={plan} selected={selected} onSelectRoute={select} />}
			/>
		</PlanViewProvider>
	);
}

function findRoute(plan: Plan, id: string): Route {
	return plan.routes.find((r) => r.id === id) ?? plan.routes[0];
}

/** In the Recommendation's ranking; any Route it doesn't rank goes last. */
function rankedRoutes(plan: Plan): Route[] {
	const rank = (id: string) => {
		const i = plan.recommendation.ranking.indexOf(id);
		return i === -1 ? Number.POSITIVE_INFINITY : i;
	};
	return [...plan.routes].sort((a, b) => rank(a.id) - rank(b.id));
}
