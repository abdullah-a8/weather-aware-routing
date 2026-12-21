"""Plans built from a Scenario: its recorded Trip, Routes and forecasts, fully offline."""

import asyncio
from datetime import datetime

from plans.models import Plan
from plans.schemas.plan import ScenarioLabel
from plans.services.building import PlanProviders, create_plan
from plans.services.trip import NamedPlace, SamplingIntervalMi, Trip
from providers.scenarios.model import ScenarioInfo, ScenarioPlace
from providers.scenarios.registry import get_scenario


def _place(place: ScenarioPlace) -> NamedPlace:
    return NamedPlace(place.label, place.location)


def scenario_trip(
    info: ScenarioInfo, *, sampling_interval_mi: SamplingIntervalMi, hours_of_service: bool
) -> Trip:
    trip = info.trip
    return Trip(
        origin=_place(trip.origin),
        destination=_place(trip.destination),
        departure_time=trip.departure_time,
        load_weight_lb=trip.load_weight_lb,
        tare_weight_lb=trip.tare_weight_lb,
        sampling_interval_mi=sampling_interval_mi,
        hours_of_service=hours_of_service,
    )


async def create_scenario_plan(
    slug: str,
    *,
    sampling_interval_mi: SamplingIntervalMi = 25,
    hours_of_service: bool = True,
    now: datetime,
) -> Plan:
    """A labelled Plan replaying Scenario ``slug``; raises ``UnknownScenarioError``.

    The recorded forecasts never go through the live forecast cache: they share its cell ids
    but are not current weather.
    """
    scenario = await asyncio.to_thread(get_scenario, slug)  # parses the file on first use
    info = scenario.info
    return await create_plan(
        scenario_trip(
            info, sampling_interval_mi=sampling_interval_mi, hours_of_service=hours_of_service
        ),
        PlanProviders(routes=scenario.route_provider(), forecasts=scenario.forecast_provider()),
        now=now,
        scenario=ScenarioLabel(slug=info.slug, title=info.title, forecast_date=info.forecast_date),
    )
