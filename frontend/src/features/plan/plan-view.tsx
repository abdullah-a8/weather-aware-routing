import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Plan, Route } from "@/api/types";
import { MapLayout, type SheetPoints } from "@/components/map-layout";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { shortPlaceLabel } from "@/lib/place";
import { PlanMap } from "./map/plan-map";
import { PlanHeader } from "./plan-header";
import { PlanNotices } from "./plan-notices";
import { PlanViewProvider } from "./plan-view-store";
import { explainRecommendation } from "./recommendation";
import { RouteCard } from "./route-card";
import { DETAIL_HEADING_ID, RouteDetail, RouteDetailBar } from "./route-detail";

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
	const noSafeRoute = plan.no_safe_route;

	// The Route whose detail is open in place of the list (always the one
	// it selected), local to this Plan and never in the link: the view is
	// keyed by Plan, so every Plan arrives on its list.
	const [detail, setDetail] = useState<string>();
	const detailRoute = plan.routes.find((r) => r.id === detail);
	const panelRef = useRef<HTMLDivElement>(null);
	const focusNext = useRef<string | null>(null);

	/** Selects a Route (card, map line or label) and opens its detail. */
	const open = (routeId: string) => {
		if (routeId !== selected.id) onSelectRoute(routeId);
		setDetail(routeId);
		focusNext.current = DETAIL_HEADING_ID;
	};
	const back = () => {
		setDetail(undefined);
		focusNext.current = `route-${detailRoute?.id ?? selected.id}-button`;
	};

	// Once the column has swapped: a detail opens at its top, focused on
	// its name; back on the list, focus returns to the Route's card.
	useLayoutEffect(() => {
		const id = focusNext.current;
		if (!id) return;
		focusNext.current = null;
		if (id === DETAIL_HEADING_ID) {
			// The body under the header from tablets up; on a phone, the sheet.
			let column = panelRef.current?.closest("[data-panel-scroll]");
			while (column) {
				column.scrollTop = 0;
				column = column.parentElement?.closest("[data-panel-scroll]");
			}
		}
		document
			.getElementById(id)
			?.focus({ preventScroll: id === DETAIL_HEADING_ID });
	});

	useDocumentTitle(
		`${shortPlaceLabel(plan.trip.origin.label)} → ${shortPlaceLabel(plan.trip.destination.label)}`,
	);

	return (
		<PlanViewProvider>
			<MapLayout
				label="Plan"
				sheet={PLAN_SHEET}
				holdAt={detailRoute ? "half" : undefined}
				header={
					<div className="flex flex-col gap-3 px-4 pt-1 pb-3 md:pt-4">
						<PlanHeader plan={plan} />
						{detailRoute && (
							<RouteDetailBar
								route={detailRoute}
								recommended={
									detailRoute.id === recommended.id ? { noSafeRoute } : null
								}
								onBack={back}
							/>
						)}
					</div>
				}
				panel={
					<div ref={panelRef} className="flex flex-col gap-4 px-4 pt-1 pb-4">
						<PlanNotices plan={plan} />
						{detailRoute ? (
							<RouteDetail
								route={detailRoute}
								originZone={plan.trip.origin_time_zone}
								reason={
									detailRoute.id === recommended.id
										? explanation.headline
										: explanation.reasons[detailRoute.id]
								}
								onBack={back}
							/>
						) : (
							<section aria-label="Routes" className="flex flex-col gap-2">
								<h2 className="sr-only">Routes</h2>
								{ordered.map((route) => (
									<RouteCard
										key={route.id}
										route={route}
										recommendation={
											route.id === recommended.id
												? { headline: explanation.headline, noSafeRoute }
												: undefined
										}
										lossChip={explanation.chips[route.id]}
										originZone={plan.trip.origin_time_zone}
										selected={route.id === selected.id}
										onOpen={open}
									/>
								))}
							</section>
						)}
					</div>
				}
				map={<PlanMap plan={plan} selected={selected} onSelectRoute={open} />}
			/>
		</PlanViewProvider>
	);
}

/**
 * A phone's sheet arrives at a peek, the summary and the recommended
 * Route's card over the map (252 px). Half leaves over a third of a
 * 390 × 844 phone's map in view above the forecast bar (52%: the first two
 * cards whole, the third's name, Trip time and bar), and a Route's detail
 * opens there, its numbers beside a map and forecast bar the driver can
 * still scrub. Full height is for reading the timeline; the bar steps aside.
 */
export const PLAN_SHEET: SheetPoints = {
	peek: 252,
	half: 0.52,
	initial: "peek",
};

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
