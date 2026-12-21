"""Evaluating Routes for a Trip: Checkpoints with ETAs, their weather and risk, and the totals.

``schedule_route`` needs no weather, so callers can use it to learn which places and times to
fetch forecasts for before calling ``evaluate_route`` / ``evaluate_routes``.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.hours_of_service import RestStopKind, schedule_drive
from domain.recommendation import Recommendation, recommend
from domain.risk import RiskAssessment, RiskLevel, assess
from domain.route import Route, RouteGeometry
from domain.sampling import place_checkpoints
from domain.summary import RouteSummary, summarize
from domain.weather import Conditions

type ForecastLookup = Callable[[LatLng], HourlyForecast | None]
"""The hourly forecast covering a location, or ``None`` if it could not be had."""


@dataclass(frozen=True, slots=True)
class TripParameters:
    """What evaluation needs from a Trip besides its Routes."""

    departure_utc: datetime
    load_weight_lb: int
    sampling_interval_mi: float
    hours_of_service: bool


@dataclass(frozen=True, slots=True)
class ScheduledCheckpoint:
    index: int
    mile: float
    coverage_mi: float
    location: LatLng
    eta_utc: datetime


@dataclass(frozen=True, slots=True)
class LocatedRestStop:
    kind: RestStopKind
    mile: float
    location: LatLng
    start_utc: datetime
    duration_s: float


@dataclass(frozen=True, slots=True)
class ScheduledRoute:
    """A Route with its Checkpoints and Rest Stops placed in space and time."""

    route: Route
    distance_mi: float
    drive_s: float
    trip_s: float
    arrival_utc: datetime
    checkpoints: tuple[ScheduledCheckpoint, ...]
    rest_stops: tuple[LocatedRestStop, ...]


@dataclass(frozen=True, slots=True)
class EvaluatedCheckpoint:
    checkpoint: ScheduledCheckpoint
    conditions: Conditions | None
    risk: RiskAssessment | None

    @property
    def is_unknown(self) -> bool:
        return self.risk is None

    @property
    def level(self) -> RiskLevel | None:
        """The Risk Level, or ``None`` when Unknown."""
        return self.risk.level if self.risk is not None else None


@dataclass(frozen=True, slots=True)
class EvaluatedRoute:
    route: Route
    checkpoints: tuple[EvaluatedCheckpoint, ...]
    rest_stops: tuple[LocatedRestStop, ...]
    summary: RouteSummary


@dataclass(frozen=True, slots=True)
class Evaluation:
    """Every evaluated Route of a Trip, in the given order, and the Recommendation."""

    routes: tuple[EvaluatedRoute, ...]
    recommendation: Recommendation


def schedule_route(route: Route, trip: TripParameters) -> ScheduledRoute:
    """Place Checkpoints and Rest Stops along ``route`` and give each its moment."""
    geometry = RouteGeometry(route)
    drive = schedule_drive(geometry.total_drive_s, hours_of_service=trip.hours_of_service)

    def moment(elapsed_s: float) -> datetime:
        # To the millisecond: float noise (far smaller) must not tip an ETA on an hour stamp
        # into the next hour, while a real fraction of a second past it still does.
        return trip.departure_utc + timedelta(seconds=round(elapsed_s, 3))

    checkpoints = tuple(
        ScheduledCheckpoint(
            index=index,
            mile=placement.mile,
            coverage_mi=placement.coverage_mi,
            location=geometry.point_at(placement.mile),
            eta_utc=moment(drive.elapsed_s(geometry.drive_s_at(placement.mile))),
        )
        for index, placement in enumerate(
            place_checkpoints(geometry.length_mi, trip.sampling_interval_mi)
        )
    )
    rest_stops = tuple(
        LocatedRestStop(
            kind=stop.kind,
            mile=(mile := geometry.mile_at_drive_s(stop.drive_s)),
            location=geometry.point_at(mile),
            start_utc=moment(stop.start_s),
            duration_s=stop.duration_s,
        )
        for stop in drive.rest_stops
    )
    return ScheduledRoute(
        route=route,
        distance_mi=geometry.length_mi,
        drive_s=geometry.total_drive_s,
        trip_s=drive.trip_s,
        arrival_utc=moment(drive.trip_s),
        checkpoints=checkpoints,
        rest_stops=rest_stops,
    )


def _evaluate_checkpoint(
    checkpoint: ScheduledCheckpoint, load_weight_lb: int, forecast_for: ForecastLookup
) -> EvaluatedCheckpoint:
    forecast = forecast_for(checkpoint.location)
    conditions = forecast.conditions_at(checkpoint.eta_utc) if forecast is not None else None
    return EvaluatedCheckpoint(
        checkpoint=checkpoint,
        conditions=conditions,
        risk=assess(conditions, load_weight_lb=load_weight_lb),
    )


def evaluate_route(
    route: Route, trip: TripParameters, forecast_for: ForecastLookup
) -> EvaluatedRoute:
    """Schedule ``route``, read each Checkpoint's weather at its ETA, assess and total it."""
    scheduled = schedule_route(route, trip)
    checkpoints = tuple(
        _evaluate_checkpoint(c, trip.load_weight_lb, forecast_for) for c in scheduled.checkpoints
    )
    summary = summarize(
        ((c.checkpoint.coverage_mi, c.level) for c in checkpoints),
        distance_mi=scheduled.distance_mi,
        drive_s=scheduled.drive_s,
        trip_s=scheduled.trip_s,
        arrival_utc=scheduled.arrival_utc,
    )
    return EvaluatedRoute(
        route=route, checkpoints=checkpoints, rest_stops=scheduled.rest_stops, summary=summary
    )


def evaluate_routes(
    routes: Sequence[Route], trip: TripParameters, forecast_for: ForecastLookup
) -> Evaluation:
    """Evaluate every Route of a Trip and recommend one."""
    evaluated = tuple(evaluate_route(route, trip, forecast_for) for route in routes)
    return Evaluation(
        routes=evaluated,
        recommendation=recommend({r.route.id: r.summary for r in evaluated}),
    )
