"""A Plan's forecast locations stay within a budget below Open-Meteo's 600 a minute."""

import itertools
from collections.abc import Sequence
from dataclasses import replace

import pytest
from django.conf import settings
from django.test import override_settings

from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, snap
from domain.route import ProfilePoint, Route
from plans.models import Plan
from plans.schemas.plan import ForecastStatus, RiskStatus, RouteOut
from plans.services.building import PlanProviders, create_plan
from plans.services.plans import corridor_payload, plan_payload
from plans.tests.fakes import LIVE_TRIP, NOW, FakeForecasts, FakeRoutes

pytestmark = pytest.mark.django_db(transaction=True)

H = 3600.0


def _straight(index: int, lat_offset: float) -> Route:
    """A straight ~1,700 mi Route from southern California to Illinois, at 50 mph."""
    return Route(
        id=f"route-{index}",
        label=f"Route {index}",
        is_detour=False,
        polyline=(LatLng(35.0 + lat_offset, -120.0), LatLng(40.0 + lat_offset, -90.0)),
        drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(1_700.0, 34 * H)),
    )


# Three such Routes ~40 mi apart at a 10 mi Sampling Interval: ~420 Checkpoint cells, and with
# the 0.25° or 0.5° Corridor over 500 distinct locations in all, over the budget; a 1° Corridor
# fits.
THREE_LONG_ROUTES = (_straight(1, 0.0), _straight(2, 0.6), _straight(3, 1.2))
TEN_MILE_TRIP = replace(LIVE_TRIP, sampling_interval_mi=10)


def _ids(points: Sequence[LatLng]) -> set[str]:
    return {snap(p, FORECAST_STEP_DEG).id for p in points}


def _requested(forecasts: FakeForecasts) -> list[LatLng]:
    return [p for locations, _, _ in forecasts.calls for p in locations]


async def test_the_default_budget_is_safely_below_open_meteos_600_a_minute() -> None:
    assert settings.PLAN_FORECAST_LOCATION_BUDGET == 500


async def test_a_long_cold_plan_asks_for_no_more_locations_than_the_budget() -> None:
    forecasts = FakeForecasts(hours=200)

    plan = await create_plan(
        TEN_MILE_TRIP,
        PlanProviders(routes=FakeRoutes(answer=THREE_LONG_ROUTES), forecasts=forecasts),
        now=NOW,
    )

    requested = _requested(forecasts)
    assert len(_ids(requested)) == len(requested) <= 500
    payload = plan_payload(plan)
    checkpoints = [LatLng(c.lat, c.lng) for r in payload.routes for c in r.checkpoints]
    assert _ids(checkpoints) <= _ids(requested)
    assert payload.forecast_status is ForecastStatus.COMPLETE
    corridor = corridor_payload(plan)
    # The Corridor was thinned to the finest coarser grid that fits, and says so.
    assert corridor.step_deg == 1.0
    assert corridor.cells
    assert all((c.lat / corridor.step_deg).is_integer() for c in corridor.cells)
    assert all((c.lng / corridor.step_deg).is_integer() for c in corridor.cells)
    assert _ids([LatLng(c.lat, c.lng) for c in corridor.cells]) <= _ids(requested)


async def test_a_plan_within_the_budget_keeps_the_quarter_degree_corridor() -> None:
    forecasts = FakeForecasts()

    plan = await create_plan(
        LIVE_TRIP, PlanProviders(routes=FakeRoutes(), forecasts=forecasts), now=NOW
    )

    assert corridor_payload(plan).step_deg == 0.25
    assert len(forecasts.calls) == 1


def _checkpoint_ids(plan_routes: Sequence[RouteOut]) -> set[str]:
    return _ids([LatLng(c.lat, c.lng) for r in plan_routes for c in r.checkpoints])


async def _build(budget: int, forecasts: FakeForecasts) -> Plan:
    with override_settings(PLAN_FORECAST_LOCATION_BUDGET=budget):
        return await create_plan(
            TEN_MILE_TRIP,
            PlanProviders(routes=FakeRoutes(answer=THREE_LONG_ROUTES), forecasts=forecasts),
            now=NOW,
        )


async def test_a_corridor_too_big_even_at_its_coarsest_gets_only_the_locations_left() -> None:
    roomy = await _build(10_000, FakeForecasts(hours=200))
    checkpoint_cells = len(_checkpoint_ids(plan_payload(roomy).routes))
    budget = checkpoint_cells + 3
    forecasts = FakeForecasts(hours=200)

    plan = await _build(budget, forecasts)

    requested = _requested(forecasts)
    assert len(requested) == len(_ids(requested)) == budget
    assert plan_payload(plan).forecast_status is ForecastStatus.COMPLETE
    corridor = corridor_payload(plan)
    assert corridor.step_deg == 2.0
    corridor_ids = _ids([LatLng(c.lat, c.lng) for c in corridor.cells])
    assert corridor_ids <= _ids(requested)
    added = [
        c
        for c in corridor.cells
        if snap(LatLng(c.lat, c.lng), FORECAST_STEP_DEG).id
        not in _checkpoint_ids(plan_payload(plan).routes)
    ]
    assert len(added) == 3
    lngs = sorted(c.lng for c in added)
    assert lngs[0] <= -116.0
    assert lngs[-1] >= -94.0


async def test_checkpoints_beyond_the_budget_are_spread_along_each_route_and_the_rest_unknown() -> (
    None
):
    budget = 40
    forecasts = FakeForecasts(hours=200)

    plan = await _build(budget, forecasts)

    requested = _requested(forecasts)
    assert len(requested) == len(_ids(requested)) == budget
    payload = plan_payload(plan)
    assert payload.forecast_status is ForecastStatus.PARTIAL
    for route in payload.routes:
        known = [c for c in route.checkpoints if c.risk_level is not RiskStatus.UNKNOWN]
        assert route.checkpoints[0] in known
        assert route.checkpoints[-1] in known
        miles = sorted(c.mile for c in known)
        assert max(b - a for a, b in itertools.pairwise(miles)) < 300  # no long blind stretch
        assert route.summary.unknown_mi > 0
    corridor = corridor_payload(plan)
    assert _ids([LatLng(c.lat, c.lng) for c in corridor.cells]) <= _ids(requested)
