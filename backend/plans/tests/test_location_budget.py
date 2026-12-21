"""A Plan's forecast locations stay within a budget below Open-Meteo's 600 a minute."""

import asyncio
from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import datetime

import pytest
from django.conf import settings
from django.test import override_settings

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, snap
from domain.route import ProfilePoint, Route
from plans.schemas.plan import ForecastStatus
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
# the 0.5° Corridor ~580 distinct locations in all, over the budget; a 1° Corridor fits.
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
    # The Corridor was thinned to the finest coarser multiple of 0.5° that fits, and says so.
    assert corridor.step_deg == 1.0
    assert corridor.cells
    assert all((c.lat / corridor.step_deg).is_integer() for c in corridor.cells)
    assert all((c.lng / corridor.step_deg).is_integer() for c in corridor.cells)
    assert _ids([LatLng(c.lat, c.lng) for c in corridor.cells]) <= _ids(requested)


async def test_a_plan_within_the_budget_keeps_the_half_degree_corridor() -> None:
    forecasts = FakeForecasts()

    plan = await create_plan(
        LIVE_TRIP, PlanProviders(routes=FakeRoutes(), forecasts=forecasts), now=NOW
    )

    assert corridor_payload(plan).step_deg == 0.5
    assert len(forecasts.calls) == 1


@dataclass
class _PacedForecasts(FakeForecasts):
    """``FakeForecasts`` that notes how many of its calls ever overlap."""

    running: int = 0
    most_running: int = 0

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        self.running += 1
        self.most_running = max(self.most_running, self.running)
        await asyncio.sleep(0.01)
        try:
            return await super().hourly_forecasts(locations, start_utc=start_utc, end_utc=end_utc)
        finally:
            self.running -= 1


async def test_checkpoints_beyond_the_budget_are_all_fetched_in_sequential_batches() -> None:
    forecasts = _PacedForecasts(hours=200)
    budget = 40

    with override_settings(PLAN_FORECAST_LOCATION_BUDGET=budget):
        plan = await create_plan(
            TEN_MILE_TRIP,
            PlanProviders(routes=FakeRoutes(answer=THREE_LONG_ROUTES), forecasts=forecasts),
            now=NOW,
        )

    payload = plan_payload(plan)
    checkpoints = [LatLng(c.lat, c.lng) for r in payload.routes for c in r.checkpoints]
    assert len(_ids(checkpoints)) > budget
    assert _ids(checkpoints) <= _ids(_requested(forecasts))
    assert payload.forecast_status is ForecastStatus.COMPLETE
    assert len(forecasts.calls) > 1
    assert all(len(locations) <= budget for locations, _, _ in forecasts.calls)
    assert forecasts.most_running == 1
    assert corridor_payload(plan).cells  # the Corridor is never empty
