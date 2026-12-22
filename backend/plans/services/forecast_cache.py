"""A ``ForecastProvider`` decorator that caches forecasts in Postgres by 0.25° cell (ADR 0006).

Every location is snapped to its forecast grid cell; cells with a fresh cached series whose
hours cover the servable part of the requested window are read from the database, and all
the others are fetched from the wrapped provider in one batched call (at the cell centres)
and stored.

Within a process, fetches in progress are shared by cell: a request missing a cell another
request is already fetching waits for that fetch instead of fetching it again, while its
other cells are fetched at once, so concurrent cold Plans for the same cells cost one
upstream fetch and requests for unrelated cells never wait on each other. Across processes
a stored series is only ever replaced by one fetched at the same time or later, so
whichever fetch finishes last, the newest weather stays.
"""

import asyncio
import json
from collections.abc import Callable, Iterable, Sequence
from dataclasses import replace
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


type _Fetch = asyncio.Task[dict[str, HourlyForecast]]

_in_flight: WeakKeyDictionary[asyncio.AbstractEventLoop, dict[str, _Fetch]] = WeakKeyDictionary()


def _fetches_in_flight() -> dict[str, _Fetch]:
    """The running loop's fetches in progress (fetch and store), by the cell ids they fetch.

    One map per event loop, so one per worker process in production (and per test): a task
    belongs to the loop it runs on, hence the keying.
    """
    return _in_flight.setdefault(asyncio.get_running_loop(), {})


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


def _series_from_json(data: _Json, fetched_at: datetime) -> HourlyForecast:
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
        fetched_at=fetched_at,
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
        return {e.cell_id: _series_from_json(e.series, e.fetched_at) async for e in entries}

    async def _fetch(
        self, cells: Sequence[GridCell], start: datetime, end: datetime, now: datetime
    ) -> dict[str, HourlyForecast]:
        series = await self._inner.hourly_forecasts(
            [cell.centre for cell in cells], start_utc=start, end_utc=end
        )
        fetched = {  # stamped with the fetch time it is stored under
            cell.id: replace(forecast, fetched_at=now)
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
        window = self._servable(start_utc, end_utc)
        found = await self._cached((c.id for c in unique), *window, fresh_since)
        missing = [cell for cell in unique if cell.id not in found]
        if missing:
            found |= await self._fill(missing, start_utc, end_utc, window, fresh_since)
        return [found.get(cell.id) for cell in cells]

    def _start_fetch(self, cells: Sequence[GridCell], start: datetime, end: datetime) -> _Fetch:
        """Fetch and store ``cells`` in a task other requests can share until it is done.

        Its outcome is always retrieved when it ends, so a fetch failing after every request
        waiting on it was cancelled is not reported as an exception nobody retrieved.
        """
        in_flight = _fetches_in_flight()
        fetch = asyncio.create_task(self._fetch(cells, start, end, self._now()))
        for cell in cells:
            in_flight[cell.id] = fetch

        def finished(_: _Fetch) -> None:
            for cell in cells:
                if in_flight.get(cell.id) is fetch:
                    del in_flight[cell.id]
            if not fetch.cancelled():
                fetch.exception()

        fetch.add_done_callback(finished)
        return fetch

    async def _fill(
        self,
        missing: Sequence[GridCell],
        start: datetime,
        end: datetime,
        window: tuple[datetime, datetime],
        fresh_since: datetime,
    ) -> dict[str, HourlyForecast]:
        """Fetch the ``missing`` cells, sharing any fetch already in progress for some of them.

        Shared cells are read back from the database once those fetches finish; any they did
        not get (failed, stale for a refresh, or a narrower window) go round again, so they
        join a fetch another waiting request started meanwhile rather than fetching them a
        second time. Cells this request fetches itself are final. ``asyncio.wait`` leaves what
        it waits for running, so a cancelled request never cancels a fetch another request is
        waiting on (``asyncio.shield`` would too, but some Python 3.14 releases then report
        the fetch's failure as unhandled).
        """
        found: dict[str, HourlyForecast] = {}
        pending = list(missing)
        while pending:
            in_flight = _fetches_in_flight()
            waited = [c for c in pending if c.id in in_flight]
            own = [c for c in pending if c.id not in in_flight]
            if own:
                fetch = self._start_fetch(own, start, end)
                await asyncio.wait([fetch])
                found |= fetch.result()
            if not waited:
                break
            shared = {in_flight[c.id] for c in waited if c.id in in_flight}
            if shared:
                await asyncio.wait(shared)
            found |= await self._cached((c.id for c in waited), *window, fresh_since)
            pending = [c for c in waited if c.id not in found]
        return found
