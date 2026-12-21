"""Weather values in the payloads are rounded for display, never across a Risk Level edge."""

from dataclasses import replace

import pytest

from plans.models import Plan
from plans.schemas.plan import RiskStatus
from plans.services.building import PlanProviders, create_plan
from plans.services.plans import corridor_payload, plan_payload
from plans.tests.fakes import LIVE_TRIP, NOW, FakeForecasts, FakeRoutes, calm_series

pytestmark = pytest.mark.django_db(transaction=True)


def _weather(*, wind: float, rain: float, snow: float) -> FakeForecasts:
    calm = calm_series()
    hours = len(calm.hours_utc)
    return FakeForecasts(
        series=replace(
            calm,
            wind_mph=(wind,) * hours,
            rain_in_per_h=(rain,) * hours,
            snow_in_per_h=(snow,) * hours,
        )
    )


async def _plan(forecasts: FakeForecasts) -> Plan:
    trip = replace(LIVE_TRIP, load_weight_lb=20_000)  # light enough for no Load Rule
    return await create_plan(trip, PlanProviders(routes=FakeRoutes(), forecasts=forecasts), now=NOW)


async def test_values_just_below_an_edge_keep_the_digits_that_show_it() -> None:
    plan = await _plan(_weather(wind=34.96, rain=0.0996, snow=0.4999))

    checkpoint = plan_payload(plan).routes[0].checkpoints[0]
    # Rounded the usual way they would read 35.0 mph, 0.100 and 0.500 in/h: a level higher.
    assert (checkpoint.wind_mph, checkpoint.rain_in_per_h, checkpoint.snow_in_per_h) == (
        34.96,
        0.0996,
        0.4999,
    )
    assert checkpoint.risk_level is RiskStatus.MODERATE
    cell = corridor_payload(plan).cells[0]
    assert (cell.wind_mph[0], cell.rain_in_per_h[0], cell.snow_in_per_h[0]) == (
        34.96,
        0.0996,
        0.4999,
    )


async def test_values_just_above_a_strict_top_edge_keep_the_digits_that_show_it() -> None:
    plan = await _plan(_weather(wind=12.0, rain=1.0004, snow=3.0004))

    checkpoint = plan_payload(plan).routes[0].checkpoints[0]
    # 1.000 and 3.000 in/h are still Severe; a hair more is No Travel.
    assert (checkpoint.rain_in_per_h, checkpoint.snow_in_per_h) == (1.0004, 3.0004)
    assert checkpoint.risk_level is RiskStatus.NO_TRAVEL


async def test_values_away_from_an_edge_are_rounded_as_usual() -> None:
    plan = await _plan(_weather(wind=34.94, rain=0.1234, snow=0.0004))

    checkpoint = plan_payload(plan).routes[0].checkpoints[0]
    assert (checkpoint.wind_mph, checkpoint.rain_in_per_h, checkpoint.snow_in_per_h) == (
        34.9,
        0.123,
        0.0,
    )
    cell = corridor_payload(plan).cells[0]
    assert (cell.wind_mph[0], cell.rain_in_per_h[0], cell.snow_in_per_h[0]) == (34.9, 0.12, 0.0)
