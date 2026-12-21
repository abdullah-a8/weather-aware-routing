"""Building a Plan: the one place the domain and the providers meet (ADR 0009).

Trip -> Origin time zone -> Departure Time in UTC -> Routes -> Checkpoint and Corridor cells
-> one batched forecast request for all of them -> evaluation and Corridor frames -> a saved,
immutable Plan. Checkpoint and Corridor forecasts share one window (Departure Time to the
later of the last arrival and Forecast Hour 48) so they go out as one deduplicated batch; the
forecast provider fetches its chunks concurrently. The batch stays within a location budget
below Open-Meteo's 600 a minute: Checkpoint cells come first and the Corridor is thinned, then
capped, to the locations left. Checkpoint cells beyond the budget on their own are spread along
each Route and the rest left Unknown, with no new Corridor locations.
"""

import asyncio
import logging
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from django.conf import settings

from domain.budget import checkpoint_cells_within, corridor_within
from domain.corridor import FORECAST_HOURS
from domain.evaluation import Evaluation, TripParameters, evaluate_routes, schedule_route
from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import CORRIDOR_STEP_DEG, FORECAST_STEP_DEG, GridCell, snap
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

    def oldest_fetch(self, used: Iterable[LatLng]) -> datetime | None:
        """When the oldest forecast of the ``used`` places was fetched; ``None`` if none says."""
        times = [f.fetched_at for f in map(self.at, used) if f and f.fetched_at]
        return min(times, default=None)


def _forecast_status(evaluation: Evaluation) -> ForecastStatus:
    """Complete when no Checkpoint is Unknown, unavailable when all are, else partial."""
    unknown = [c.is_unknown for r in evaluation.routes for c in r.checkpoints]
    if not any(unknown):
        return ForecastStatus.COMPLETE
    return ForecastStatus.UNAVAILABLE if all(unknown) else ForecastStatus.PARTIAL


async def _fetch_forecasts(
    provider: ForecastProvider, cells: Sequence[GridCell], start: datetime, end: datetime
) -> _Forecasts:
    """Forecasts of ``cells`` (distinct 0.25° cells) in one request; an outage leaves them
    Unknown.

    Throttling (``ProviderRateLimitedError``) is not an outage: it propagates.
    """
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


async def _routes(trip: Trip, provider: RouteProvider, departure: datetime) -> tuple[Route, ...]:
    return tuple(
        await provider.routes(
            trip.origin.location,
            trip.destination.location,
            gross_weight_lb=trip.gross_weight_lb,
            departure_utc=departure,
        )
    )


@dataclass(frozen=True, slots=True)
class _Build:
    """What a Plan is being built from, once its Routes are known."""

    trip: Trip
    departure: datetime
    zone: str
    scenario: ScenarioLabel | None
    now: datetime
    routes: tuple[Route, ...]
    location_budget: int

    @property
    def parameters(self) -> TripParameters:
        return TripParameters(
            departure_utc=self.departure,
            load_weight_lb=self.trip.load_weight_lb,
            sampling_interval_mi=self.trip.sampling_interval_mi,
            hours_of_service=self.trip.hours_of_service,
        )


@dataclass(frozen=True, slots=True)
class _Needs:
    """The Corridor cells and their grid step, and the forecast cells (at most the location
    budget) and window to fetch."""

    corridor: tuple[GridCell, ...]
    corridor_step_deg: float
    cells: tuple[GridCell, ...]
    end: datetime


def _forecast_needs(build: _Build) -> _Needs:
    scheduled = [schedule_route(route, build.parameters) for route in build.routes]
    budget = build.location_budget
    fetched = checkpoint_cells_within(
        [[snap(c.location, FORECAST_STEP_DEG) for c in s.checkpoints] for s in scheduled],
        budget=budget,
    )
    if len(fetched) == budget:
        logger.warning("Checkpoint cells reach the budget of %d forecast locations", budget)
    corridor = corridor_within(
        (r.polyline for r in build.routes), fetched=set(fetched), slots=budget - len(fetched)
    )
    cells = {*fetched, *(snap(cell.centre, FORECAST_STEP_DEG) for cell in corridor)}
    return _Needs(
        corridor=corridor,
        corridor_step_deg=corridor[0].step_deg if corridor else CORRIDOR_STEP_DEG,
        cells=tuple(sorted(cells)),
        end=max([build.departure + _CORRIDOR_SPAN, *(s.arrival_utc for s in scheduled)]),
    )


def _snapshots(
    build: _Build, plan_id: str, needs: _Needs, forecasts: _Forecasts
) -> tuple[str, str]:
    """The Plan and Corridor payloads as JSON, evaluated against ``forecasts``."""
    evaluation = evaluate_routes(build.routes, build.parameters, forecasts.at)
    corridor_payload = corridor_out(
        plan_id,
        [(cell, forecasts.at(cell.centre)) for cell in needs.corridor],
        step_deg=needs.corridor_step_deg,
        departure_utc=build.departure,
        load_weight_lb=build.trip.load_weight_lb,
    )
    # Only forecasts that gave weather date the Plan: a known Checkpoint, or a Corridor point
    # with a Risk Level in some Forecast Hour.
    used = [
        *(c.checkpoint.location for r in evaluation.routes for c in r.checkpoints if c.risk),
        *(
            cell.centre
            for cell, out in zip(needs.corridor, corridor_payload.cells, strict=True)
            if any(level is not None for level in out.level)
        ),
    ]
    plan = PlanOut(
        id=plan_id,
        created_at=build.now,
        # A Scenario's forecast date is its scenario label's; its replay time means nothing.
        forecast_fetched_at=None if build.scenario else forecasts.oldest_fetch(used),
        trip=_trip_out(build.trip, build.departure, build.zone),
        scenario=build.scenario,
        forecast_status=_forecast_status(evaluation),
        no_safe_route=evaluation.recommendation.no_safe_route,
        recommendation=recommendation_out(evaluation),
        routes=routes_out(evaluation, time_zone_at),
    )
    return plan.model_dump_json(), corridor_payload.model_dump_json()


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

    Scheduling, evaluation and serialising the snapshots are CPU work (a few hundred ms for
    a long Trip at 10 mi): they run in worker threads so the event loop keeps serving other
    requests. Database access stays on the loop.
    """
    zone = time_zone_at(trip.origin.location)
    new_trip = scenario is None and not rerun
    validate_trip(trip, origin_time_zone=zone, now=now if new_trip else None)
    departure = departure_utc(trip.departure_time, zone)
    routes = await _routes(trip, providers.routes, departure)
    location_budget: int = settings.PLAN_FORECAST_LOCATION_BUDGET
    build = _Build(trip, departure, zone, scenario, now, routes, location_budget)
    needs = await asyncio.to_thread(_forecast_needs, build)
    forecasts = await _fetch_forecasts(providers.forecasts, needs.cells, departure, needs.end)

    row = _plan_row(trip, departure, zone, scenario, now)
    row.plan_json, row.corridor_json = await asyncio.to_thread(
        _snapshots, build, row.id, needs, forecasts
    )
    await row.asave(force_insert=True)
    return row
