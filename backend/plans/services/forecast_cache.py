"""A ``ForecastProvider`` decorator that caches forecasts in Postgres by 0.25° cell (ADR 0006).

Every location is snapped to its forecast grid cell; cells with a fresh cached series whose
hours cover the requested window are read from the database, and all the others are fetched from the
wrapped provider in one batched call (at the cell centres) and stored. Concurrent requests
that miss the same cells both fetch and both upsert, so a race costs a duplicate fetch but
never an error.
"""

from collections.abc import Callable, Iterable, Sequence
from datetime import UTC, datetime, timedelta

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, GridCell, snap
from domain.ports import ForecastProvider
from plans.models import CachedForecast

FRESH_FOR = timedelta(hours=1)  # Open-Meteo's best-match models update about hourly

type _Json = dict[str, object]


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


class CachingForecastProvider:
    """``ForecastProvider`` serving fresh cached cells and fetching the rest in one call."""

    def __init__(
        self,
        inner: ForecastProvider,
        *,
        fresh_for: timedelta = FRESH_FOR,
        now: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._inner = inner
        self._fresh_for = fresh_for
        self._now = now

    async def _cached(
        self, cell_ids: Iterable[str], start: datetime, end: datetime, now: datetime
    ) -> dict[str, HourlyForecast]:
        entries = CachedForecast.objects.filter(
            cell_id__in=list(cell_ids),
            fetched_at__gte=now - self._fresh_for,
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
        await CachedForecast.objects.abulk_create(
            [
                CachedForecast(
                    cell_id=cell_id,
                    fetched_at=now,
                    start_utc=forecast.hours_utc[0],
                    end_utc=forecast.hours_utc[-1],
                    series=_series_to_json(forecast),
                )
                for cell_id, forecast in fetched.items()
            ],
            update_conflicts=True,
            unique_fields=["cell_id"],
            update_fields=["fetched_at", "start_utc", "end_utc", "series"],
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
        found = await self._cached((c.id for c in unique), start_utc, end_utc, now)
        missing = [cell for cell in unique if cell.id not in found]
        if missing:
            found |= await self._fetch(missing, start_utc, end_utc, now)
        return [found.get(cell.id) for cell in cells]
