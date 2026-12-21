"""HERE Routing v8 truck routes as domain Routes, topped up with Detour Routes (ADR 0005, 0007)."""

import asyncio
import logging
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Protocol

import httpx
from pydantic import ValidationError

from domain.geo import LatLng
from domain.route import Route
from providers.errors import ProviderError, ProviderUnavailableError, RouteNotFoundError
from providers.here.detours import (
    MAX_SLOWDOWN,
    detour_waypoints,
    farthest_point,
    select_distinct,
)
from providers.here.parsing import ParsedRoute, parse_route
from providers.here.schema import HereRoute, RoutesResponse
from providers.http import Params, RequestPolicy, get_json

logger = logging.getLogger(__name__)

HERE_ROUTES_URL = "https://router.hereapi.com/v8/routes"
SERVICE = "HERE routing"
KG_PER_LB = 0.45359237
WANTED_ROUTES = 3


class TownLookup(Protocol):
    async def town_near(self, point: LatLng) -> str | None:
        """A short place name ("Rawlins, WY") near ``point``, or ``None``."""
        ...


def _coordinates(point: LatLng) -> str:
    return f"{point.lat},{point.lng}"


def _readable(raw: object) -> tuple[HereRoute, ParsedRoute] | None:
    """The validated and parsed route, or ``None`` (logged without its content) if it is
    malformed."""
    try:
        route = HereRoute.model_validate(raw)
        return route, parse_route(route)
    except ValidationError, ValueError:
        logger.warning("malformed HERE route skipped")
        return None


def _usable(route: HereRoute) -> bool:
    """False for a route HERE flags as breaking a restriction (e.g. the truck's weight)."""
    critical = route.critical_notices
    if critical:
        logger.info("HERE route skipped for critical notices: %s", ", ".join(critical))
    return not critical


def _road_labels(routes: Sequence[ParsedRoute]) -> list[str]:
    """Labels like "via I-80 W": each route's main road not already naming an earlier one."""
    taken: list[str] = []
    for index, route in enumerate(routes):
        road = next((r for r in route.roads if f"via {r}" not in taken), None)
        taken.append(f"via {road}" if road else f"Route {chr(ord('A') + index)}")
    return taken


class HereRouteProvider:
    """``RouteProvider`` backed by HERE Routing v8 with ``transportMode=truck``.

    Asks HERE for two alternatives (kept unless they repeat an earlier one, however slow);
    if fewer than three distinct Routes come back, routes through points offset from the main
    Route's midpoint and keeps the distinct results that are not absurdly slow as Detour
    Routes named after the town they pass (via ``towns``).
    """

    def __init__(
        self,
        client: httpx.AsyncClient,
        api_key: str,
        *,
        towns: TownLookup | None = None,
        retry_backoff_s: float = 0.5,
    ) -> None:
        self._client = client
        self._api_key = api_key
        self._towns = towns
        self._policy = RequestPolicy(retry_backoff_s=retry_backoff_s)

    async def _fetch(self, params: Params) -> list[ParsedRoute]:
        body = await get_json(
            self._client,
            HERE_ROUTES_URL,
            {**params, "apiKey": self._api_key},
            service=SERVICE,
            policy=self._policy,
        )
        try:
            raw_routes = RoutesResponse.model_validate(body).routes
        except ValidationError:
            raise ProviderUnavailableError(SERVICE, "unreadable routes response") from None
        readable = [route for route in map(_readable, raw_routes) if route is not None]
        if raw_routes and not readable:
            raise ProviderUnavailableError(SERVICE, "no readable route in the response")
        return [parsed for route, parsed in readable if _usable(route)]

    async def _detour_through(self, trip: Params, via: LatLng) -> ParsedRoute | None:
        try:
            found = await self._fetch({**trip, "via": _coordinates(via), "alternatives": "0"})
        except ProviderError as error:
            logger.info("detour through %s skipped: %s", via, error)
            return None
        return found[0] if found else None

    async def _detours(self, trip: Params, kept: Sequence[ParsedRoute]) -> list[ParsedRoute]:
        waypoints = detour_waypoints(kept[0].polyline)
        found = await asyncio.gather(*(self._detour_through(trip, w) for w in waypoints))
        candidates = [route for route in found if route is not None]
        return select_distinct(
            candidates, accepted=kept, limit=WANTED_ROUTES - len(kept), max_slowdown=MAX_SLOWDOWN
        )

    async def _detour_label(
        self, detour: ParsedRoute, main: ParsedRoute, taken: Sequence[str]
    ) -> str:
        town = None
        if self._towns is not None:
            try:
                # Pairwise distances over two polylines: too slow for the event loop.
                point = await asyncio.to_thread(farthest_point, detour.polyline, main.polyline)
                town = await self._towns.town_near(point)
            except ProviderError as error:
                logger.info("detour town lookup failed: %s", error)
        road = next((r for r in detour.roads if f"via {r}" not in taken), None)
        place = town or road
        return f"Detour via {place}" if place else "Detour Route"

    async def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> Sequence[Route]:
        trip = {
            "transportMode": "truck",
            "origin": _coordinates(origin),
            "destination": _coordinates(destination),
            "departureTime": departure_utc.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "return": "polyline,summary",
            "spans": "length,duration,routeNumbers,speedLimit",
            "vehicle[grossWeight]": str(round(gross_weight_lb * KG_PER_LB)),
        }
        found = await self._fetch({**trip, "alternatives": "2"})
        if not found:
            raise RouteNotFoundError(SERVICE, "no truck route between these places")
        kept = select_distinct(found, limit=WANTED_ROUTES)
        detours = await self._detours(trip, kept) if len(kept) < WANTED_ROUTES else []

        labels = _road_labels(kept)
        detour_labels = await asyncio.gather(
            *(self._detour_label(d, kept[0], labels) for d in detours)
        )
        return [
            Route(
                id=f"route-{index}",
                label=label,
                is_detour=is_detour,
                polyline=route.polyline,
                drive_profile=route.drive_profile,
            )
            for index, (route, label, is_detour) in enumerate(
                [
                    *((r, label, False) for r, label in zip(kept, labels, strict=True)),
                    *((d, label, True) for d, label in zip(detours, detour_labels, strict=True)),
                ],
                start=1,
            )
        ]
