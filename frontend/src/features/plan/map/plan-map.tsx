import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useMemo } from "react";
import { createPortal } from "react-dom";
import { corridorQueryOptions } from "@/api/queries";
import type { Plan, Route } from "@/api/types";
import { BaseMap } from "@/components/base-map";
import { useSheetRider } from "@/components/map-sheet";
import { CorridorHeatmap } from "@/features/heatmap/corridor-heatmap";
import { hoursWithData } from "@/features/heatmap/field";
import { ForecastControls } from "@/features/heatmap/forecast-controls";
import { PlaceMarker } from "@/features/trip/trip-map";
import { FitToRoutes } from "./fit-to-routes";
import { PlanPopup } from "./plan-popup";
import { RestStopMarkers } from "./rest-stop-markers";
import { RouteLabels } from "./route-labels";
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
 * Truck Position, and the Forecast Hour controls over it all, with the
 * colour strip that explains the map. From 1024 px the forecast bar starts
 * beside the floating panel; below that it spans the bottom and the panel
 * stops above it. On phones it rides on top of the sheet.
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
				<PlanPopup route={selected} />
				<FitToRoutes plan={plan} />
			</BaseMap>
			<ForecastBar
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
			/>
		</div>
	);
}

/** The forecast bar over the map's bottom, or riding on a phone's sheet. */
function ForecastBar(props: ComponentProps<typeof ForecastControls>) {
	const rider = useSheetRider();
	if (rider) return createPortal(<ForecastControls {...props} />, rider);
	return (
		<ForecastControls
			{...props}
			className="absolute inset-x-(--panel-inset) bottom-(--panel-inset) z-10 lg:right-auto lg:left-[calc(var(--panel-width)+2*var(--panel-inset))] lg:w-[min(48rem,calc(100%-var(--panel-width)-3*var(--panel-inset)))]"
		/>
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
