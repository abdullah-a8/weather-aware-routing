import copy
import itertools
import json
import logging
import threading
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from typing import Any, cast

import httpx
import pytest
import respx

from domain.evaluation import TripParameters, schedule_route
from domain.geo import LatLng, haversine_mi
from domain.route import ProfilePoint, Route
from providers.errors import (
    ProviderAuthError,
    ProviderRateLimitedError,
    ProviderUnavailableError,
    RouteNotFoundError,
)
from providers.here import routing
from providers.here.detours import farthest_point
from providers.here.polyline import decode_polyline
from providers.here.routing import HERE_ROUTES_URL, HereRouteProvider
from providers.http import RequestPolicy
from providers.tests.conftest import load_fixture

DENVER = LatLng(39.7392, -104.9903)
SALT_LAKE_CITY = LatLng(40.7608, -111.891)
DEPARTURE = datetime(2026, 12, 22, 15, 0, tzinfo=UTC)
M_PER_MI = 1609.344


def _json(body: object) -> httpx.Response:
    """A JSON answer that may carry the non-finite numbers Python's JSON reader accepts."""
    return httpx.Response(
        200, content=json.dumps(body), headers={"content-type": "application/json"}
    )


def _provider(client: httpx.AsyncClient) -> HereRouteProvider:
    return HereRouteProvider(client, api_key="test-key", policy=RequestPolicy(retry_backoff_s=0.0))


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
    assert first.drive_profile[0] == ProfilePoint(0.0, 0.0, vertex=0)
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


LARAMIE = LatLng(41.3114, -105.5911)
RAWLINS = LatLng(41.7911, -107.2387)
# Recorded detour responses, keyed by the via waypoint the provider aims for (2 d.p.).
VIA_FIXTURES = {
    "41.48,-106.45": "here_routes_laramie_rawlins_via_1.json",  # WY-130, too slow
    "41.85,-106.26": "here_routes_laramie_rawlins_via_2.json",  # US-30 via Medicine Bow
    "41.29,-106.54": "here_routes_laramie_rawlins_via_3.json",  # WY-130, too slow
    "42.03,-106.16": "here_routes_laramie_rawlins_via_4.json",  # mostly the same as via_2
}


class _Towns:
    def __init__(self, town: str | None) -> None:
        self.town = town
        self.asked: list[LatLng] = []

    async def town_near(self, point: LatLng) -> str | None:
        self.asked.append(point)
        return self.town


