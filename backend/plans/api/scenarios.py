"""Scenarios: recorded storms a Plan can be replayed against, fully offline."""

from django.http import HttpRequest, HttpResponse
from ninja import Router

from plans.api.errors import ErrorOut
from plans.api.http import enforce, plan_limits, stored_json, utc_now
from plans.schemas.plan import PlanOut
from plans.schemas.requests import ScenarioPlanIn
from plans.schemas.scenarios import ScenarioOut, scenario_out
from plans.services.plans import plan_json
from plans.services.scenario_plans import create_scenario_plan
from providers.scenarios.registry import list_scenarios

router = Router(tags=["scenarios"])


@router.get("", response=list[ScenarioOut])
async def scenarios(request: HttpRequest) -> list[ScenarioOut]:
    """Every Scenario with the Trip it replays."""
    return [scenario_out(info) for info in list_scenarios()]


@router.post(
    "/{slug}/plans",
    response={201: PlanOut, 404: ErrorOut, 422: ErrorOut, 429: ErrorOut},
)
async def create_from_scenario(
    request: HttpRequest, slug: str, payload: ScenarioPlanIn | None = None
) -> HttpResponse:
    """A Plan of the Scenario's own Trip, Routes and recorded forecasts, labelled as such."""
    await enforce(request, plan_limits())
    options = payload or ScenarioPlanIn()
    plan = await create_scenario_plan(
        slug,
        sampling_interval_mi=options.sampling_interval_mi,
        hours_of_service=options.hours_of_service,
        now=utc_now(),
    )
    return stored_json(plan_json(plan), status=201)
