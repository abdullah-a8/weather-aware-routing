"""POST /api/plans: a live Plan through (mocked) HERE and Open-Meteo, and every way it fails."""

import logging
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx
import pytest
import respx
from django.test import AsyncClient, override_settings

from plans.tests.conftest import TEST_HERE_KEY
from plans.tests.upstream import (
    fixture,
    mock_here_routes,
    mock_open_meteo,
    requested_locations,
)
from providers.here.routing import HERE_ROUTES_URL
from providers.open_meteo import FORECAST_API

pytestmark = pytest.mark.django_db(transaction=True)


def _tomorrow_8am_in_denver() -> str:
    tomorrow = datetime.now(ZoneInfo("America/Denver")) + timedelta(days=1)
    return tomorrow.strftime("%Y-%m-%dT08:00")


def _body(**changes: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "origin": {"label": "Denver, CO", "lat": 39.7392, "lng": -104.9903},
        "destination": {"label": "Salt Lake City, UT", "lat": 40.7608, "lng": -111.891},
        "departure_time": _tomorrow_8am_in_denver(),
        "load_weight_lb": 42_000,
    }
    return body | changes


async def _post(client: AsyncClient, body: dict[str, Any]) -> Any:
    return await client.post("/api/plans", body, content_type="application/json")


async def test_a_live_plan_is_built_from_here_routes_and_open_meteo_forecasts(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    here = mock_here_routes(offline)
    forecasts = mock_open_meteo(offline)

    response = await _post(async_client, _body())

    assert response.status_code == 201
    plan = response.json()
    assert [r["label"] for r in plan["routes"]] == ["via I-80 W", "via I-70 W", "via US-40 W"]
    assert plan["scenario"] is None
    assert plan["forecast_status"] == "complete"
    assert plan["trip"]["origin_time_zone"] == "America/Denver"
    assert plan["trip"]["tare_weight_lb"] == 35_000  # the default
    assert plan["trip"]["sampling_interval_mi"] == 25
    assert plan["trip"]["hours_of_service"] is True
    assert {c["risk_level"] for r in plan["routes"] for c in r["checkpoints"]} == {"low"}
    here_params = here.calls.last.request.url.params
    assert here_params["vehicle[grossWeight]"] == str(round(77_000 * 0.45359237))
    assert here_params["apiKey"] == TEST_HERE_KEY
    # One batched request per 100 locations; every distinct cell asked for once.
    assert requested_locations(forecasts) <= 100 * forecasts.call_count
    assert 100 < requested_locations(forecasts) < 600


async def test_a_second_identical_plan_reuses_the_cached_forecasts(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    mock_here_routes(offline)
    forecasts = mock_open_meteo(offline)
    first = await _post(async_client, _body())
    calls_after_first = forecasts.call_count

    second = await _post(async_client, _body())

    assert (first.status_code, second.status_code) == (201, 201)
    assert forecasts.call_count == calls_after_first
    assert second.json()["id"] != first.json()["id"]


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"load_weight_lb": None}, "load_weight_lb"),
        ({"load_weight_lb": 0}, "load_weight_lb"),
        ({"load_weight_lb": 45_001, "tare_weight_lb": 35_000}, "load_weight_lb"),
        ({"origin": {"label": "Panama City", "lat": 8.98, "lng": -79.52}}, "origin.lat"),
        ({"origin": {"label": "Paris", "lat": 48.85, "lng": 2.35}}, "origin.lng"),
        ({"origin": {"label": " ", "lat": 39.74, "lng": -104.99}}, "origin.label"),
        ({"destination": {"label": "Nowhere", "lat": 40.0}}, "destination.lng"),
        ({"departure_time": "2026-12-22 08:00"}, "departure_time"),
        ({"departure_time": "2026-12-22T08:00:00Z"}, "departure_time"),
        ({"departure_time": "2026-02-30T08:00"}, "departure_time"),
        ({"departure_time": "2020-01-01T08:00"}, "departure_time"),
        ({"sampling_interval_mi": 20}, "sampling_interval_mi"),
        (
            {"destination": {"label": "Denver again", "lat": 39.74, "lng": -104.99}},
            "destination",
        ),
    ],
)
async def test_an_invalid_trip_names_the_field_to_fix(
    async_client: AsyncClient, changes: dict[str, Any], field: str
) -> None:
    body = {k: v for k, v in _body(**changes).items() if v is not None}

    response = await _post(async_client, body)

    assert response.status_code == 422
    error = response.json()
    assert set(error) == {"code", "message", "field"}
    assert (error["code"], error["field"]) == ("validation_error", field)
    assert error["message"]


