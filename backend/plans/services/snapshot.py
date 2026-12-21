"""Turning a domain ``Evaluation`` into the Plan payload's Routes and Recommendation.

Values are rounded for display only (everything was decided on unrounded numbers): miles
and coverage to 0.01 mi, Average Risk to 0.01 as it is ranked, wind and temperature to 0.1,
rain and snow to 0.001 in/h, coordinates to 5 decimals (about 1 m), durations to whole
seconds. Wind, rain and snow keep more digits where rounding would carry them across a Risk
Level edge, and Route and Risk miles where it would change how they read (``rounding``).
"""

from collections.abc import Callable, Mapping

from domain.evaluation import EvaluatedCheckpoint, EvaluatedRoute, Evaluation, LocatedRestStop
from domain.geo import LatLng
from domain.recommendation import Criterion, has_miles
from domain.risk import RiskLevel
from domain.route import RouteGeometry
from domain.summary import RouteSummary
from plans.schemas.plan import (
    CheckpointOut,
    ComparisonOut,
    FactorLevels,
    RecommendationOut,
    RestStopOut,
    RiskLevelName,
    RiskStatus,
    RouteOut,
    RouteSummaryOut,
)
from plans.services.geometry import DEFAULT_TOLERANCE_M, SimplifiedLine
from plans.services.rounding import miles_value, rain_value, snow_value, wind_value

type ZoneLookup = Callable[[LatLng], str]


def _opt(value: float | None, digits: int) -> float | None:
    return None if value is None else round(value, digits)


def _coordinate(value: float) -> float:
    return round(value, 5)


def _level_name(level: RiskLevel) -> RiskLevelName:
    return RiskLevelName[level.name]


def risk_status(level: RiskLevel | None) -> RiskStatus:
    return RiskStatus.UNKNOWN if level is None else RiskStatus[level.name]


def _line_index(index: float) -> float:
    return round(index, 6)


def _checkpoint(
    evaluated: EvaluatedCheckpoint, zone_at: ZoneLookup, line_index: float
) -> CheckpointOut:
    checkpoint, conditions, risk = evaluated.checkpoint, evaluated.conditions, evaluated.risk
    return CheckpointOut(
        index=checkpoint.index,
        lat=_coordinate(checkpoint.location.lat),
        lng=_coordinate(checkpoint.location.lng),
        mile=round(checkpoint.mile, 2),
        coverage_mi=round(checkpoint.coverage_mi, 2),
        eta_utc=checkpoint.eta_utc,
        time_zone=zone_at(checkpoint.location),
        wind_mph=wind_value(conditions.wind_mph, 1) if conditions else None,
        gust_mph=_opt(conditions.gust_mph, 1) if conditions else None,
        rain_in_per_h=rain_value(conditions.rain_in_per_h, 3) if conditions else None,
        snow_in_per_h=snow_value(conditions.snow_in_per_h, 3) if conditions else None,
        temperature_f=_opt(conditions.temperature_f, 1) if conditions else None,
        weather_code=conditions.weather_code if conditions else None,
        levels=FactorLevels(
            wind=_level_name(risk.wind), rain=_level_name(risk.rain), snow=_level_name(risk.snow)
        )
        if risk
        else None,
        risk_level=risk_status(evaluated.level),
        governing_factor=risk.governing_factor if risk else None,
        line_index=_line_index(line_index),
    )


def _rest_stop(stop: LocatedRestStop, zone_at: ZoneLookup, line_index: float) -> RestStopOut:
    return RestStopOut(
        kind=stop.kind,
        lat=_coordinate(stop.location.lat),
        lng=_coordinate(stop.location.lng),
        mile=round(stop.mile, 2),
        start_utc=stop.start_utc,
        time_zone=zone_at(stop.location),
        duration_s=round(stop.duration_s),
        line_index=_line_index(line_index),
    )


def _summary(summary: RouteSummary) -> RouteSummaryOut:
    return RouteSummaryOut(
        low_mi=miles_value(summary.low_mi),
        moderate_mi=miles_value(summary.moderate_mi),
        high_mi=miles_value(summary.high_mi),
        severe_mi=miles_value(summary.severe_mi),
        no_travel_mi=miles_value(summary.no_travel_mi),
        unknown_mi=miles_value(summary.unknown_mi),
        average_risk=_opt(summary.average_risk, 2),  # as the Recommendation ranks it
    )


def _route(evaluated: EvaluatedRoute, zone_at: ZoneLookup) -> RouteOut:
    route, summary = evaluated.route, evaluated.summary
    line = SimplifiedLine(route.polyline, tolerance_m=DEFAULT_TOLERANCE_M)
    geometry = RouteGeometry(route)

    def line_index(mile: float) -> float:
        return line.index_of(geometry.position_at(mile))

    return RouteOut(
        id=route.id,
        label=route.label,
        is_detour=route.is_detour,
        geometry=[(_coordinate(p.lng), _coordinate(p.lat)) for p in line.points],
        distance_mi=miles_value(summary.distance_mi),
        drive_s=round(summary.drive_s),
        trip_s=round(summary.trip_s),
        arrival_utc=summary.arrival_utc,
        arrival_time_zone=zone_at(route.polyline[-1]),
        rest_stops=[_rest_stop(s, zone_at, line_index(s.mile)) for s in evaluated.rest_stops],
        checkpoints=[
            _checkpoint(c, zone_at, line_index(c.checkpoint.mile)) for c in evaluated.checkpoints
        ],
        summary=_summary(summary),
    )


def routes_out(evaluation: Evaluation, zone_at: ZoneLookup) -> list[RouteOut]:
    return [_route(r, zone_at) for r in evaluation.routes]


def _compared_miles(miles: float) -> float:
    """Miles to 0.1 as compared; a sliver that would read 0.0 keeps hundredths (at least
    0.01), since any miles rank behind none."""
    rounded = round(miles, 1)
    if rounded == 0 and has_miles(miles):
        return max(round(miles, 2), 0.01)
    return rounded


def _compared_value(summary: RouteSummary, criterion: Criterion) -> float | None:
    """The value as the Recommendation compares it (see ``domain.recommendation``)."""
    match criterion:
        case Criterion.NO_TRAVEL_MILES:
            return _compared_miles(summary.no_travel_mi)
        case Criterion.SEVERE_MILES:
            return _compared_miles(summary.severe_mi)
        case Criterion.HIGH_MILES:
            return _compared_miles(summary.high_mi)
        case Criterion.AVERAGE_RISK:
            return _opt(summary.average_risk, 2)
        case Criterion.TRIP_TIME:
            return float(round(summary.trip_s))


def recommendation_out(evaluation: Evaluation) -> RecommendationOut:
    recommendation = evaluation.recommendation
    summaries: Mapping[str, RouteSummary] = {r.route.id: r.summary for r in evaluation.routes}
    best = summaries[recommendation.route_id]

    def comparison(route_id: str, criterion: Criterion | None) -> ComparisonOut:
        if criterion is None:
            return ComparisonOut(
                route_id=route_id, criterion=None, recommended_value=None, other_value=None
            )
        return ComparisonOut(
            route_id=route_id,
            criterion=criterion,
            recommended_value=_compared_value(best, criterion),
            other_value=_compared_value(summaries[route_id], criterion),
        )

    return RecommendationOut(
        route_id=recommendation.route_id,
        deciding_criterion=recommendation.deciding_criterion,
        ranking=list(recommendation.ranking),
        comparisons=[comparison(c.route_id, c.criterion) for c in recommendation.comparisons],
    )
