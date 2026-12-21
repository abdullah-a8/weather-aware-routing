"""Building a Plan: the one place the domain and the providers meet (ADR 0009).

Trip -> Origin time zone -> Departure Time in UTC -> Routes -> Checkpoint and Corridor cells
-> one batched forecast request for all of them -> evaluation and Corridor frames -> a saved,
immutable Plan. Checkpoint and Corridor forecasts share one window (Departure Time to the
later of the last arrival and Forecast Hour 48) so they go out as one deduplicated batch; the
forecast provider fetches its chunks concurrently. The batch stays within a location budget
below Open-Meteo's 600 a minute by thinning the Corridor; Checkpoints beyond it on their own
are all fetched, in budget-sized batches one after another.
"""

import asyncio
import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from itertools import batched

from django.conf import settings

from domain.corridor import FORECAST_HOURS
from domain.evaluation import Evaluation, TripParameters, evaluate_routes, schedule_route
from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import (
    CORRIDOR_STEP_DEG,
    FORECAST_STEP_DEG,
    GridCell,
    snap,
    thinned_corridor_cells,
)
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

    @property
    def oldest_fetch(self) -> datetime | None:
        """When the oldest of these forecasts was fetched; ``None`` if none says."""
        times = [f.fetched_at for f in self.by_cell.values() if f and f.fetched_at]
        return min(times, default=None)


def _forecast_status(evaluation: Evaluation) -> ForecastStatus:
    """Complete when no Checkpoint is Unknown, unavailable when all are, else partial."""
    unknown = [c.is_unknown for r in evaluation.routes for c in r.checkpoints]
    if not any(unknown):
        return ForecastStatus.COMPLETE
    return ForecastStatus.UNAVAILABLE if all(unknown) else ForecastStatus.PARTIAL


async def _fetch_batches(
    provider: ForecastProvider,
    cells: Sequence[GridCell],
    start: datetime,
    end: datetime,
    batch_size: int,
) -> list[HourlyForecast | None]:
    """One request if ``cells`` fit in a batch, else batch after batch, never at once."""
    series: list[HourlyForecast | None] = []
    for batch in batched(cells, batch_size, strict=False):
        series.extend(
            await provider.hourly_forecasts([c.centre for c in batch], start_utc=start, end_utc=end)
        )
    return series


async def _fetch_forecasts(
    provider: ForecastProvider,
    points: Sequence[LatLng],
    start: datetime,
    end: datetime,
    budget: int,
) -> _Forecasts:
    """Forecasts of every distinct 0.25° cell among ``points``, fetched ``budget`` cells at a
    time; an outage leaves them Unknown.

    Throttling (``ProviderRateLimitedError``) is not an outage: it propagates.
    """
    cells = sorted({snap(p, FORECAST_STEP_DEG) for p in points})
    try:
        series = await _fetch_batches(provider, cells, start, end, budget)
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
    """The Corridor cells and their grid step, and every place and the window to fetch
    forecasts for."""

    corridor: tuple[GridCell, ...]
    corridor_step_deg: float
    points: tuple[LatLng, ...]
    end: datetime


def _budgeted_corridor(build: _Build, checkpoints: Sequence[LatLng]) -> tuple[GridCell, ...]:
    """The Corridor, thinned until its cells add no more forecast locations than the budget
    leaves after the Checkpoint cells (which always come first)."""
    taken = {snap(p, FORECAST_STEP_DEG) for p in checkpoints}
    left = build.location_budget - len(taken)

    def fits(cells: Sequence[GridCell]) -> bool:
        return len({snap(c.centre, FORECAST_STEP_DEG) for c in cells} - taken) <= left

    return thinned_corridor_cells((r.polyline for r in build.routes), fits=fits)


def _forecast_needs(build: _Build) -> _Needs:
    scheduled = [schedule_route(route, build.parameters) for route in build.routes]
    checkpoints = [c.location for s in scheduled for c in s.checkpoints]
    corridor = _budgeted_corridor(build, checkpoints)
    return _Needs(
        corridor=corridor,
        corridor_step_deg=corridor[0].step_deg if corridor else CORRIDOR_STEP_DEG,
        points=(*checkpoints, *(cell.centre for cell in corridor)),
        end=max([build.departure + _CORRIDOR_SPAN, *(s.arrival_utc for s in scheduled)]),
    )


def _snapshots(
    build: _Build, plan_id: str, needs: _Needs, forecasts: _Forecasts
) -> tuple[str, str]:
    """The Plan and Corridor payloads as JSON, evaluated against ``forecasts``."""
    evaluation = evaluate_routes(build.routes, build.parameters, forecasts.at)
    plan = PlanOut(
        id=plan_id,
        created_at=build.now,
        # A Scenario's forecast date is its scenario label's; its replay time means nothing.
        forecast_fetched_at=None if build.scenario else forecasts.oldest_fetch,
        trip=_trip_out(build.trip, build.departure, build.zone),
        scenario=build.scenario,
        forecast_status=_forecast_status(evaluation),
        no_safe_route=evaluation.recommendation.no_safe_route,
        recommendation=recommendation_out(evaluation),
        routes=routes_out(evaluation, time_zone_at),
    )
    corridor_payload = corridor_out(
        plan_id,
        [(cell, forecasts.at(cell.centre)) for cell in needs.corridor],
        step_deg=needs.corridor_step_deg,
        departure_utc=build.departure,
        load_weight_lb=build.trip.load_weight_lb,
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
    forecasts = await _fetch_forecasts(
        providers.forecasts, needs.points, departure, needs.end, location_budget
    )

    row = _plan_row(trip, departure, zone, scenario, now)
    row.plan_json, row.corridor_json = await asyncio.to_thread(
        _snapshots, build, row.id, needs, forecasts
    )
    await row.asave(force_insert=True)
    return row
