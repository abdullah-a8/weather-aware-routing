"""Plans: create one for a Trip, read it and its Corridor, re-run it with fresh forecasts."""

from functools import partial

from django.http import HttpRequest, HttpResponse
from ninja import Router

from plans.api.errors import ApiError, ErrorCode, ErrorOut
from plans.api.http import enforce, plan_limits, stored_json, utc_now
from plans.models import Plan
from plans.schemas.corridor import CorridorOut
from plans.schemas.plan import PlanOut
from plans.schemas.requests import PlanIn
from plans.services.building import create_plan
from plans.services.plans import corridor_json, find_plan, plan_json, rerun_plan
from plans.wiring import live_plan_providers

router = Router(tags=["plans"])

_CREATE_ERRORS = {400: ErrorOut, 422: ErrorOut, 429: ErrorOut, 503: ErrorOut}


async def _plan(plan_id: str) -> Plan:
    plan = await find_plan(plan_id)
    if plan is None:
        raise ApiError(404, ErrorCode.NOT_FOUND, f"There is no Plan '{plan_id}'.")
    return plan


@router.post("", response={201: PlanOut, **_CREATE_ERRORS})
async def create(request: HttpRequest, payload: PlanIn) -> HttpResponse:
    """Evaluate a Trip against live HERE routes and Open-Meteo forecasts and save the Plan.

    422 `validation_error` names the field to fix; 422 `no_route_found`; 429 `rate_limited`
    (by default 10 a minute, 100 a day per client); 503 `routing_unavailable` or `forecast_busy`. A
    forecast outage still answers 201, with Unknown Checkpoints and `forecast_status`.
    """
    await enforce(request, plan_limits())
    plan = await create_plan(payload.trip(), live_plan_providers(), now=utc_now())
    return stored_json(plan_json(plan), status=201)


@router.get("/{plan_id}", response={200: PlanOut, 404: ErrorOut})
async def get_plan(request: HttpRequest, plan_id: str) -> HttpResponse:
    """A saved Plan. Plans never change, so the response may be cached indefinitely."""
    return stored_json(plan_json(await _plan(plan_id)), immutable=True)


@router.get("/{plan_id}/corridor", response={200: CorridorOut, 404: ErrorOut})
async def get_corridor(request: HttpRequest, plan_id: str) -> HttpResponse:
    """Corridor weather and Risk Levels for Forecast Hours 0-48, one column per variable."""
    return stored_json(corridor_json(await _plan(plan_id)), immutable=True)


@router.post(
    "/{plan_id}/rerun", response={201: PlanOut, 404: ErrorOut, 409: ErrorOut, **_CREATE_ERRORS}
)
async def rerun(request: HttpRequest, plan_id: str) -> HttpResponse:
    """A new Plan for the same Trip with the latest forecasts, fetched anew (never from the
    forecast cache).

    409 `scenario_plan_rerun` for a Scenario Plan, whose forecast is a recording.
    """
    original = await _plan(plan_id)
    await enforce(request, plan_limits())
    plan = await rerun_plan(
        original, partial(live_plan_providers, refresh_forecasts=True), now=utc_now()
    )
    return stored_json(plan_json(plan), status=201)
