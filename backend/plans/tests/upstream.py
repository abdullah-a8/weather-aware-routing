"""respx stand-ins for HERE and Open-Meteo, built from recorded HERE responses and synthetic
calm Open-Meteo answers for whatever locations are asked for."""

import json
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import cast

import httpx
import respx
from respx.models import Call

from providers.here.places import HERE_AUTOSUGGEST_URL
from providers.here.routing import HERE_ROUTES_URL
from providers.open_meteo import FORECAST_API

FIXTURES = Path(__file__).parents[2] / "providers" / "tests" / "fixtures"
_STAMP = "%Y-%m-%dT%H:%M"


def fixture(name: str) -> object:
    return json.loads((FIXTURES / name).read_text())


def mock_here_routes(
    router: respx.MockRouter, name: str = "here_routes_denver_salt_lake_city.json"
) -> respx.Route:
    return router.get(HERE_ROUTES_URL).respond(json=fixture(name))


def mock_here_suggest(
    router: respx.MockRouter, name: str = "here_autosuggest_denv.json"
) -> respx.Route:
    return router.get(HERE_AUTOSUGGEST_URL).respond(json=fixture(name))


def _location(start: datetime, hours: int, wind_mph: float) -> dict[str, object]:
    return {
        "hourly": {
            "time": [(start + timedelta(hours=h)).strftime(_STAMP) for h in range(hours)],
            "wind_speed_10m": [wind_mph] * hours,
            "wind_gusts_10m": [wind_mph + 8.0] * hours,
            "rain": [0.0] * hours,
            "showers": [0.0] * hours,
            "snowfall": [0.0] * hours,
            "temperature_2m": [31.5] * hours,
            "weather_code": [2] * hours,
        }
    }


def steady_open_meteo(wind_mph: float) -> Callable[[httpx.Request], httpx.Response]:
    """An Open-Meteo stand-in answering every requested location and hour with ``wind_mph``."""

    def answer(request: httpx.Request) -> httpx.Response:
        params = request.url.params
        count = len(params["latitude"].split(","))
        start = datetime.strptime(params["start_hour"], _STAMP)
        end = datetime.strptime(params["end_hour"], _STAMP)
        hours = int((end - start) / timedelta(hours=1)) + 1
        locations = [_location(start, hours, wind_mph=wind_mph) for _ in range(count)]
        return httpx.Response(200, json=locations if count > 1 else locations[0])

    return answer


def mock_open_meteo(router: respx.MockRouter, wind_mph: float = 12.0) -> respx.Route:
    return router.get(FORECAST_API.url).mock(side_effect=steady_open_meteo(wind_mph))


def requested_locations(route: respx.Route) -> int:
    """How many locations (Open-Meteo calls against the quota) a mocked route was asked for."""
    calls = cast("list[Call]", route.calls)  # respx's CallList is an untyped list subclass
    return sum(len(c.request.url.params["latitude"].split(",")) for c in calls)
