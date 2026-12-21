"""Recording a Scenario: fetch a Trip's routes and every forecast cell evaluating it can need."""

from collections.abc import Sequence
from datetime import timedelta

from domain.corridor import FORECAST_HOURS
from domain.evaluation import TripParameters, schedule_route
from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, GridCell, corridor_cells, snap
from domain.ports import ForecastProvider, RouteProvider
from domain.route import Route
from providers.scenarios.model import Scenario, ScenarioInfo

SAMPLING_INTERVALS_MI = (10.0, 25.0, 50.0)
MAX_GROSS_WEIGHT_LB = 80_000
_HOUR = timedelta(hours=1)


def _cells(routes: Sequence[Route], info: ScenarioInfo) -> list[GridCell]:
    """0.25° cells of every Checkpoint at every Sampling Interval and of every Corridor node."""
    trip = info.trip
    points: list[LatLng] = []
    for interval in SAMPLING_INTERVALS_MI:
        parameters = TripParameters(
            departure_utc=trip.departure_utc,
            load_weight_lb=trip.load_weight_lb,
            sampling_interval_mi=interval,
            hours_of_service=True,
        )
        for route in routes:
            points.extend(c.location for c in schedule_route(route, parameters).checkpoints)
    points.extend(cell.centre for cell in corridor_cells(r.polyline for r in routes))
    return sorted({snap(p, FORECAST_STEP_DEG) for p in points})


async def record_scenario(
    info: ScenarioInfo, *, routes: RouteProvider, forecasts: ForecastProvider
) -> Scenario:
    """Ask the providers for the Trip's Routes and, for the hour before departure up to
    Forecast Hour 48 plus a margin, the hourly forecast of every cell a Plan could look up.

    Cells the forecast provider could not serve are left out; they replay as Unknown.
    """
    trip = info.trip
    recorded_routes = tuple(
        await routes.routes(
            trip.origin.location,
            trip.destination.location,
            gross_weight_lb=min(trip.load_weight_lb + trip.tare_weight_lb, MAX_GROSS_WEIGHT_LB),
            departure_utc=trip.departure_utc,
        )
    )
    cells = _cells(recorded_routes, info)
    departure_hour = trip.departure_utc.replace(minute=0, second=0, microsecond=0)
    series = await forecasts.hourly_forecasts(
        [cell.centre for cell in cells],
        start_utc=departure_hour - _HOUR,
        end_utc=departure_hour + (FORECAST_HOURS[-1] + 2) * _HOUR,
    )
    return Scenario(
        info=info,
        routes=recorded_routes,
        forecasts={
            cell.id: forecast
            for cell, forecast in zip(cells, series, strict=True)
            if forecast is not None
        },
    )
