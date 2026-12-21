from datetime import UTC, datetime, timedelta

import pytest

from domain.evaluation import TripParameters, evaluate_route, evaluate_routes, schedule_route
from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.hours_of_service import RestStopKind
from domain.recommendation import Criterion
from domain.risk import RiskFactor, RiskLevel
from domain.route import ProfilePoint, Route

MI_PER_DEGREE_LAT = 69.093419  # along a meridian, with the 3,958.7613 mi mean Earth radius
DEPART = datetime(2026, 1, 10, 0, 0, tzinfo=UTC)
H = 3600.0


def _northbound(route_id: str, length_mi: float, drive_h: float, lng: float = -100.0) -> Route:
    """Due north from 40°N at a constant speed."""
    return Route(
        id=route_id,
        label=f"Route {route_id}",
        is_detour=False,
        polyline=(LatLng(40.0, lng), LatLng(40.0 + length_mi / MI_PER_DEGREE_LAT, lng)),
        drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(length_mi, drive_h * H)),
    )


def _forecast(wind_mph: tuple[float, ...]) -> HourlyForecast:
    n = len(wind_mph)
    return HourlyForecast(
        hours_utc=tuple(DEPART + timedelta(hours=i) for i in range(n)),
        wind_mph=wind_mph,
        gust_mph=(None,) * n,
        rain_in_per_h=(0.0,) * n,
        snow_in_per_h=(0.0,) * n,
        temperature_f=(None,) * n,
        weather_code=(None,) * n,
    )


def _close(actual: datetime, expected: datetime) -> bool:
    """Equal to well within a second: ETAs come through float interpolation."""
    return abs(actual - expected) < timedelta(milliseconds=1)


def _trip(load_weight_lb: int = 45_000, *, hours_of_service: bool = True) -> TripParameters:
    return TripParameters(
        departure_utc=DEPART,
        load_weight_lb=load_weight_lb,
        sampling_interval_mi=25.0,
        hours_of_service=hours_of_service,
    )


def test_each_checkpoint_gets_its_eta_weather_and_load_adjusted_risk() -> None:
    windy = _forecast((10.0, 30.0, 50.0, 60.0))

    evaluated = evaluate_route(_northbound("a", 100.0, 2.0), _trip(), lambda _: windy)

    checkpoints = evaluated.checkpoints
    assert [c.checkpoint.index for c in checkpoints] == [0, 1, 2, 3, 4]
    assert [c.checkpoint.mile for c in checkpoints] == pytest.approx([0, 25, 50, 75, 100])
    assert [c.checkpoint.coverage_mi for c in checkpoints] == pytest.approx(
        [12.5, 25, 25, 25, 12.5]
    )
    assert [c.checkpoint.eta_utc for c in checkpoints] == [
        DEPART,
        DEPART + timedelta(minutes=30),
        DEPART + timedelta(hours=1),
        DEPART + timedelta(hours=1, minutes=30),
        DEPART + timedelta(hours=2),
    ]
    # wind 10, 20, 30, 40, 50 mph with 45,000 lb: 40 mph -> Severe, 50 mph -> No Travel
    assert [c.level for c in checkpoints] == [
        RiskLevel.LOW,
        RiskLevel.LOW,
        RiskLevel.MODERATE,
        RiskLevel.SEVERE,
        RiskLevel.NO_TRAVEL,
    ]
    assert checkpoints[3].risk is not None
    assert checkpoints[3].risk.governing_factor is RiskFactor.WIND
    assert checkpoints[3].conditions is not None
    assert checkpoints[3].conditions.wind_mph == pytest.approx(40.0)


def test_checkpoints_sit_on_the_route_line() -> None:
    evaluated = evaluate_route(_northbound("a", 100.0, 2.0), _trip(), lambda _: None)

    middle = evaluated.checkpoints[2].checkpoint.location
    assert middle.lat == pytest.approx(40.0 + 50.0 / MI_PER_DEGREE_LAT, abs=1e-6)
    assert middle.lng == pytest.approx(-100.0)


def test_the_summary_totals_the_checkpoints() -> None:
    windy = _forecast((10.0, 30.0, 50.0, 60.0))

    summary = evaluate_route(_northbound("a", 100.0, 2.0), _trip(), lambda _: windy).summary

    assert summary.distance_mi == pytest.approx(100.0, abs=1e-6)
    assert summary.drive_s == 2 * H
    assert summary.trip_s == 2 * H
    assert summary.arrival_utc == DEPART + timedelta(hours=2)
    assert summary.low_mi == pytest.approx(37.5)
    assert summary.moderate_mi == pytest.approx(25.0)
    assert summary.severe_mi == pytest.approx(25.0)
    assert summary.no_travel_mi == pytest.approx(12.5)
    assert summary.average_risk == pytest.approx(1.5)  # (25 x 1 + 25 x 3 + 12.5 x 4) / 100


