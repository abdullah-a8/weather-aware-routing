"""HERE Routing v8 truck routes as domain Routes (ADR 0007)."""

from collections.abc import Sequence
from datetime import UTC, datetime

import httpx
from pydantic import ValidationError

from domain.geo import LatLng
from domain.route import Route
from providers.errors import ProviderUnavailableError, RouteNotFoundError
from providers.here.parsing import ParsedRoute, parse_route
from providers.here.schema import RoutesResponse
from providers.http import get_json

HERE_ROUTES_URL = "https://router.hereapi.com/v8/routes"
SERVICE = "HERE routing"
KG_PER_LB = 0.45359237


def _coordinates(point: LatLng) -> str:
    return f"{point.lat},{point.lng}"


def _labels(routes: Sequence[ParsedRoute]) -> list[str]:
    """ "via <road>" from each route's main road not already naming an earlier route."""
    taken: list[str] = []
    for index, route in enumerate(routes):
        road = next((r for r in route.roads if f"via {r}" not in taken), None)
        taken.append(f"via {road}" if road else f"Route {chr(ord('A') + index)}")
    return taken


class HereRouteProvider:
    """``RouteProvider`` backed by HERE Routing v8 with ``transportMode=truck``."""

    def __init__(
        self, client: httpx.AsyncClient, api_key: str, *, retry_backoff_s: float = 0.5
    ) -> None:
        self._client = client
        self._api_key = api_key
        self._retry_backoff_s = retry_backoff_s

    async def _fetch(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> list[ParsedRoute]:
        params = {
            "transportMode": "truck",
            "origin": _coordinates(origin),
            "destination": _coordinates(destination),
            "departureTime": departure_utc.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "alternatives": "2",
            "return": "polyline,summary",
            "spans": "length,duration,routeNumbers,speedLimit",
            "vehicle[grossWeight]": str(round(gross_weight_lb * KG_PER_LB)),
            "apiKey": self._api_key,
        }
        body = await get_json(
            self._client,
            HERE_ROUTES_URL,
            params,
            service=SERVICE,
            retry_backoff_s=self._retry_backoff_s,
        )
        try:
            response = RoutesResponse.model_validate(body)
            return [parse_route(route) for route in response.routes]
        except ValidationError, ValueError:
            raise ProviderUnavailableError(SERVICE, "unreadable routes response") from None

    async def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> Sequence[Route]:
        parsed = await self._fetch(
            origin, destination, gross_weight_lb=gross_weight_lb, departure_utc=departure_utc
        )
        if not parsed:
            raise RouteNotFoundError(SERVICE, "no truck route between these places")
        return [
            Route(
                id=f"route-{index}",
                label=label,
                is_detour=False,
                polyline=route.polyline,
                drive_profile=route.drive_profile,
            )
            for index, (route, label) in enumerate(zip(parsed, _labels(parsed), strict=True), 1)
        ]
