"""Opt-in smoke tests against the real services: ``uv run pytest -m live`` with HERE_API_KEY set.

Deselected by default (and so in CI); each run costs one HERE routing request.
"""

import os
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from domain.geo import LatLng
from providers.here.routing import HereRouteProvider
from providers.open_meteo import OpenMeteoForecastProvider

pytestmark = pytest.mark.live

DENVER = LatLng(39.7392, -104.9903)
SALT_LAKE_CITY = LatLng(40.7608, -111.891)


async def test_here_returns_truck_routes_between_two_cities(client: httpx.AsyncClient) -> None:
    api_key = os.environ.get("HERE_API_KEY")
    if not api_key:
        pytest.skip("HERE_API_KEY is not set")
    departure = datetime.now(UTC).replace(microsecond=0) + timedelta(hours=1)

    routes = await HereRouteProvider(client, api_key).routes(
        DENVER, SALT_LAKE_CITY, gross_weight_lb=80_000, departure_utc=departure
    )

    assert routes
    assert 450 < routes[0].drive_profile[-1].distance_mi < 650


async def test_open_meteo_forecasts_the_next_hours(client: httpx.AsyncClient) -> None:
    start = datetime.now(UTC)

    [forecast] = await OpenMeteoForecastProvider(client).hourly_forecasts(
        [LatLng(41.75, -107.25)], start_utc=start, end_utc=start + timedelta(hours=6)
    )

    assert forecast is not None
    assert len(forecast.hours_utc) >= 7
    assert all(w is not None for w in forecast.wind_mph)