def test_checkpoints_without_a_forecast_are_unknown_miles() -> None:
    calm = _forecast((5.0, 5.0, 5.0))
    evaluated = evaluate_route(
        _northbound("a", 100.0, 2.0), _trip(), lambda point: calm if point.lat < 40.2 else None
    )

    assert [c.is_unknown for c in evaluated.checkpoints] == [False, True, True, True, True]
    assert evaluated.checkpoints[1].level is None
    assert evaluated.summary.unknown_mi == pytest.approx(87.5)
    assert evaluated.summary.low_mi == pytest.approx(12.5)


def test_an_eta_past_the_end_of_the_forecast_is_unknown() -> None:
    short = _forecast((5.0, 5.0))  # covers 00:00-01:00 only

    evaluated = evaluate_route(_northbound("a", 100.0, 2.0), _trip(), lambda _: short)

    assert [c.is_unknown for c in evaluated.checkpoints] == [False, False, False, True, True]


def test_hours_of_service_rest_stops_delay_later_etas_and_sit_where_the_clock_runs_out() -> None:
    # 1,000 mi at 50 mph is the 20 h worked example: stops at 8 h, 11 h and 19 h of driving.
    trip = TripParameters(
        departure_utc=DEPART, load_weight_lb=0, sampling_interval_mi=50.0, hours_of_service=True
    )

    scheduled = schedule_route(_northbound("a", 1000.0, 20.0), trip)

    assert [(s.kind, s.mile) for s in scheduled.rest_stops] == [
        (RestStopKind.BREAK, pytest.approx(400.0)),
        (RestStopKind.REST, pytest.approx(550.0)),
        (RestStopKind.BREAK, pytest.approx(950.0)),
    ]
    assert [s.start_utc for s in scheduled.rest_stops] == [
        DEPART + timedelta(hours=8),
        DEPART + timedelta(hours=11.5),
        DEPART + timedelta(hours=29.5),
    ]
    assert scheduled.rest_stops[1].duration_s == 10 * H
    assert scheduled.rest_stops[1].location.lat == pytest.approx(
        40.0 + 550.0 / MI_PER_DEGREE_LAT, abs=1e-6
    )
    assert scheduled.trip_s == 31 * H
    assert scheduled.arrival_utc == DEPART + timedelta(hours=31)
    etas = {round(c.mile): c.eta_utc for c in scheduled.checkpoints}
    assert _close(etas[400], DEPART + timedelta(hours=8))  # at the break: the arrival moment
    assert _close(etas[450], DEPART + timedelta(hours=9, minutes=30))
    assert _close(etas[1000], DEPART + timedelta(hours=31))


def test_with_hours_of_service_off_etas_are_pure_drive_time() -> None:
    scheduled = schedule_route(_northbound("a", 1000.0, 20.0), _trip(hours_of_service=False))

    assert scheduled.rest_stops == ()
    assert scheduled.arrival_utc == DEPART + timedelta(hours=20)


def test_evaluating_several_routes_attaches_the_recommendation() -> None:
    windy, calm = _forecast((60.0,) * 4), _forecast((5.0,) * 4)
    routes = [_northbound("windy", 100.0, 2.0), _northbound("calm", 100.0, 3.0, lng=-95.0)]

    plan = evaluate_routes(routes, _trip(), lambda point: windy if point.lng < -97.5 else calm)

    assert [r.route.id for r in plan.routes] == ["windy", "calm"]
    assert plan.routes[0].summary.no_travel_mi == pytest.approx(100.0)
    assert plan.recommendation.route_id == "calm"
    assert plan.recommendation.deciding_criterion is Criterion.NO_TRAVEL_MILES
    assert plan.recommendation.no_safe_route is False


def test_an_eta_a_fraction_of_a_second_past_the_hour_reads_the_next_hours_rain() -> None:
    # Arrival 01:00:00.400 lies in the hour ending 02:00, which carries the heavy rain.
    route = Route(
        id="a",
        label="Route a",
        is_detour=False,
        polyline=(LatLng(40.0, -100.0), LatLng(40.0 + 10.0 / MI_PER_DEGREE_LAT, -100.0)),
        drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(10.0, H + 0.4)),
    )
    rain = HourlyForecast(
        hours_utc=tuple(DEPART + timedelta(hours=i) for i in range(3)),
        wind_mph=(5.0,) * 3,
        gust_mph=(None,) * 3,
        rain_in_per_h=(0.0, 0.0, 0.3),
        snow_in_per_h=(0.0,) * 3,
        temperature_f=(None,) * 3,
        weather_code=(None,) * 3,
    )

    arrival = evaluate_route(route, _trip(), lambda _: rain).checkpoints[-1]

    assert arrival.checkpoint.eta_utc == DEPART + timedelta(hours=1, milliseconds=400)
    assert arrival.level is RiskLevel.HIGH
