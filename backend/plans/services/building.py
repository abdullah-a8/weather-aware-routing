"""Building a Plan: the one place the domain and the providers meet (ADR 0009).

Trip -> Origin time zone -> Departure Time in UTC -> Routes -> Checkpoint and Corridor cells
-> one batched forecast request for all of them -> evaluation and Corridor frames -> a saved,
immutable Plan. Checkpoint and Corridor forecasts share one window (Departure Time to the
later of the last arrival and Forecast Hour 48) so they go out as one deduplicated batch; the
forecast provider fetches its chunks concurrently.
"""

import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from domain.corridor import FORECAST_HOURS
from domain.evaluation import Evaluation, TripParameters, evaluate_routes, schedule_route
from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, GridCell, corridor_cells, snap
from domain.ports import ForecastProvider, RouteProvider
from domain.route import Route
from plans.models import Plan
from plans.schemas.plan import (
    SNAPSHOT_VERSION,
    ForecastStatus,
    PlaceOut,
    PlanOut,
    ScenarioLabel,
    TripOut,
)
from plans.services.corridor import corridor_out
from plans.services.snapshot import recommendation_out, routes_out
from plans.services.trip import NamedPlace, Trip, departure_utc, validate_trip
from providers.errors import ProviderUnavailableError
from providers.timezones import time_zone_at

logger = logging.getLogger(__name__)

_LOCAL_MINUTE = "%Y-%m-%dT%H:%M"
_CORRIDOR_SPAN = timedelta(hours=FORECAST_HOURS[-1])


@dataclass(frozen=True, slots=True)
class PlanProviders:
    """Where a Plan's Routes and forecasts come from: live services or a Scenario replay."""

    routes: RouteProvider
    forecasts: ForecastProvider


@dataclass(frozen=True, slots=True)
class _Forecasts:
    by_cell: dict[str, HourlyForecast | None]

    def at(self, point: LatLng) -> HourlyForecast | None:
        return self.by_cell.get(snap(point, FORECAST_STEP_DEG).id)


def _forecast_status(evaluation: Evaluation) -> ForecastStatus:
    """Complete when no Checkpoint is Unknown, unavailable when all are, else partial."""
    unknown = [c.is_unknown for r in evaluation.routes for c in r.checkpoints]
    if not any(unknown):
        return ForecastStatus.COMPLETE
    return ForecastStatus.UNAVAILABLE if all(unknown) else ForecastStatus.PARTIAL


async def _fetch_forecasts(
    provider: ForecastProvider, points: Sequence[LatLng], start: datetime, end: datetime
) -> _Forecasts:
    """Forecasts of every distinct 0.25° cell among ``points``; an outage leaves them Unknown.

    Throttling (``ProviderRateLimitedError``) is not an outage: it propagates.
    """
    cells = sorted({snap(p, FORECAST_STEP_DEG) for p in points})
    try:
        series = await provider.hourly_forecasts(
            [c.centre for c in cells], start_utc=start, end_utc=end
        )
    except ProviderUnavailableError as error:
        logger.warning("forecasts unavailable, Checkpoints will be Unknown: %s", error)
        series = [None] * len(cells)
    by_cell = {c.id: f for c, f in zip(cells, series, strict=True)}
    missing = sum(f is None for f in series)
    if missing:
        logger.warning("%d of %d forecast cells missing", missing, len(series))
    return _Forecasts(by_cell)


def _place_out(place: NamedPlace) -> PlaceOut:
    return PlaceOut(label=place.label, lat=place.location.lat, lng=place.location.lng)


def _trip_out(trip: Trip, departure: datetime, zone: str) -> TripOut:
    return TripOut(
        origin=_place_out(trip.origin),
        destination=_place_out(trip.destination),
        departure_time=trip.departure_time.strftime(_LOCAL_MINUTE),
        departure_utc=departure,
        origin_time_zone=zone,
        load_weight_lb=trip.load_weight_lb,
        tare_weight_lb=trip.tare_weight_lb,
        gross_weight_lb=trip.gross_weight_lb,
        sampling_interval_mi=trip.sampling_interval_mi,
        hours_of_service=trip.hours_of_service,
    )


