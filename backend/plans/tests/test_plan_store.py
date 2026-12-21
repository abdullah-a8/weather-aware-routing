"""Saved Plans: permanent ids, immutable snapshots, versioning and re-running."""

import json
import re
from datetime import timedelta

import pytest

from plans.models import ImmutablePlanError, Plan
from plans.services.building import PlanProviders, create_plan
from plans.services.plans import (
    ScenarioRerunError,
    UnsupportedSnapshotError,
    find_plan,
    plan_json,
    plan_payload,
    rerun_plan,
)
from plans.services.scenario_plans import create_scenario_plan
from plans.tests.fakes import DEPARTURE_UTC, LIVE_TRIP, NOW, FakeForecasts, FakeRoutes

pytestmark = pytest.mark.django_db(transaction=True)


def _providers() -> PlanProviders:
    return PlanProviders(routes=FakeRoutes(), forecasts=FakeForecasts())


async def test_a_plan_gets_a_url_safe_unguessable_id_and_can_be_found_by_it() -> None:
    first = await create_plan(LIVE_TRIP, _providers(), now=NOW)
    second = await create_plan(LIVE_TRIP, _providers(), now=NOW)

    assert re.fullmatch(r"[A-Za-z0-9_-]{16}", first.id)
    assert first.id != second.id
    found = await find_plan(first.id)
    assert found is not None
    assert plan_json(found) == plan_json(first)
    assert plan_payload(found).id == first.id


async def test_an_unknown_id_finds_nothing() -> None:
    assert await find_plan("no-such-plan-id0") is None


async def test_the_snapshot_records_its_format_version() -> None:
    plan = await create_plan(LIVE_TRIP, _providers(), now=NOW)

    assert plan.snapshot_version == 1


async def test_a_saved_plan_cannot_be_changed() -> None:
    plan = await create_plan(LIVE_TRIP, _providers(), now=NOW)
    plan.origin_label = "Boulder, CO"

    with pytest.raises(ImmutablePlanError):
        await plan.asave()
    with pytest.raises(ImmutablePlanError):
        await Plan.objects.filter(pk=plan.id).aupdate(origin_label="Boulder, CO")
    with pytest.raises(ImmutablePlanError):
        Plan.objects.filter(pk=plan.id).update(origin_label="Boulder, CO")
    reloaded = await find_plan(plan.id)
    assert reloaded is not None
    assert reloaded.origin_label == "Denver, CO"


async def test_a_snapshot_in_an_unknown_format_is_refused() -> None:
    plan = await create_plan(LIVE_TRIP, _providers(), now=NOW)
    plan.snapshot_version = 2

    with pytest.raises(UnsupportedSnapshotError):
        plan_json(plan)


async def test_rerunning_makes_a_new_plan_for_the_same_trip() -> None:
    original = await create_plan(LIVE_TRIP, _providers(), now=NOW)

    rerun = await rerun_plan(original, _providers, now=NOW)

    assert rerun.id != original.id
    before, after = json.loads(plan_json(original)), json.loads(plan_json(rerun))
    assert after["trip"] == before["trip"]
    assert after["routes"] == before["routes"]


async def test_a_trip_whose_departure_is_long_past_can_still_be_rerun() -> None:
    original = await create_plan(LIVE_TRIP, _providers(), now=NOW)
    days_after_departure = DEPARTURE_UTC + timedelta(days=5)

    rerun = await rerun_plan(original, _providers, now=days_after_departure)

    payload = plan_payload(rerun)
    assert payload.created_at == days_after_departure
    assert payload.trip == plan_payload(original).trip  # the stored Trip, unchanged


async def test_a_scenario_plan_cannot_be_rerun() -> None:
    scenario_plan = await create_scenario_plan("hurricane-francine-rain", now=NOW)

    with pytest.raises(ScenarioRerunError):
        await rerun_plan(scenario_plan, _providers, now=NOW)
