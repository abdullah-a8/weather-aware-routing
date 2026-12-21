"""A ``ForecastProvider`` decorator that caches forecasts in Postgres by 0.25° cell (ADR 0006).

Every location is snapped to its forecast grid cell; cells with a fresh cached series whose
hours cover the requested window are read from the database, and all the others are fetched from the
wrapped provider in one batched call (at the cell centres) and stored.

Misses are fetched under one lock per process, re-checking the cache once it is held, so
concurrent cold Plans for the same cells cost one upstream fetch instead of one each. The
price is that a miss for other cells waits for the fetch in progress (a second or two); hits
never wait. Across processes a stored series is only ever replaced by one fetched at the
same time or later, so whichever fetch finishes last, the newest weather stays.
"""

import asyncio
import json
from collections.abc import Callable, Iterable, Sequence
from datetime import UTC, datetime, timedelta
from weakref import WeakKeyDictionary

from asgiref.sync import sync_to_async
from django.db import connection

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, GridCell, snap
from domain.ports import ForecastProvider
from plans.models import CachedForecast

FRESH_FOR = timedelta(hours=1)  # Open-Meteo's best-match models update about hourly

type _Json = dict[str, object]


_TABLE = CachedForecast._meta.db_table
# Insert, or replace a cached series only with one fetched at the same time or later: a slow
# fetch that started earlier must not overwrite newer weather another request stored first.
_UPSERT = f"""
    INSERT INTO {_TABLE} (cell_id, fetched_at, start_utc, end_utc, series)
    VALUES (%s, %s, %s, %s, %s::jsonb)
    ON CONFLICT (cell_id) DO UPDATE SET
        fetched_at = EXCLUDED.fetched_at,
        start_utc = EXCLUDED.start_utc,
        end_utc = EXCLUDED.end_utc,
        series = EXCLUDED.series
    WHERE {_TABLE}.fetched_at <= EXCLUDED.fetched_at
"""  # noqa: S608 - the table name is ours; values are bound parameters

type _Row = tuple[str, datetime, datetime, datetime, str]


def _store(rows: Sequence[_Row]) -> None:
    if rows:
        with connection.cursor() as cursor:
            cursor.executemany(_UPSERT, rows)


_fetch_locks: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = WeakKeyDictionary()


def _fetch_lock() -> asyncio.Lock:
    """The running loop's lock around "re-check the cache, fetch the misses, store them".

    One per event loop, so one per worker process in production (and per test). An
    ``asyncio.Lock`` belongs to the loop it first waits on, hence the keying.
    """
    loop = asyncio.get_running_loop()
    lock = _fetch_locks.get(loop)
    if lock is None:
        lock = _fetch_locks[loop] = asyncio.Lock()
    return lock


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _series_to_json(forecast: HourlyForecast) -> _Json:
    return {
        "start_utc": forecast.hours_utc[0].isoformat(),
        "wind_mph": list(forecast.wind_mph),
        "gust_mph": list(forecast.gust_mph),
        "rain_in_per_h": list(forecast.rain_in_per_h),
        "snow_in_per_h": list(forecast.snow_in_per_h),
        "temperature_f": list(forecast.temperature_f),
        "weather_code": list(forecast.weather_code),
    }


def _floats(value: object) -> tuple[float | None, ...]:
    return tuple(None if v is None else float(v) for v in _items(value))


def _ints(value: object) -> tuple[int | None, ...]:
    return tuple(None if v is None else int(v) for v in _items(value))


def _items(value: object) -> list[float | int | None]:
    if not isinstance(value, list):
        raise TypeError("cached forecast column is not a list")
    return value  # pyright: ignore[reportUnknownVariableType] - JSON we wrote ourselves


def _series_from_json(data: _Json) -> HourlyForecast:
    start = datetime.fromisoformat(str(data["start_utc"]))
    wind = _floats(data["wind_mph"])
    return HourlyForecast(
        hours_utc=tuple(start + timedelta(hours=h) for h in range(len(wind))),
        wind_mph=wind,
        gust_mph=_floats(data["gust_mph"]),
        rain_in_per_h=_floats(data["rain_in_per_h"]),
        snow_in_per_h=_floats(data["snow_in_per_h"]),
        temperature_f=_floats(data["temperature_f"]),
        weather_code=_ints(data["weather_code"]),
    )


type ServableWindow = Callable[[datetime, datetime], tuple[datetime, datetime]]
"""The part of a requested window a provider can serve (e.g. cut at its forecast horizon)."""


def _whole_window(start: datetime, end: datetime) -> tuple[datetime, datetime]:
    return start, end


class CachingForecastProvider:
    """``ForecastProvider`` serving fresh cached cells and fetching the rest in one call.

    A cached series covers a request if it spans the part of the window ``servable`` says the
    wrapped provider can serve, so a series ending at the forecast horizon still counts.
    With ``refresh`` (re-running a Plan) nothing cached before the request counts as fresh:
    every cell is fetched anew and stored for later requests.
    """

    def __init__(
        self,
        inner: ForecastProvider,
        *,
        servable: ServableWindow = _whole_window,
        fresh_for: timedelta = FRESH_FOR,
        refresh: bool = False,
        now: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._inner = inner
        self._servable = servable
        self._fresh_for = fresh_for
        self._refresh = refresh
        self._now = now

    async def _cached(
        self, cell_ids: Iterable[str], start: datetime, end: datetime, fresh_since: datetime
    ) -> dict[str, HourlyForecast]:
        entries = CachedForecast.objects.filter(
            cell_id__in=list(cell_ids),
            fetched_at__gte=fresh_since,
            start_utc__lte=start,
            end_utc__gte=end,
        )
        return {e.cell_id: _series_from_json(e.series) async for e in entries}

    async def _fetch(
        self, cells: Sequence[GridCell], start: datetime, end: datetime, now: datetime
    ) -> dict[str, HourlyForecast]:
        series = await self._inner.hourly_forecasts(
            [cell.centre for cell in cells], start_utc=start, end_utc=end
        )
        fetched = {
            cell.id: forecast
            for cell, forecast in zip(cells, series, strict=True)
            if forecast is not None
        }
        await sync_to_async(_store)(
            [
                (
                    cell_id,
                    now,
                    forecast.hours_utc[0],
                    forecast.hours_utc[-1],
                    json.dumps(_series_to_json(forecast)),
                )
                for cell_id, forecast in fetched.items()
            ]
        )
        return fetched

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        cells = [snap(point, FORECAST_STEP_DEG) for point in locations]
        unique = list(dict.fromkeys(cells))
        if not unique:
            return []
        now = self._now()
        fresh_since = now if self._refresh else now - self._fresh_for
        first, last = self._servable(start_utc, end_utc)
        found = await self._cached((c.id for c in unique), first, last, fresh_since)
        missing = [cell for cell in unique if cell.id not in found]
        if missing:
            async with _fetch_lock():
                # A request that held the lock may have fetched some of them meanwhile.
                found |= await self._cached((c.id for c in missing), first, last, fresh_since)
                missing = [cell for cell in missing if cell.id not in found]
                if missing:
                    found |= await self._fetch(missing, start_utc, end_utc, self._now())
        return [found.get(cell.id) for cell in cells]
