"""Recording a Scenario: fetch a Trip's routes and every forecast cell evaluating it can need."""

from collections.abc import Sequence
from datetime import timedelta

from domain.corridor import FORECAST_HOURS
from domain.evaluation import ScheduledRoute, TripParameters, schedule_route
from domain.grid import FORECAST_STEP_DEG, GridCell, corridor_cells, snap
from domain.ports import ForecastProvider, RouteProvider
from domain.route import Route
from providers.scenarios.model import Scenario, ScenarioInfo

SAMPLING_INTERVALS_MI = (10.0, 25.0, 50.0)
MAX_GROSS_WEIGHT_LB = 80_000
_HOUR = timedelta(hours=1)


def _schedules(routes: Sequence[Route], info: ScenarioInfo) -> list[ScheduledRoute]:
    """Every Route scheduled at every Sampling Interval, with Hours of Service on (the
    latest arrivals a Plan can have)."""
    trip = info.trip
    return [
        schedule_route(
            route,
            TripParameters(
                departure_utc=trip.departure_utc,
                load_weight_lb=trip.load_weight_lb,
                sampling_interval_mi=interval,
                hours_of_service=True,
            ),
        )
        for interval in SAMPLING_INTERVALS_MI
        for route in routes
    ]


def _cells(routes: Sequence[Route], schedules: Sequence[ScheduledRoute]) -> list[GridCell]:
    """0.25° cells of every Checkpoint at every Sampling Interval and of every Corridor node."""
    points = [c.location for s in schedules for c in s.checkpoints]
    points.extend(cell.centre for cell in corridor_cells(r.polyline for r in routes))
    return sorted({snap(p, FORECAST_STEP_DEG) for p in points})


async def record_scenario(
    info: ScenarioInfo, *, routes: RouteProvider, forecasts: ForecastProvider
) -> Scenario:
    """Ask the providers for the Trip's Routes and the hourly forecast of every cell a Plan
    could look up, from the hour before departure through the later of the last arrival and
    Forecast Hour 48, plus an hour.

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
    schedules = _schedules(recorded_routes, info)
    cells = _cells(recorded_routes, schedules)
    departure_hour = trip.departure_utc.replace(minute=0, second=0, microsecond=0)
    corridor_end = trip.departure_utc + FORECAST_HOURS[-1] * _HOUR
    last_needed = max([corridor_end, *(s.arrival_utc for s in schedules)])
    series = await forecasts.hourly_forecasts(
        [cell.centre for cell in cells],
        start_utc=departure_hour - _HOUR,
        end_utc=last_needed + _HOUR,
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
