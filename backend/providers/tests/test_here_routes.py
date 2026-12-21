from datetime import UTC, datetime

import httpx
import pytest
import respx

from domain.geo import LatLng
from domain.route import ProfilePoint
from providers.errors import (
    ProviderAuthError,
    ProviderRateLimitedError,
    ProviderUnavailableError,
    RouteNotFoundError,
)
from providers.here.routing import HERE_ROUTES_URL, HereRouteProvider
from providers.tests.conftest import load_fixture

DENVER = LatLng(39.7392, -104.9903)
SALT_LAKE_CITY = LatLng(40.7608, -111.891)
DEPARTURE = datetime(2026, 12, 22, 15, 0, tzinfo=UTC)
M_PER_MI = 1609.344


def _provider(client: httpx.AsyncClient) -> HereRouteProvider:
    return HereRouteProvider(client, api_key="test-key", retry_backoff_s=0.0)


@respx.mock
async def test_three_here_routes_become_domain_routes_best_first(
    client: httpx.AsyncClient,
) -> None:
    respx.get(HERE_ROUTES_URL).respond(json=load_fixture("here_routes_denver_salt_lake_city.json"))

    routes = await _provider(client).routes(
        DENVER, SALT_LAKE_CITY, gross_weight_lb=80_000, departure_utc=DEPARTURE
    )

    assert [r.id for r in routes] == ["route-1", "route-2", "route-3"]
    assert [r.label for r in routes] == ["via I-80 W", "via I-70 W", "via US-40 W"]
    assert not any(r.is_detour for r in routes)
    first = routes[0]
    assert first.drive_profile[0] == ProfilePoint(0.0, 0.0)
    assert first.drive_profile[-1].distance_mi == pytest.approx(860_682 / M_PER_MI)
    assert first.drive_profile[-1].drive_s == 29_506
    assert len(first.drive_profile) == 52  # one point per span, plus the start
    start, end = first.polyline[0], first.polyline[-1]
    assert (start.lat, start.lng) == pytest.approx((39.73846, -104.99024), abs=1e-5)
    assert (end.lat, end.lng) == pytest.approx((40.76080, -111.89096), abs=1e-5)


@respx.mock
async def test_sends_a_truck_request_with_gross_weight_in_kg_and_the_departure_time(
    client: httpx.AsyncClient,
) -> None:
    route = respx.get(HERE_ROUTES_URL).respond(
        json=load_fixture("here_routes_denver_salt_lake_city.json")
    )

    await _provider(client).routes(
        DENVER, SALT_LAKE_CITY, gross_weight_lb=80_000, departure_utc=DEPARTURE
    )

    params = route.calls.last.request.url.params
    assert params["transportMode"] == "truck"
    assert params["origin"] == "39.7392,-104.9903"
    assert params["destination"] == "40.7608,-111.891"
    assert params["vehicle[grossWeight]"] == "36287"  # 80,000 lb
    assert params["departureTime"] == "2026-12-22T15:00:00Z"
    assert params["alternatives"] == "2"
    assert params["apiKey"] == "test-key"
    assert set(params["return"].split(",")) == {"polyline", "summary"}
    assert {"length", "duration", "routeNumbers"} <= set(params["spans"].split(","))


async def _routes(client: httpx.AsyncClient) -> object:
    return await _provider(client).routes(
        DENVER, SALT_LAKE_CITY, gross_weight_lb=80_000, departure_utc=DEPARTURE
    )


@respx.mock
async def test_no_route_found_is_a_route_not_found_error(client: httpx.AsyncClient) -> None:
    respx.get(HERE_ROUTES_URL).respond(json=load_fixture("here_routes_no_route_found.json"))

    with pytest.raises(RouteNotFoundError):
        await _routes(client)


@respx.mock
@pytest.mark.parametrize("status", [401, 403])
async def test_rejected_credentials_are_an_auth_error_that_never_shows_the_key(
    client: httpx.AsyncClient, status: int
) -> None:
    respx.get(HERE_ROUTES_URL).respond(status, json=load_fixture("here_unauthorized.json"))

    with pytest.raises(ProviderAuthError) as raised:
        await _routes(client)

    assert "test-key" not in str(raised.value)
    assert raised.value.__cause__ is None


@respx.mock
async def test_throttling_is_a_rate_limited_error_with_the_retry_delay(
    client: httpx.AsyncClient,
) -> None:
    respx.get(HERE_ROUTES_URL).respond(
        429, headers={"Retry-After": "30"}, json={"error": "Too Many Requests"}
    )

    with pytest.raises(ProviderRateLimitedError) as raised:
        await _routes(client)

    assert raised.value.retry_after_s == 30.0


@respx.mock
async def test_a_server_error_is_retried_once(client: httpx.AsyncClient) -> None:
    route = respx.get(HERE_ROUTES_URL).mock(
        side_effect=[
            httpx.Response(503),
            httpx.Response(200, json=load_fixture("here_routes_denver_salt_lake_city.json")),
        ]
    )

    routes = await _provider(client).routes(
        DENVER, SALT_LAKE_CITY, gross_weight_lb=80_000, departure_utc=DEPARTURE
    )

    assert len(routes) == 3
    assert route.call_count == 2


@respx.mock
async def test_repeated_timeouts_make_the_provider_unavailable(client: httpx.AsyncClient) -> None:
    route = respx.get(HERE_ROUTES_URL).mock(side_effect=httpx.ReadTimeout("slow"))

    with pytest.raises(ProviderUnavailableError):
        await _routes(client)

    assert route.call_count == 2


@respx.mock
@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(400, json={"title": "Malformed request"}),
        httpx.Response(200, text="<html>oops</html>"),
        httpx.Response(200, json={"routes": [{"sections": [{"polyline": 3}]}]}),
    ],
)
async def test_bad_or_unreadable_answers_make_the_provider_unavailable(
    client: httpx.AsyncClient, response: httpx.Response
) -> None:
    respx.get(HERE_ROUTES_URL).mock(return_value=response)

    with pytest.raises(ProviderUnavailableError):
        await _routes(client)
