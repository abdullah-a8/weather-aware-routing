import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { corridorQueryOptions } from "@/api/queries";
import type { Plan, Route } from "@/api/types";
import { BaseMap } from "@/components/base-map";
import { CorridorHeatmap } from "@/features/heatmap/corridor-heatmap";
import { hoursWithData } from "@/features/heatmap/field";
import { ForecastControls } from "@/features/heatmap/forecast-controls";
import { MapLegend } from "@/features/heatmap/map-legend";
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
 * Truck Position, and the Forecast Hour controls over it all. The legend
 * and, from 1024 px, the forecast bar start beside the floating panel; below
 * that the bar spans the bottom and the panel stops above it.
 */
export function PlanMap({ plan, selected, onSelectRoute }: PlanMapProps) {
	// Fetched beside the Plan, not before it: the Routes draw first and the
	// heatmap fades in when it lands.
	const corridor = useQuery(corridorQueryOptions(plan.id));
	const bounds = planBounds(plan);
	const cells = corridor.data?.cells;
	// A used-up forecast budget can leave the Corridor without a single cell.
	const hasCells = Boolean(cells?.length);
	const dataHours = useMemo(
		() =>
			cells && {
				risk: hoursWithData(cells, "risk"),
				wind: hoursWithData(cells, "wind"),
				rain: hoursWithData(cells, "rain"),
				snow: hoursWithData(cells, "snow"),
			},
		[cells],
	);

	return (
		<div className="relative size-full">
			<BaseMap bounds={bounds}>
				<RouteLayers
					plan={plan}
					selected={selected}
					onSelectRoute={onSelectRoute}
				/>
				{corridor.data && hasCells && (
					<CorridorHeatmap corridor={corridor.data} />
				)}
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
			<MapLegend className="pointer-events-auto absolute top-2 left-2 z-10 md:top-(--panel-inset) md:left-[calc(var(--panel-width)+2*var(--panel-inset))]" />
			<ForecastControls
				departureUtc={plan.trip.departure_utc}
				originZone={plan.trip.origin_time_zone}
				weather={
					corridor.isSuccess
						? hasCells
							? "ready"
							: "empty"
						: corridor.isError
							? "failed"
							: "loading"
				}
				dataHours={dataHours}
				className="absolute inset-x-2 z-10 transition-[bottom] duration-300 ease-out group-data-[sheet=open]/main:bottom-[calc(62%+0.5rem)] group-data-[sheet=peek]/main:bottom-[calc(7rem+0.5rem)] md:right-12 md:left-(--panel-inset) md:group-data-[sheet]/main:bottom-(--panel-inset) lg:right-auto lg:left-[calc(var(--panel-width)+2*var(--panel-inset))] lg:w-[min(40rem,calc(100%-var(--panel-width)-2*var(--panel-inset)-3.75rem))]"
			/>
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
