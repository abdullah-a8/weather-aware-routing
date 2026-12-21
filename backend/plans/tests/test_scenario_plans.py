"""Plans built from the recorded Scenarios, fully offline, give the headline results."""

import asyncio
import time
from collections.abc import Coroutine
from datetime import UTC, datetime
from typing import Any

import pytest

from domain.recommendation import Criterion
from plans.schemas.plan import ForecastStatus, RiskStatus
from plans.services.plans import corridor_payload, plan_payload
from plans.services.scenario_plans import create_scenario_plan
from providers.scenarios.registry import UnknownScenarioError

pytestmark = pytest.mark.django_db(transaction=True)

NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)


async def test_wyoming_wind_recommends_i70_over_the_faster_i80() -> None:
    plan = plan_payload(await create_scenario_plan("wyoming-high-wind", now=NOW))

    i80 = plan.routes[0]
    assert (i80.id, i80.label) == ("route-1", "via I-80 W")
    assert (i80.summary.no_travel_mi, i80.summary.severe_mi) == (75.0, 100.0)
    assert i80.distance_mi == 534.8  # HERE's road miles, not the polyline's 534.23
    recommendation = plan.recommendation
    assert recommendation.route_id == "route-2"
    assert recommendation.ranking == ["route-2", "route-3", "route-1"]
    assert recommendation.deciding_criterion is Criterion.AVERAGE_RISK
    versus_i80 = recommendation.comparisons[1]
    assert (versus_i80.route_id, versus_i80.criterion) == ("route-1", Criterion.NO_TRAVEL_MILES)
    assert (versus_i80.recommended_value, versus_i80.other_value) == (0.0, 75.0)
    assert not plan.no_safe_route


async def test_francine_rain_recommends_i10_on_no_travel_miles() -> None:
    plan = plan_payload(await create_scenario_plan("hurricane-francine-rain", now=NOW))

    assert plan.recommendation.route_id == "route-1"
    assert plan.recommendation.deciding_criterion is Criterion.NO_TRAVEL_MILES
    assert [r.label for r in plan.routes] == [
        "via I-10 E",
        "via US-90 E",
        "Detour via Lecompte, LA",
    ]
    assert [r.is_detour for r in plan.routes] == [False, False, True]


async def test_a_scenario_plan_is_labelled_and_echoes_the_recorded_trip() -> None:
    plan = plan_payload(await create_scenario_plan("wyoming-high-wind", now=NOW))

    assert plan.scenario is not None
    assert (plan.scenario.slug, plan.scenario.title) == (
        "wyoming-high-wind",
        "High wind on I-80 in southern Wyoming",
    )
    assert plan.scenario.forecast_date.isoformat() == "2026-03-12"
    trip = plan.trip
    assert (trip.origin.label, trip.destination.label) == ("Denver, CO", "Salt Lake City, UT")
    assert trip.departure_time == "2026-03-12T08:00"
    assert trip.departure_utc == datetime(2026, 3, 12, 14, 0, tzinfo=UTC)  # MDT
    assert trip.origin_time_zone == "America/Denver"
    assert (trip.load_weight_lb, trip.tare_weight_lb, trip.gross_weight_lb) == (
        45_000,
        35_000,
        80_000,
    )
    assert (trip.sampling_interval_mi, trip.hours_of_service) == (25, True)
    assert plan.created_at == NOW
    # One I-70 Checkpoint falls in a cell the recording lacks (see test_scenarios).
    assert plan.forecast_status is ForecastStatus.PARTIAL


async def test_a_fully_recorded_scenario_plan_has_complete_forecasts() -> None:
    plan = plan_payload(await create_scenario_plan("hurricane-francine-rain", now=NOW))

    assert plan.forecast_status is ForecastStatus.COMPLETE


async def test_the_sampling_interval_and_hours_of_service_can_be_chosen() -> None:
    plan = plan_payload(
        await create_scenario_plan(
            "wyoming-high-wind", sampling_interval_mi=50, hours_of_service=False, now=NOW
        )
    )

    assert (plan.trip.sampling_interval_mi, plan.trip.hours_of_service) == (50, False)
    i80 = plan.routes[0]
    assert [c.mile for c in i80.checkpoints[:3]] == [0.0, 50.0, 100.0]
    assert i80.rest_stops == []
    assert i80.trip_s == i80.drive_s


async def test_checkpoints_carry_weather_levels_and_local_zones() -> None:
    plan = plan_payload(await create_scenario_plan("wyoming-high-wind", now=NOW))

    checkpoints = [c for route in plan.routes for c in route.checkpoints]
    unknown = [
        (route.id, c.mile)
        for route in plan.routes
        for c in route.checkpoints
        if c.risk_level is RiskStatus.UNKNOWN
    ]
    assert unknown == [("route-2", 250.0)]  # the one unrecorded cell at 25 mi
    assert {c.time_zone for c in checkpoints} == {"America/Denver"}
    windiest = max(checkpoints, key=lambda c: c.wind_mph or 0.0)
    assert windiest.risk_level is RiskStatus.NO_TRAVEL
    assert windiest.governing_factor == "wind"
    assert windiest.levels is not None
    assert windiest.levels.wind == "no_travel"
    first = plan.routes[0].checkpoints[0]
    assert (first.index, first.mile, first.eta_utc) == (0, 0.0, plan.trip.departure_utc)


async def test_the_corridor_has_weather_for_every_point_and_forecast_hour() -> None:
    plan = await create_scenario_plan("wyoming-high-wind", now=NOW)

    corridor = corridor_payload(plan)

    assert corridor.plan_id == plan.id
    assert corridor.forecast_hours == list(range(49))
    assert corridor.step_deg == 0.5
    assert len(corridor.cells) > 50
    for cell in corridor.cells:
        assert len(cell.level) == len(cell.wind_mph) == len(cell.snow_in_per_h) == 49
        assert all(level is not None for level in cell.level)


async def _longest_stall_s(work: Coroutine[Any, Any, object]) -> float:
    """The longest the event loop went without running a 5 ms heartbeat during ``work``."""
    gaps: list[float] = []
    done = asyncio.Event()

    async def heartbeat() -> None:
        last = time.perf_counter()
        while not done.is_set():
            await asyncio.sleep(0.005)
            now = time.perf_counter()
            gaps.append(now - last)
            last = now

    beating = asyncio.create_task(heartbeat())
    await asyncio.sleep(0.02)  # let the heartbeat start before the work does
    await work
    done.set()
    await beating
    return max(gaps)


async def test_building_a_plan_leaves_the_event_loop_free_for_other_requests() -> None:
    await create_scenario_plan("wyoming-high-wind", now=NOW)  # load the recording first

    # The 10 mi Wyoming Plan takes ~200 ms of CPU; other requests must not wait that long.
    stall = await _longest_stall_s(
        create_scenario_plan("wyoming-high-wind", sampling_interval_mi=10, now=NOW)
    )

    assert stall < 0.1


async def test_an_unknown_scenario_is_an_error() -> None:
    with pytest.raises(UnknownScenarioError):
        await create_scenario_plan("sunny-day", now=NOW)