def _plan_row(
    trip: Trip, departure: datetime, zone: str, scenario: ScenarioLabel | None, now: datetime
) -> Plan:
    return Plan(
        created_at=now,
        origin_label=trip.origin.label,
        origin_lat=trip.origin.location.lat,
        origin_lng=trip.origin.location.lng,
        destination_label=trip.destination.label,
        destination_lat=trip.destination.location.lat,
        destination_lng=trip.destination.location.lng,
        departure_time=trip.departure_time.strftime(_LOCAL_MINUTE),
        departure_utc=departure,
        origin_time_zone=zone,
        load_weight_lb=trip.load_weight_lb,
        tare_weight_lb=trip.tare_weight_lb,
        sampling_interval_mi=trip.sampling_interval_mi,
        hours_of_service=trip.hours_of_service,
        scenario_slug=scenario.slug if scenario else "",
        snapshot_version=SNAPSHOT_VERSION,
    )


async def _routes(trip: Trip, provider: RouteProvider, departure: datetime) -> Sequence[Route]:
    return await provider.routes(
        trip.origin.location,
        trip.destination.location,
        gross_weight_lb=trip.gross_weight_lb,
        departure_utc=departure,
    )


async def create_plan(
    trip: Trip,
    providers: PlanProviders,
    *,
    now: datetime,
    scenario: ScenarioLabel | None = None,
    rerun: bool = False,
) -> Plan:
    """Evaluate ``trip`` against the providers' Routes and forecasts and save it as a Plan.

    Raises ``TripInvalidError`` for a Trip breaking a rule and lets routing failures and
    forecast throttling propagate as ``ProviderError``s. The departure window applies to new
    Trips only: a Scenario replays a past date, and a ``rerun`` reuses a saved Trip as it is
    (forecast availability then decides which Checkpoints are Unknown). A forecast outage
    still builds the Plan, with Unknown Checkpoints and ``forecast_status`` saying so.
    """
    zone = time_zone_at(trip.origin.location)
    new_trip = scenario is None and not rerun
    validate_trip(trip, origin_time_zone=zone, now=now if new_trip else None)
    departure = departure_utc(trip.departure_time, zone)
    routes = await _routes(trip, providers.routes, departure)
    parameters = TripParameters(
        departure_utc=departure,
        load_weight_lb=trip.load_weight_lb,
        sampling_interval_mi=trip.sampling_interval_mi,
        hours_of_service=trip.hours_of_service,
    )
    scheduled = [schedule_route(route, parameters) for route in routes]
    corridor: tuple[GridCell, ...] = corridor_cells(r.polyline for r in routes)
    end = max([departure + _CORRIDOR_SPAN, *(s.arrival_utc for s in scheduled)])
    forecasts = await _fetch_forecasts(
        providers.forecasts,
        [
            *(c.location for s in scheduled for c in s.checkpoints),
            *(cell.centre for cell in corridor),
        ],
        departure,
        end,
    )
    evaluation = evaluate_routes(routes, parameters, forecasts.at)

    row = _plan_row(trip, departure, zone, scenario, now)
    row.plan_json = PlanOut(
        id=row.id,
        created_at=now,
        trip=_trip_out(trip, departure, zone),
        scenario=scenario,
        forecast_status=_forecast_status(evaluation),
        no_safe_route=evaluation.recommendation.no_safe_route,
        recommendation=recommendation_out(evaluation),
        routes=routes_out(evaluation, time_zone_at),
    ).model_dump_json()
    row.corridor_json = corridor_out(
        row.id,
        [(cell, forecasts.at(cell.centre)) for cell in corridor],
        departure_utc=departure,
        load_weight_lb=trip.load_weight_lb,
    ).model_dump_json()
    await row.asave(force_insert=True)
    return row
