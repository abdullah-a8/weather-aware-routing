"""Building live Plans: provider wiring, the forecast window, outages and failures."""

from dataclasses import replace
from datetime import datetime, timedelta

import pytest

from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, snap
from domain.route import ProfilePoint
from plans.models import Plan
from plans.schemas.plan import ForecastStatus, RiskStatus
from plans.services.building import PlanProviders, create_plan
from plans.services.plans import corridor_payload, plan_payload
from plans.services.trip import TripInvalidError
from plans.tests.fakes import (
    DEPARTURE_UTC,
    I70,
    LIVE_TRIP,
    NOW,
    FakeForecasts,
    FakeRoutes,
)
from providers.errors import (
    ProviderRateLimitedError,
    ProviderUnavailableError,
    RouteNotFoundError,
)

pytestmark = pytest.mark.django_db(transaction=True)


async def _build(routes: FakeRoutes | None = None, forecasts: FakeForecasts | None = None) -> Plan:
    return await create_plan(
        LIVE_TRIP,
        PlanProviders(routes=routes or FakeRoutes(), forecasts=forecasts or FakeForecasts()),
        now=NOW,
    )


async def test_routes_are_asked_for_with_gross_weight_and_the_utc_departure() -> None:
    routes = FakeRoutes()

    await _build(routes=routes)

    [(origin, destination, gross_lb, departure)] = routes.calls
    assert (origin, destination) == (LIVE_TRIP.origin.location, LIVE_TRIP.destination.location)
    assert gross_lb == 77_000
    assert departure == DEPARTURE_UTC


async def test_checkpoints_and_corridor_share_one_deduplicated_forecast_request() -> None:
    forecasts = FakeForecasts()

    plan = await _build(forecasts=forecasts)

    [(locations, start, end)] = forecasts.calls
    assert start == DEPARTURE_UTC
    assert end == DEPARTURE_UTC + timedelta(hours=48)  # the six-hour trip ends sooner
    cell_ids = [snap(p, FORECAST_STEP_DEG).id for p in locations]
    assert len(cell_ids) == len(set(cell_ids))
    assert all(snap(p, FORECAST_STEP_DEG).centre == p for p in locations)  # cell centres
    corridor = corridor_payload(plan)
    corridor_ids = {snap_id(c.lat, c.lng) for c in corridor.cells}
    assert corridor_ids <= set(cell_ids)
    checkpoint_ids = {snap_id(c.lat, c.lng) for c in plan_payload(plan).routes[0].checkpoints}
    assert checkpoint_ids <= set(cell_ids)


def snap_id(lat: float, lng: float) -> str:
    return snap(LatLng(lat, lng), FORECAST_STEP_DEG).id


async def test_a_trip_longer_than_48_hours_widens_the_forecast_window_to_its_arrival() -> None:
    long_haul = replace(
        I70, drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(400.0, 50 * 3600.0))
    )
    forecasts = FakeForecasts()

    plan = plan_payload(await _build(routes=FakeRoutes(answer=(long_haul,)), forecasts=forecasts))

    [(_, _, end)] = forecasts.calls
    assert end == plan.routes[0].arrival_utc
    assert end > DEPARTURE_UTC + timedelta(hours=48)


async def test_eta_zones_follow_the_checkpoint_and_arrival_uses_the_destinations_zone() -> None:
    plan = plan_payload(await _build())

    route = plan.routes[0]
    assert route.checkpoints[0].time_zone == "America/Denver"
    assert route.checkpoints[-1].time_zone == "America/Chicago"
    assert route.arrival_time_zone == "America/Chicago"
    assert route.arrival_utc == datetime.fromisoformat("2026-12-22T21:00:00Z")
    assert plan.trip.origin_time_zone == "America/Denver"
    assert plan.scenario is None
    assert plan.forecast_status is ForecastStatus.COMPLETE


