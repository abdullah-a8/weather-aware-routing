"""Reading saved Plans, and re-running a Plan's Trip with fresh forecasts."""

import json
from collections.abc import Callable
from datetime import datetime

from domain.geo import LatLng
from plans.models import Plan
from plans.schemas.corridor import CorridorOut
from plans.schemas.plan import SNAPSHOT_VERSION, PlanOut
from plans.services.building import PlanProviders, create_plan
from plans.services.trip import NamedPlace, SamplingIntervalMi, Trip

_INTERVALS: dict[int, SamplingIntervalMi] = {10: 10, 25: 25, 50: 50}


class UnsupportedSnapshotError(RuntimeError):
    """The Plan was saved in a snapshot format this code cannot serve."""


class ScenarioRerunError(Exception):
    """A Scenario Plan's forecast is a recording: re-running it would not be fresher."""


async def find_plan(plan_id: str) -> Plan | None:
    return await Plan.objects.filter(pk=plan_id).afirst()


_FETCH_TIMES_VERSION = 2  # the first snapshot version recording forecast_fetched_at
_LINE_INDEX_VERSION = 3  # the first recording line_index on Checkpoints and Rest Stops


def _checked(plan: Plan) -> Plan:
    if not 1 <= plan.snapshot_version <= SNAPSHOT_VERSION:
        raise UnsupportedSnapshotError(
            f"Plan {plan.id} has snapshot version {plan.snapshot_version}, "
            f"this code serves 1 to {SNAPSHOT_VERSION}"
        )
    return plan


def plan_json(plan: Plan) -> str:
    """The Plan payload as saved; an older snapshot gains the fields added since, as null."""
    stored = _checked(plan).plan_json
    version = plan.snapshot_version
    if version >= SNAPSHOT_VERSION:
        return stored
    payload = json.loads(stored)
    if version < _FETCH_TIMES_VERSION:
        payload.setdefault("forecast_fetched_at", None)
    if version < _LINE_INDEX_VERSION:
        for route in payload["routes"]:
            for item in (*route["checkpoints"], *route["rest_stops"]):
                item.setdefault("line_index", None)
    return PlanOut.model_validate(payload).model_dump_json()


def corridor_json(plan: Plan) -> str:
    """The Corridor payload exactly as saved."""
    return _checked(plan).corridor_json


def plan_payload(plan: Plan) -> PlanOut:
    return PlanOut.model_validate_json(plan_json(plan))


def corridor_payload(plan: Plan) -> CorridorOut:
    return CorridorOut.model_validate_json(corridor_json(plan))


def trip_of(plan: Plan) -> Trip:
    return Trip(
        origin=NamedPlace(plan.origin_label, LatLng(plan.origin_lat, plan.origin_lng)),
        destination=NamedPlace(
            plan.destination_label, LatLng(plan.destination_lat, plan.destination_lng)
        ),
        departure_time=datetime.fromisoformat(plan.departure_time),
        load_weight_lb=plan.load_weight_lb,
        tare_weight_lb=plan.tare_weight_lb,
        sampling_interval_mi=_INTERVALS[plan.sampling_interval_mi],
        hours_of_service=plan.hours_of_service,
    )


async def rerun_plan(plan: Plan, providers: Callable[[], PlanProviders], *, now: datetime) -> Plan:
    """A new Plan for the same Trip with current forecasts from ``providers()`` (only made
    once the Plan is known to be re-runnable; they should fetch forecasts anew, so a re-run
    never relabels cached weather as newer).

    The Trip is reused unchanged, even once its Departure Time has passed: forecasts that no
    longer reach a Checkpoint's ETA make it Unknown.
    """
    if plan.scenario_slug:
        raise ScenarioRerunError(plan.scenario_slug)
    return await create_plan(trip_of(plan), providers(), now=now, rerun=True)
