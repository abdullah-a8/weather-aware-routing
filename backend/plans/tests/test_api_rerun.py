"""POST /api/plans/{id}/rerun: a new Plan from the same Trip with fresh forecasts."""

from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
import respx
from django.test import AsyncClient, override_settings

from plans.tests.upstream import mock_here_routes, mock_open_meteo

pytestmark = pytest.mark.django_db(transaction=True)


def _trip() -> dict[str, Any]:
    tomorrow = datetime.now(ZoneInfo("America/Denver")) + timedelta(days=1)
    return {
        "origin": {"label": "Denver, CO", "lat": 39.7392, "lng": -104.9903},
        "destination": {"label": "Salt Lake City, UT", "lat": 40.7608, "lng": -111.891},
        "departure_time": tomorrow.strftime("%Y-%m-%dT08:00"),
        "load_weight_lb": 42_000,
        "tare_weight_lb": 30_000,
        "sampling_interval_mi": 50,
        "hours_of_service": False,
    }


async def _post(client: AsyncClient, path: str, body: object = None) -> Any:
    return await client.post(path, body or {}, content_type="application/json")


async def test_a_rerun_is_a_new_plan_of_the_same_trip(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    mock_here_routes(offline)
    mock_open_meteo(offline)
    original = (await _post(async_client, "/api/plans", _trip())).json()

    response = await _post(async_client, f"/api/plans/{original['id']}/rerun")

    assert response.status_code == 201
    rerun = response.json()
    assert rerun["id"] != original["id"]
    assert rerun["trip"] == original["trip"]
    assert rerun["scenario"] is None


async def test_a_scenario_plan_cannot_be_rerun(async_client: AsyncClient) -> None:
    scenario_plan = (await _post(async_client, "/api/scenarios/wyoming-high-wind/plans")).json()

    with override_settings(HERE_API_KEY=""):  # refused before any provider is needed
        response = await _post(async_client, f"/api/plans/{scenario_plan['id']}/rerun")

    assert response.status_code == 409
    error = response.json()
    assert (error["code"], error["field"]) == ("scenario_plan_rerun", None)
    assert "recorded Scenario forecast" in error["message"]


async def test_rerunning_an_unknown_plan_is_not_found(async_client: AsyncClient) -> None:
    response = await _post(async_client, "/api/plans/does-not-exist00/rerun")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"
