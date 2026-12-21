"""A Plan says when its forecasts were fetched, apart from when it was built."""

import json
from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta

import pytest

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from plans.models import Plan
from plans.schemas.plan import ForecastStatus
from plans.services.building import PlanProviders, create_plan
from plans.services.forecast_cache import CachingForecastProvider
from plans.services.plans import find_plan, plan_json, plan_payload
from plans.services.scenario_plans import create_scenario_plan
from plans.tests.fakes import (
    DEPARTURE_UTC,
    LIVE_TRIP,
    NOW,
    FakeForecasts,
    FakeRoutes,
    calm_series,
)
from providers.errors import ProviderUnavailableError

pytestmark = pytest.mark.django_db(transaction=True)

OLDER = datetime(2026, 12, 21, 11, 10, tzinfo=UTC)
NEWER = datetime(2026, 12, 21, 11, 50, tzinfo=UTC)


@dataclass
class _StampedForecasts(FakeForecasts):
    """Calm weather, fetched at ``OLDER`` west of 100°W and at ``NEWER`` east of it."""

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        series = await super().hourly_forecasts(locations, start_utc=start_utc, end_utc=end_utc)
        return [
            None if s is None else replace(s, fetched_at=OLDER if p.lng < -100 else NEWER)
            for p, s in zip(locations, series, strict=True)
        ]


async def test_a_plan_is_as_old_as_the_oldest_forecast_it_used() -> None:
    plan = await create_plan(
        LIVE_TRIP, PlanProviders(routes=FakeRoutes(), forecasts=_StampedForecasts()), now=NOW
    )

    payload = plan_payload(plan)
    assert payload.forecast_fetched_at == OLDER  # Denver's end of the Route, west of 100°W
    assert payload.created_at == NOW


@dataclass
class _StaleWestForecasts(FakeForecasts):
    """Calm weather east of 100°W fetched at ``NEWER``; west of it, a series fetched at
    ``OLDER`` that ended days before the Departure Time, so it gives no usable weather."""

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        self.calls.append((list(locations), start_utc, end_utc))
        long_gone = replace(calm_series(DEPARTURE_UTC - timedelta(days=10)), fetched_at=OLDER)
        current = replace(calm_series(), fetched_at=NEWER)
        return [long_gone if p.lng < -100 else current for p in locations]


async def test_a_forecast_that_gave_no_usable_weather_does_not_date_the_plan() -> None:
    plan = await create_plan(
        LIVE_TRIP, PlanProviders(routes=FakeRoutes(), forecasts=_StaleWestForecasts()), now=NOW
    )

    payload = plan_payload(plan)
    assert payload.forecast_status is ForecastStatus.PARTIAL  # Denver's end is Unknown
    assert payload.forecast_fetched_at == NEWER


class _Clock:
    def __init__(self, now: datetime) -> None:
        self.now = now

    def __call__(self) -> datetime:
        return self.now


async def test_a_plan_from_cached_forecasts_keeps_their_fetch_time() -> None:
    clock = _Clock(OLDER)
    forecasts = CachingForecastProvider(FakeForecasts(), now=clock)
    providers = PlanProviders(routes=FakeRoutes(), forecasts=forecasts)
    first = await create_plan(LIVE_TRIP, providers, now=OLDER)
    clock.now = NEWER

    second = await create_plan(LIVE_TRIP, providers, now=NEWER)

    assert plan_payload(first).forecast_fetched_at == OLDER
    assert plan_payload(second).forecast_fetched_at == OLDER  # the same weather
    assert plan_payload(second).created_at == NEWER


async def test_without_any_forecast_there_is_no_fetch_time() -> None:
    outage = FakeForecasts(error=ProviderUnavailableError("Open-Meteo", "down"))

    plan = await create_plan(
        LIVE_TRIP, PlanProviders(routes=FakeRoutes(), forecasts=outage), now=NOW
    )

    assert plan_payload(plan).forecast_fetched_at is None


async def test_a_scenario_plan_has_no_fetch_time_but_its_recorded_forecast_date() -> None:
    plan = await create_scenario_plan("hurricane-francine-rain", now=NOW)

    payload = plan_payload(plan)
    assert payload.forecast_fetched_at is None
    assert payload.scenario is not None
    assert payload.scenario.forecast_date is not None


async def test_the_fetch_time_is_an_iso_utc_timestamp_in_the_payload() -> None:
    plan = await create_plan(
        LIVE_TRIP, PlanProviders(routes=FakeRoutes(), forecasts=_StampedForecasts()), now=NOW
    )

    assert json.loads(plan_json(plan))["forecast_fetched_at"] == "2026-12-21T11:10:00Z"


async def test_a_plan_saved_before_fetch_times_were_recorded_still_loads() -> None:
    plan = await create_plan(LIVE_TRIP, PlanProviders(FakeRoutes(), FakeForecasts()), now=NOW)
    legacy = json.loads(plan_json(plan))
    del legacy["forecast_fetched_at"]
    old = Plan(
        **{
            f.attname: getattr(plan, f.attname)
            for f in Plan._meta.concrete_fields
            if f.attname not in {"id", "snapshot_version", "plan_json"}
        },
        snapshot_version=1,
        plan_json=json.dumps(legacy),
    )
    await old.asave(force_insert=True)

    found = await find_plan(old.id)

    assert found is not None
    served = json.loads(plan_json(found))
    assert served["forecast_fetched_at"] is None
    assert {k: v for k, v in served.items() if k != "forecast_fetched_at"} == legacy
    assert plan_payload(found).created_at == NOW