def _here_with_detours(main_fixture: str, seen: list[httpx.Request] | None = None) -> respx.Route:
    def answer(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        via = request.url.params.get("via")
        if via is None:
            return httpx.Response(200, json=load_fixture(main_fixture))
        lat, lng = (float(v) for v in via.split(","))
        return httpx.Response(200, json=load_fixture(VIA_FIXTURES[f"{lat:.2f},{lng:.2f}"]))

    return respx.get(HERE_ROUTES_URL).mock(side_effect=answer)


async def _laramie_to_rawlins(client: httpx.AsyncClient, towns: _Towns) -> list[Route]:
    provider = HereRouteProvider(
        client, api_key="test-key", towns=towns, policy=RequestPolicy(retry_backoff_s=0.0)
    )
    return list(
        await provider.routes(LARAMIE, RAWLINS, gross_weight_lb=80_000, departure_utc=DEPARTURE)
    )


@respx.mock
async def test_fewer_than_three_routes_are_topped_up_with_a_labelled_detour(
    client: httpx.AsyncClient,
) -> None:
    requests: list[httpx.Request] = []
    _here_with_detours("here_routes_laramie_rawlins_first_only.json", requests)
    towns = _Towns("Medicine Bow, WY")

    routes = await _laramie_to_rawlins(client, towns)

    assert [(r.id, r.label, r.is_detour) for r in routes] == [
        ("route-1", "via I-80 W", False),
        ("route-2", "Detour via Medicine Bow, WY", True),
    ]
    assert routes[1].drive_profile[-1].drive_s == 8_115  # both sections, stitched
    assert len(requests) == 5  # the main request and one per via waypoint
    via_params = [r.url.params for r in requests if "via" in r.url.params]
    assert all(p["alternatives"] == "0" for p in via_params)
    # Labelled by where the detour strays farthest from the main route, near Medicine Bow.
    assert len(towns.asked) == 1
    assert haversine_mi(towns.asked[0], LatLng(41.86, -106.06)) < 3


@respx.mock
async def test_finding_where_a_detour_strays_runs_off_the_event_loop(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Comparing every sample of two long polylines takes a while: it must not stall the loop.
    threads: list[int] = []

    def recorded(route: Sequence[LatLng], main: Sequence[LatLng]) -> LatLng:
        threads.append(threading.get_ident())
        return farthest_point(route, main)

    monkeypatch.setattr(routing, "farthest_point", recorded)
    _here_with_detours("here_routes_laramie_rawlins_first_only.json")

    routes = await _laramie_to_rawlins(client, _Towns("Medicine Bow, WY"))

    assert routes[1].label == "Detour via Medicine Bow, WY"
    assert len(threads) == 1
    assert threads[0] != threading.get_ident()


@respx.mock
async def test_detours_overlapping_an_existing_route_are_dropped(
    client: httpx.AsyncClient,
) -> None:
    _here_with_detours("here_routes_laramie_rawlins.json")

    routes = await _laramie_to_rawlins(client, _Towns("Medicine Bow, WY"))

    # HERE's own second route already takes US-30 via Medicine Bow; every detour either
    # repeats it or is far too slow, so the Trip keeps two Routes rather than a near-copy.
    assert [(r.label, r.is_detour) for r in routes] == [
        ("via I-80 W", False),
        ("via US-287 N", False),
    ]


@respx.mock
async def test_stitched_sections_join_without_repeating_the_waypoint(
    client: httpx.AsyncClient,
) -> None:
    _here_with_detours("here_routes_laramie_rawlins_first_only.json")

    detour = (await _laramie_to_rawlins(client, _Towns(None)))[1]

    assert all(a != b for a, b in itertools.pairwise(detour.polyline))
    assert detour.drive_profile[-1].distance_mi == pytest.approx(203_669 / M_PER_MI)


@respx.mock
async def test_a_detour_without_a_nearby_town_is_named_by_its_road(
    client: httpx.AsyncClient,
) -> None:
    _here_with_detours("here_routes_laramie_rawlins_first_only.json")

    routes = await _laramie_to_rawlins(client, _Towns(None))

    assert routes[1].label == "Detour via US-287 N"


@respx.mock
async def test_a_failed_detour_request_does_not_fail_the_trip(client: httpx.AsyncClient) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        if "via" in request.url.params:
            return httpx.Response(200, json=load_fixture("here_routes_no_route_found.json"))
        return httpx.Response(200, json=load_fixture("here_routes_laramie_rawlins_first_only.json"))

    respx.get(HERE_ROUTES_URL).mock(side_effect=answer)

    routes = await _laramie_to_rawlins(client, _Towns(None))

    assert [r.label for r in routes] == ["via I-80 W"]


class _BrokenTowns:
    async def town_near(self, point: LatLng) -> str | None:
        raise ProviderUnavailableError("HERE search", "down")


@respx.mock
async def test_a_failed_town_lookup_falls_back_to_the_road_name(
    client: httpx.AsyncClient,
) -> None:
    _here_with_detours("here_routes_laramie_rawlins_first_only.json")
    provider = HereRouteProvider(
        client, api_key="test-key", towns=_BrokenTowns(), policy=RequestPolicy(retry_backoff_s=0.0)
    )

    routes = await provider.routes(
        LARAMIE, RAWLINS, gross_weight_lb=80_000, departure_utc=DEPARTURE
    )

    assert routes[1].label == "Detour via US-287 N"


_WEIGHT_VIOLATION = {
    "title": "Violated vehicle restriction.",
    "code": "violatedVehicleRestriction",
    "severity": "critical",
    "details": [
        {
            "type": "restriction",
            "cause": "Route violates vehicle restriction",
            "maxGrossWeight": 36_000,
        }
    ],
}


def _with_critical_notice(body: object, route_index: int = 0) -> dict[str, object]:
    """``body`` with a gross-weight violation on the first section of one route."""
    document = copy.deepcopy(cast(dict[str, Any], body))
    document["routes"][route_index]["sections"][0]["notices"] = [_WEIGHT_VIOLATION]
    return document


@respx.mock
async def test_a_route_breaking_a_truck_restriction_is_never_offered(
    client: httpx.AsyncClient,
) -> None:
    clean = load_fixture("here_routes_denver_salt_lake_city.json")
    flagged = _with_critical_notice(clean)
    respx.get(HERE_ROUTES_URL).respond(json=flagged)

    routes = await _provider(client).routes(
        DENVER, SALT_LAKE_CITY, gross_weight_lb=80_000, departure_utc=DEPARTURE
    )

    assert "via I-80 W" not in [r.label for r in routes]
    assert [r.label for r in routes][:2] == ["via I-70 W", "via US-40 W"]


@respx.mock
async def test_only_restricted_routes_mean_no_route_found(client: httpx.AsyncClient) -> None:
    body = load_fixture("here_routes_denver_salt_lake_city.json")
    for index in range(3):
        body = _with_critical_notice(body, index)
    respx.get(HERE_ROUTES_URL).respond(json=body)

    with pytest.raises(RouteNotFoundError):
        await _routes(client)


@respx.mock
async def test_a_detour_breaking_a_truck_restriction_is_dropped(
    client: httpx.AsyncClient,
) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        via = request.url.params.get("via")
        if via is None:
            return httpx.Response(
                200, json=load_fixture("here_routes_laramie_rawlins_first_only.json")
            )
        lat, lng = (float(v) for v in via.split(","))
        detour = load_fixture(VIA_FIXTURES[f"{lat:.2f},{lng:.2f}"])
        return httpx.Response(200, json=_with_critical_notice(detour))

    respx.get(HERE_ROUTES_URL).mock(side_effect=answer)

    routes = await _laramie_to_rawlins(client, _Towns("Medicine Bow, WY"))

    assert [(r.label, r.is_detour) for r in routes] == [("via I-80 W", False)]


@respx.mock
async def test_an_informational_notice_keeps_the_route(client: httpx.AsyncClient) -> None:
    # via_1 is a real answer whose WY-130 section carries an "info" seasonal-closure notice.
    body = load_fixture("here_routes_laramie_rawlins_via_1.json")
    respx.get(HERE_ROUTES_URL).respond(json=body)

    routes = await _provider(client).routes(
        LARAMIE, RAWLINS, gross_weight_lb=80_000, departure_utc=DEPARTURE
    )

    assert len(routes) >= 1


@respx.mock
@pytest.mark.parametrize(
    "breakage",
    [
        {"polyline": 3},  # not a string
        {"polyline": "not-a-flexible-polyline!"},  # undecodable
        {"spans": None},  # missing spans
    ],
)
async def test_one_malformed_alternative_is_skipped_and_the_others_kept(
    client: httpx.AsyncClient, caplog: pytest.LogCaptureFixture, breakage: dict[str, object]
) -> None:
    body = copy.deepcopy(
        cast(dict[str, Any], load_fixture("here_routes_denver_salt_lake_city.json"))
    )
    body["routes"][1]["sections"][0].update(breakage)
    respx.get(HERE_ROUTES_URL).respond(json=body)

    with caplog.at_level(logging.INFO):
        routes = await _routes(client)

    assert [r.label for r in cast(list[Route], routes)][:2] == ["via I-80 W", "via US-40 W"]
    assert "skipped" in caplog.text
    assert "BG4lu5rC" not in caplog.text  # no response content in the log


def _no_sections(route: dict[str, Any]) -> None:
    route["sections"] = []


def _span_past_the_polyline(route: dict[str, Any]) -> None:
    route["sections"][0]["spans"][-1]["offset"] = 1_000_000


def _no_road_length(route: dict[str, Any]) -> None:
    for section in route["sections"]:
        for span in section["spans"]:
            span["length"] = 0


def _set_last_span(field: str, value: float) -> Callable[[dict[str, Any]], None]:
    def breakage(route: dict[str, Any]) -> None:
        route["sections"][0]["spans"][-1][field] = value

    breakage.__name__ = f"_span_{field}_{value}"
    return breakage


_NON_FINITE_SPANS = [
    _set_last_span("duration", float("inf")),
    _set_last_span("duration", float("nan")),
    _set_last_span("length", float("inf")),
    _set_last_span("length", float("nan")),
    _set_last_span("duration", -60.0),
    _set_last_span("length", -100.0),
]

_UNROUTABLE = [_no_sections, _span_past_the_polyline, _no_road_length, *_NON_FINITE_SPANS]


@respx.mock
@pytest.mark.parametrize("breakage", _UNROUTABLE)
async def test_an_alternative_that_is_no_valid_route_is_skipped_and_the_others_kept(
    client: httpx.AsyncClient,
    caplog: pytest.LogCaptureFixture,
    breakage: Callable[[dict[str, Any]], None],
) -> None:
    body = copy.deepcopy(
        cast(dict[str, Any], load_fixture("here_routes_denver_salt_lake_city.json"))
    )
    breakage(body["routes"][1])
    respx.get(HERE_ROUTES_URL).mock(return_value=_json(body))

    with caplog.at_level(logging.INFO):
        routes = cast(list[Route], await _routes(client))

    assert [r.label for r in routes][:2] == ["via I-80 W", "via US-40 W"]
    assert "skipped" in caplog.text
    assert "BG4lu5rC" not in caplog.text  # no response content in the log


@respx.mock
@pytest.mark.parametrize("breakage", _UNROUTABLE)
async def test_when_no_alternative_is_a_valid_route_the_provider_is_unavailable(
    client: httpx.AsyncClient, breakage: Callable[[dict[str, Any]], None]
) -> None:
    body = copy.deepcopy(
        cast(dict[str, Any], load_fixture("here_routes_denver_salt_lake_city.json"))
    )
    for route in body["routes"]:
        breakage(route)
    respx.get(HERE_ROUTES_URL).mock(return_value=_json(body))

    with pytest.raises(ProviderUnavailableError):
        await _routes(client)


@respx.mock
@pytest.mark.parametrize("breakage", _UNROUTABLE)
async def test_a_generated_detour_that_is_no_valid_route_is_dropped(
    client: httpx.AsyncClient, breakage: Callable[[dict[str, Any]], None]
) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        via = request.url.params.get("via")
        if via is None:
            return httpx.Response(
                200, json=load_fixture("here_routes_laramie_rawlins_first_only.json")
            )
        lat, lng = (float(v) for v in via.split(","))
        detour = copy.deepcopy(
            cast(dict[str, Any], load_fixture(VIA_FIXTURES[f"{lat:.2f},{lng:.2f}"]))
        )
        breakage(detour["routes"][0])
        return _json(detour)

    respx.get(HERE_ROUTES_URL).mock(side_effect=answer)

    routes = await _laramie_to_rawlins(client, _Towns("Medicine Bow, WY"))

    assert [(r.label, r.is_detour) for r in routes] == [("via I-80 W", False)]


@respx.mock
async def test_a_slow_here_alternative_is_kept_however_slow(client: httpx.AsyncClient) -> None:
    body = copy.deepcopy(
        cast(dict[str, Any], load_fixture("here_routes_denver_salt_lake_city.json"))
    )
    for span in body["routes"][2]["sections"][0]["spans"]:
        span["duration"] *= 2  # US-40 now takes over twice as long as I-80
    respx.get(HERE_ROUTES_URL).respond(json=body)

    routes = cast(list[Route], await _routes(client))

    assert [(r.label, r.is_detour) for r in routes] == [
        ("via I-80 W", False),
        ("via I-70 W", False),
        ("via US-40 W", False),
    ]
    assert routes[2].drive_profile[-1].drive_s == 2 * 34_868


@respx.mock
async def test_each_span_end_is_pinned_to_its_polyline_point(client: httpx.AsyncClient) -> None:
    body = cast(dict[str, Any], load_fixture("here_routes_denver_salt_lake_city.json"))
    respx.get(HERE_ROUTES_URL).respond(json=body)

    first = cast(list[Route], await _routes(client))[0]

    offsets = [span["offset"] for span in body["routes"][0]["sections"][0]["spans"]]
    assert [p.vertex for p in first.drive_profile] == [0, *offsets[1:], len(first.polyline) - 1]


@respx.mock
async def test_stitched_sections_pin_the_second_sections_spans_after_the_first(
    client: httpx.AsyncClient,
) -> None:
    _here_with_detours("here_routes_laramie_rawlins_first_only.json")

    detour = (await _laramie_to_rawlins(client, _Towns(None)))[1]

    via = cast(dict[str, Any], load_fixture("here_routes_laramie_rawlins_via_2.json"))
    first, second = via["routes"][0]["sections"]
    first_points = len(decode_polyline(first["polyline"]))
    # The second section starts on the first one's last point (the waypoint, not repeated).
    expected = [
        0,
        *(span["offset"] for span in first["spans"][1:]),
        first_points - 1,
        *(first_points - 1 + span["offset"] for span in second["spans"][1:]),
        len(detour.polyline) - 1,
    ]
    assert [p.vertex for p in detour.drive_profile] == expected


@respx.mock
async def test_checkpoints_are_placed_in_here_road_miles(client: httpx.AsyncClient) -> None:
    respx.get(HERE_ROUTES_URL).respond(json=load_fixture("here_routes_denver_salt_lake_city.json"))
    us40 = cast(list[Route], await _routes(client))[2]
    trip = TripParameters(
        departure_utc=DEPARTURE, load_weight_lb=0, sampling_interval_mi=10, hours_of_service=True
    )

    scheduled = schedule_route(us40, trip)

    # HERE measures US-40 at 788,984 m = 490.252 road miles; its polyline only 488.6 mi.
    assert scheduled.distance_mi == pytest.approx(490.252, abs=1e-3)
    assert [round(c.mile, 3) for c in scheduled.checkpoints[-2:]] == [490.0, 490.252]
    assert sum(c.coverage_mi for c in scheduled.checkpoints) == pytest.approx(490.252, abs=1e-3)