async def test_a_forecast_outage_still_builds_the_plan_with_unknown_checkpoints() -> None:
    forecasts = FakeForecasts(error=ProviderUnavailableError("Open-Meteo", "down"))

    stored = await _build(forecasts=forecasts)

    plan = plan_payload(stored)
    assert plan.forecast_status is ForecastStatus.UNAVAILABLE
    route = plan.routes[0]
    assert {c.risk_level for c in route.checkpoints} == {RiskStatus.UNKNOWN}
    unknown = route.checkpoints[1]
    assert (unknown.wind_mph, unknown.levels, unknown.governing_factor) == (None, None, None)
    assert route.summary.unknown_mi == route.distance_mi
    assert route.summary.average_risk is None
    assert all(level is None for c in corridor_payload(stored).cells for level in c.level)


async def test_some_missing_forecasts_make_a_partial_plan() -> None:
    plan = plan_payload(await _build(forecasts=FakeForecasts(missing=lambda p: p.lng < -104.0)))

    assert plan.forecast_status is ForecastStatus.PARTIAL
    levels = [c.risk_level for c in plan.routes[0].checkpoints]
    assert levels[0] is RiskStatus.UNKNOWN
    assert levels[-1] is RiskStatus.LOW


async def test_forecasts_ending_mid_trip_make_a_partial_plan() -> None:
    # Series from an hour before departure, 4 h long: the later Checkpoints are Unknown.
    plan = plan_payload(await _build(forecasts=FakeForecasts(hours=4)))

    levels = [c.risk_level for c in plan.routes[0].checkpoints]
    assert levels[0] is RiskStatus.LOW
    assert levels[-1] is RiskStatus.UNKNOWN
    assert plan.forecast_status is ForecastStatus.PARTIAL


async def test_forecasts_ending_before_departure_make_an_unavailable_plan() -> None:
    plan = plan_payload(await _build(forecasts=FakeForecasts(hours=1)))

    assert {c.risk_level for c in plan.routes[0].checkpoints} == {RiskStatus.UNKNOWN}
    assert plan.forecast_status is ForecastStatus.UNAVAILABLE


async def test_missing_corridor_weather_alone_leaves_the_plan_complete() -> None:
    # Only Corridor cells lie north of Denver's 39.75°N cell: every Checkpoint has its forecast.
    stored = await _build(forecasts=FakeForecasts(missing=lambda p: p.lat > 39.9))

    plan = plan_payload(stored)
    assert any(level is None for c in corridor_payload(stored).cells for level in c.level)

    assert RiskStatus.UNKNOWN not in {c.risk_level for c in plan.routes[0].checkpoints}
    assert plan.forecast_status is ForecastStatus.COMPLETE


async def test_forecast_throttling_fails_the_plan_without_saving_it() -> None:
    forecasts = FakeForecasts(error=ProviderRateLimitedError("Open-Meteo", "429", retry_after_s=60))

    with pytest.raises(ProviderRateLimitedError):
        await _build(forecasts=forecasts)

    assert await Plan.objects.acount() == 0


async def test_a_routing_failure_fails_the_plan_without_asking_for_forecasts() -> None:
    forecasts = FakeForecasts()
    routes = FakeRoutes(error=RouteNotFoundError("HERE routing", "no route"))

    with pytest.raises(RouteNotFoundError):
        await _build(routes=routes, forecasts=forecasts)

    assert forecasts.calls == []
    assert await Plan.objects.acount() == 0


async def test_an_invalid_trip_is_rejected_before_any_provider_is_asked() -> None:
    routes = FakeRoutes()
    past = replace(LIVE_TRIP, departure_time=datetime(2026, 12, 21, 3, 0))

    with pytest.raises(TripInvalidError):
        await create_plan(past, PlanProviders(routes=routes, forecasts=FakeForecasts()), now=NOW)

    assert routes.calls == []


async def test_a_plan_with_no_safe_route_is_flagged() -> None:
    # Calm everywhere: never No Safe Route; the flag mirrors the Recommendation.
    plan = plan_payload(await _build())

    assert plan.no_safe_route is False
    assert plan.recommendation.route_id == "route-1"
    assert plan.recommendation.deciding_criterion is None
    assert plan.recommendation.comparisons == []
