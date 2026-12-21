"""GET /api/scenarios and POST /api/scenarios/{slug}/plans."""

import pytest
from django.test import AsyncClient

pytestmark = pytest.mark.django_db(transaction=True)


async def test_scenarios_are_listed_with_the_trips_they_replay(async_client: AsyncClient) -> None:
    response = await async_client.get("/api/scenarios")

    assert response.status_code == 200
    scenarios = response.json()
    assert [s["slug"] for s in scenarios] == ["wyoming-high-wind", "hurricane-francine-rain"]
    wyoming = scenarios[0]
    assert wyoming["title"] == "High wind on I-80 in southern Wyoming"
    assert wyoming["forecast_date"] == "2026-03-12"
    assert wyoming["forecast_source"].startswith("Open-Meteo Historical Forecast API")
    assert wyoming["description"].startswith("Denver to Salt Lake City")
    assert wyoming["trip"] == {
        "origin": {"label": "Denver, CO", "lat": 39.7392, "lng": -104.9903},
        "destination": {"label": "Salt Lake City, UT", "lat": 40.7608, "lng": -111.891},
        "departure_time": "2026-03-12T08:00",
        "origin_time_zone": "America/Denver",
        "load_weight_lb": 45000,
        "tare_weight_lb": 35000,
    }


async def test_a_scenario_plan_is_created_offline_and_labelled(async_client: AsyncClient) -> None:
    # No body at all: every option takes its default.
    response = await async_client.generic("POST", "/api/scenarios/wyoming-high-wind/plans")

    assert response.status_code == 201
    plan = response.json()
    assert plan["scenario"] == {
        "slug": "wyoming-high-wind",
        "title": "High wind on I-80 in southern Wyoming",
        "forecast_date": "2026-03-12",
    }
    assert plan["recommendation"]["route_id"] == "route-2"
    assert plan["trip"]["sampling_interval_mi"] == 25
    assert plan["trip"]["hours_of_service"] is True


async def test_a_scenario_plan_takes_the_sampling_interval_and_hours_of_service(
    async_client: AsyncClient,
) -> None:
    response = await async_client.post(
        "/api/scenarios/hurricane-francine-rain/plans",
        {"sampling_interval_mi": 10, "hours_of_service": False},
        content_type="application/json",
    )

    assert response.status_code == 201
    plan = response.json()
    assert (plan["trip"]["sampling_interval_mi"], plan["trip"]["hours_of_service"]) == (10, False)
    assert plan["recommendation"]["route_id"] == "route-1"


async def test_an_unsupported_sampling_interval_is_a_validation_error(
    async_client: AsyncClient,
) -> None:
    response = await async_client.post(
        "/api/scenarios/wyoming-high-wind/plans",
        {"sampling_interval_mi": 20},
        content_type="application/json",
    )

    assert response.status_code == 422
    body = response.json()
    assert (body["code"], body["field"]) == ("validation_error", "sampling_interval_mi")
    assert body["message"]


async def test_an_unknown_option_is_a_validation_error_naming_it(
    async_client: AsyncClient,
) -> None:
    response = await async_client.post(
        "/api/scenarios/wyoming-high-wind/plans",
        {"load_weight_lb": 10_000},
        content_type="application/json",
    )

    assert response.status_code == 422
    assert response.json() == {
        "code": "validation_error",
        "message": "Unknown field 'load_weight_lb'.",
        "field": "load_weight_lb",
    }


async def test_an_unknown_scenario_is_not_found(async_client: AsyncClient) -> None:
    response = await async_client.post(
        "/api/scenarios/sunny-day/plans", {}, content_type="application/json"
    )

    assert response.status_code == 404
    assert response.json() == {
        "code": "not_found",
        "message": "There is no Scenario 'sunny-day'.",
        "field": None,
    }
