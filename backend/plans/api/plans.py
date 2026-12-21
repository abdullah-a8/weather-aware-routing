"""Plans: create one for a Trip, read it and its Corridor, re-run it with fresh forecasts."""

from django.http import HttpRequest, HttpResponse
from ninja import Router

from plans.api.errors import ApiError, ErrorCode, ErrorOut
from plans.api.http import stored_json
from plans.models import Plan
from plans.schemas.corridor import CorridorOut
from plans.schemas.plan import PlanOut
from plans.services.plans import corridor_json, find_plan, plan_json

router = Router(tags=["plans"])


async def _plan(plan_id: str) -> Plan:
    plan = await find_plan(plan_id)
    if plan is None:
        raise ApiError(404, ErrorCode.NOT_FOUND, f"There is no Plan '{plan_id}'.")
    return plan


@router.get("/{plan_id}", response={200: PlanOut, 404: ErrorOut})
async def get_plan(request: HttpRequest, plan_id: str) -> HttpResponse:
    """A saved Plan. Plans never change, so the response may be cached indefinitely."""
    return stored_json(plan_json(await _plan(plan_id)), immutable=True)


@router.get("/{plan_id}/corridor", response={200: CorridorOut, 404: ErrorOut})
async def get_corridor(request: HttpRequest, plan_id: str) -> HttpResponse:
    """Corridor weather and Risk Levels for Forecast Hours 0-48, one column per variable."""
    return stored_json(corridor_json(await _plan(plan_id)), immutable=True)