async def test_the_departure_format_error_says_what_to_send(async_client: AsyncClient) -> None:
    response = await _post(async_client, _body(departure_time="tomorrow"))

    assert response.json()["message"] == (
        "Use the Origin's local time as YYYY-MM-DDTHH:MM, e.g. 2026-12-22T08:00."
    )


async def test_a_departure_time_the_clocks_skip_is_rejected(async_client: AsyncClient) -> None:
    # 02:30 on 14 March 2027 never happens in Denver (clocks jump from 02:00 to 03:00).
    response = await _post(async_client, _body(departure_time="2027-03-14T02:30"))

    assert response.status_code == 422
    error = response.json()
    assert (error["code"], error["field"]) == ("validation_error", "departure_time")
    assert "does not exist" in error["message"]


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"scenario": "wyoming-high-wind"}, "scenario"),
        ({"scenario": None}, "scenario"),
        (
            {"origin": {"label": "Denver, CO", "lat": 39.74, "lng": -104.99, "zip": "80202"}},
            "origin.zip",
        ),
    ],
)
async def test_an_unknown_field_is_rejected_by_name(
    async_client: AsyncClient, offline: respx.MockRouter, changes: dict[str, Any], field: str
) -> None:
    here = mock_here_routes(offline)

    response = await _post(async_client, _body(**changes))

    assert response.status_code == 422
    error = response.json()
    assert (error["code"], error["field"]) == ("validation_error", field)
    assert error["message"] == f"Unknown field '{field.rsplit('.', 1)[-1]}'."
    assert not here.called


async def test_a_body_that_is_not_json_is_a_bad_request(async_client: AsyncClient) -> None:
    response = await async_client.post("/api/plans", "{not json", content_type="application/json")

    assert response.status_code == 400
    assert response.json()["code"] == "bad_request"


async def test_no_route_between_the_places_is_unprocessable(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    mock_here_routes(offline, "here_routes_no_route_found.json")

    response = await _post(async_client, _body())

    assert response.status_code == 422
    assert response.json() == {
        "code": "no_route_found",
        "message": "No truck route was found between these places.",
        "field": None,
    }


@pytest.mark.parametrize("status", [401, 403, 429])
async def test_here_refusing_us_is_routing_unavailable_without_details(
    async_client: AsyncClient, offline: respx.MockRouter, status: int
) -> None:
    offline.get(HERE_ROUTES_URL).respond(status, json=fixture("here_unauthorized.json"))

    response = await _post(async_client, _body())

    assert response.status_code == 503
    assert response.json() == {
        "code": "routing_unavailable",
        "message": "The truck routing service is unavailable right now. Please try again shortly.",
        "field": None,
    }


async def test_here_timing_out_is_routing_unavailable(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    offline.get(HERE_ROUTES_URL).mock(side_effect=httpx.ConnectTimeout("slow"))

    response = await _post(async_client, _body())

    assert response.status_code == 503
    assert response.json()["code"] == "routing_unavailable"


async def test_a_missing_here_key_is_routing_unavailable_and_logged(
    async_client: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    with override_settings(HERE_API_KEY=""), caplog.at_level(logging.ERROR):
        response = await _post(async_client, _body())

    assert response.status_code == 503
    assert response.json()["code"] == "routing_unavailable"
    assert "HERE_API_KEY is not set" in caplog.text


async def test_open_meteo_throttling_is_forecast_busy(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    mock_here_routes(offline)
    offline.get(FORECAST_API.url).respond(429, json={"error": True, "reason": "Too many"})

    response = await _post(async_client, _body())

    assert response.status_code == 503
    assert response.json() == {
        "code": "forecast_busy",
        "message": "The weather service is busy. Please try again in a minute.",
        "field": None,
    }


async def test_an_open_meteo_outage_still_answers_with_an_unknown_plan(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    mock_here_routes(offline)
    offline.get(FORECAST_API.url).respond(502)

    response = await _post(async_client, _body())

    assert response.status_code == 201
    plan = response.json()
    assert plan["forecast_status"] == "unavailable"
    assert {c["risk_level"] for r in plan["routes"] for c in r["checkpoints"]} == {"unknown"}
