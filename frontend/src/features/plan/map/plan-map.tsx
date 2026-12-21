import type { Plan, Route } from "@/api/types";
import { BaseMap } from "@/components/base-map";
import { PlaceMarker } from "@/features/trip/trip-map";
import { CheckpointPopup } from "./checkpoint-popup";
import { FitToRoutes } from "./fit-to-routes";
import { RestStopMarkers, RouteLabels } from "./route-labels";
import { RouteLayers } from "./route-layers";
import { TruckMarker } from "./truck-marker";

type PlanMapProps = {
	plan: Plan;
	selected: Route;
	onSelectRoute: (routeId: string) => void;
};

/**
 * The Plan on the map: every Route, the selected one in Risk Level colours
 * with its Checkpoints and Rest Stops, the Corridor heatmap under them, the
 * Truck Position, and the Forecast Hour controls over it all.
 */
export function PlanMap({ plan, selected, onSelectRoute }: PlanMapProps) {
	const bounds = planBounds(plan);

	return (
		<div className="relative size-full">
			<BaseMap bounds={bounds}>
				<RouteLayers
					plan={plan}
					selected={selected}
					onSelectRoute={onSelectRoute}
				/>
				<RouteLabels
					plan={plan}
					selectedId={selected.id}
					onSelectRoute={onSelectRoute}
				/>
				<RestStopMarkers route={selected} />
				<PlaceMarker place={plan.trip.origin} kind="origin" />
				<PlaceMarker place={plan.trip.destination} kind="destination" />
				<TruckMarker route={selected} departureUtc={plan.trip.departure_utc} />
				<CheckpointPopup route={selected} />
				<FitToRoutes plan={plan} />
			</BaseMap>
		</div>
	);
}

function planBounds(plan: Plan): [[number, number], [number, number]] {
	const points = plan.routes.flatMap((r) => r.geometry);
	const lngs = points.map(([lng]) => lng);
	const lats = points.map(([, lat]) => lat);
	return [
		[Math.min(...lngs), Math.min(...lats)],
		[Math.max(...lngs), Math.max(...lats)],
	];
}
