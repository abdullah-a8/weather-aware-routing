"""Re-record Scenario data files from the real services.

Run in ``backend/`` with ``HERE_API_KEY`` in the environment (e.g. ``set -a; . ./.env``)::

    uv run python -m providers.scenarios.record                     # every Scenario
    uv run python -m providers.scenarios.record wyoming-high-wind   # just one

Each Scenario costs one HERE routing request (plus up to four detour requests and a reverse
geocode when HERE returns fewer than three routes) and a few hundred Open-Meteo location-calls.
The files are deterministic replays: re-recording replaces them, so commit deliberately.
"""

import asyncio
import logging
import os
import sys
from collections.abc import Sequence
from datetime import datetime
from itertools import batched

import httpx

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.ports import ForecastProvider
from providers.errors import ProviderRateLimitedError
from providers.here.places import HerePlaceSearch
from providers.here.routing import HereRouteProvider
from providers.open_meteo import HISTORICAL_FORECAST_API, OpenMeteoForecastProvider
from providers.scenarios.codec import scenario_to_json
from providers.scenarios.definitions import SCENARIOS
from providers.scenarios.recording import record_scenario
from providers.scenarios.registry import scenario_path

logger = logging.getLogger("providers.scenarios.record")
RATE_LIMIT_PAUSE_S = 65.0
# Historical forecasts of several days count as more than one call per location.
BATCH_SIZE = 100
_ATTEMPTS = 3


class CompleteForecasts:
    """Fails the recording rather than storing gaps, asks for ``batch_size`` locations at a
    time, and waits out Open-Meteo's per-minute limit instead of giving up."""

    def __init__(self, inner: ForecastProvider, *, batch_size: int = BATCH_SIZE) -> None:
        self._inner = inner
        self._batch_size = batch_size

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> Sequence[HourlyForecast | None]:
        series: list[HourlyForecast | None] = []
        for batch in batched(locations, self._batch_size, strict=False):
            series.extend(await self._batch(batch, start_utc, end_utc))
        missing = sum(s is None for s in series)
        if missing:
            raise RuntimeError(f"{missing} of {len(series)} forecast cells failed")
        return series

    async def _batch(
        self, locations: Sequence[LatLng], start_utc: datetime, end_utc: datetime
    ) -> Sequence[HourlyForecast | None]:
        attempt = 1
        while True:
            try:
                return await self._inner.hourly_forecasts(
                    locations, start_utc=start_utc, end_utc=end_utc
                )
            except ProviderRateLimitedError:
                if attempt == _ATTEMPTS:
                    raise
                attempt += 1
                logger.warning("Open-Meteo is throttling; waiting %.0f s", RATE_LIMIT_PAUSE_S)
                await asyncio.sleep(RATE_LIMIT_PAUSE_S)


async def _record(slug: str, api_key: str) -> None:
    async with httpx.AsyncClient() as client:
        scenario = await record_scenario(
            SCENARIOS[slug],
            routes=HereRouteProvider(client, api_key, towns=HerePlaceSearch(client, api_key)),
            forecasts=CompleteForecasts(
                OpenMeteoForecastProvider(client, endpoint=HISTORICAL_FORECAST_API, chunk_size=50)
            ),
        )
    path = scenario_path(slug)
    path.write_text(scenario_to_json(scenario))
    routes = ", ".join(r.label for r in scenario.routes)
    logger.info("%s: %s; %d cells -> %s", slug, routes, len(scenario.forecasts), path)


def main(slugs: Sequence[str]) -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    # httpx logs each request URL at INFO, and HERE's URLs carry the API key.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    unknown = set(slugs) - SCENARIOS.keys()
    if unknown:
        raise SystemExit(f"unknown scenarios: {', '.join(sorted(unknown))}")
    api_key = os.environ.get("HERE_API_KEY")
    if not api_key:
        raise SystemExit("HERE_API_KEY is not set")
    for slug in slugs or SCENARIOS:
        asyncio.run(_record(slug, api_key))


if __name__ == "__main__":
    main(sys.argv[1:])
