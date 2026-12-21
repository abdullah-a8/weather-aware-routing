"""Open-Meteo hourly forecasts as domain ``HourlyForecast`` series (no API key).

Every location in a multi-location request counts as one call against Open-Meteo's free
limits, so callers should pass grid cell centres (ADR 0006) and cache by cell; this provider
batches what it is given into chunks.
"""

import asyncio
import logging
import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import cast

import httpx
from pydantic import BaseModel, ConfigDict, ValidationError

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from providers.errors import ProviderUnavailableError
from providers.http import RequestPolicy, get_json

logger = logging.getLogger(__name__)

SERVICE = "Open-Meteo"
HOURLY = "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall,temperature_2m,weather_code"
CHUNK_SIZE = 100  # locations per request; keeps URLs ~2 kB
PAST_DAYS = 92  # the forecast API serves about three months back ...
PRECIPITATION_DECIMALS = 4  # one more than Open-Meteo's inches carry
_HOUR = timedelta(hours=1)
_STAMP = "%Y-%m-%dT%H:%M"

type Column = tuple[float | None, ...]


@dataclass(frozen=True, slots=True)
class OpenMeteoEndpoint:
    """Where to ask, how many days ahead it serves (``None``: no window limit to apply) and
    how long a request may take."""

    url: str
    horizon_days: int | None
    timeout_s: float


# ... and today plus 15 days ahead; it rejects requests reaching outside that window.
FORECAST_API = OpenMeteoEndpoint(
    "https://api.open-meteo.com/v1/forecast", horizon_days=16, timeout_s=10.0
)
# Archived past forecasts, same variables and units: what Scenarios are recorded from. It
# reads from archives and can take a minute to answer.
HISTORICAL_FORECAST_API = OpenMeteoEndpoint(
    "https://historical-forecast-api.open-meteo.com/v1/forecast", horizon_days=None, timeout_s=120.0
)


class _Hourly(BaseModel):
    """The Risk Factor columns must be there; the display-only ones (gusts, temperature,
    weather code) are read leniently so a fault in one never costs the location."""

    model_config = ConfigDict(frozen=True, extra="ignore")

    time: tuple[str, ...]
    wind_speed_10m: Column
    rain: Column
    showers: Column
    snowfall: Column
    wind_gusts_10m: object = None
    temperature_2m: object = None
    weather_code: object = None


class _Location(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    hourly: _Hourly


def _floor_hour(at: datetime) -> datetime:
    return at.astimezone(UTC).replace(minute=0, second=0, microsecond=0)


def _ceil_hour(at: datetime) -> datetime:
    floored = _floor_hour(at)
    return floored if floored == at else floored + _HOUR


def _measure(value: float | None) -> float | None:
    """A Risk Factor value, or ``None`` (Unknown) if it is not a finite, non-negative amount."""
    return value if value is not None and math.isfinite(value) and value >= 0 else None


def _risk_factor(column: Column) -> Column:
    return tuple(_measure(v) for v in column)


def _sum(a: float | None, b: float | None) -> float | None:
    """Rain plus showers at the inputs' decimal precision, so 0.01 + 0.09 is the 0.10 band
    edge and not 0.0999... (Open-Meteo gives inches to three decimals)."""
    return None if a is None or b is None else round(a + b, PRECIPITATION_DECIMALS)


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if math.isfinite(value) else None


def _display(raw: object, hours: int) -> Column:
    """A display-only column: all ``None`` unless it is a list with one entry per hour, and
    ``None`` for any entry that is not a finite number."""
    if not isinstance(raw, list) or len(cast(list[object], raw)) != hours:
        return (None,) * hours
    return tuple(_number(v) for v in cast(list[object], raw))


def _codes(raw: object, hours: int) -> tuple[int | None, ...]:
    return tuple(None if v is None or not v.is_integer() else int(v) for v in _display(raw, hours))


def _forecast(raw: object, fetched_at: datetime) -> HourlyForecast | None:
    """The domain series for one location's JSON, or ``None`` if it is unusable."""
    try:
        hourly = _Location.model_validate(raw).hourly
        hours = len(hourly.time)
        return HourlyForecast(
            hours_utc=tuple(datetime.strptime(t, _STAMP).replace(tzinfo=UTC) for t in hourly.time),
            wind_mph=_risk_factor(hourly.wind_speed_10m),
            gust_mph=_display(hourly.wind_gusts_10m, hours),
            rain_in_per_h=tuple(
                _sum(r, s)
                for r, s in zip(
                    _risk_factor(hourly.rain), _risk_factor(hourly.showers), strict=True
                )
            ),
            snow_in_per_h=_risk_factor(hourly.snowfall),  # inches of snow, not water equivalent
            temperature_f=_display(hourly.temperature_2m, hours),
            weather_code=_codes(hourly.weather_code, hours),
            fetched_at=fetched_at,
        )
    except (ValidationError, ValueError) as error:
        logger.warning("unusable Open-Meteo location: %s", error)
        return None


def _coordinate(value: float) -> str:
    return f"{value:.4f}".rstrip("0").rstrip(".")


class OpenMeteoForecastProvider:
    """``ForecastProvider`` backed by Open-Meteo's forecast API (or, for recording Scenarios,
    its Historical Forecast API).

    A failed or unreadable chunk becomes ``None`` for its locations (the domain shows them as
    Unknown); throttling raises ``ProviderRateLimitedError`` so the caller can say so.
    """

    def __init__(
        self,
        client: httpx.AsyncClient,
        *,
        endpoint: OpenMeteoEndpoint = FORECAST_API,
        chunk_size: int = CHUNK_SIZE,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
        retry_backoff_s: float = 0.5,
    ) -> None:
        self._client = client
        self._endpoint = endpoint
        self._chunk_size = chunk_size
        self._now = now
        self._policy = RequestPolicy(timeout_s=endpoint.timeout_s, retry_backoff_s=retry_backoff_s)

    def servable_window(self, start: datetime, end: datetime) -> tuple[datetime, datetime]:
        """The hours of ``start``...``end`` this API serves, widened to whole hours (it rejects
        anything outside). Empty (start after end) if it serves none of them."""
        start, end = _floor_hour(start), _ceil_hour(end)
        horizon_days = self._endpoint.horizon_days
        if horizon_days is None:
            return start, end
        today = _floor_hour(self._now()).replace(hour=0)
        first = today - timedelta(days=PAST_DAYS)
        last = today + timedelta(days=horizon_days) - _HOUR
        return max(start, first), min(end, last)

    async def _chunk(
        self, locations: Sequence[LatLng], start: datetime, end: datetime
    ) -> list[HourlyForecast | None]:
        params = {
            "latitude": ",".join(_coordinate(p.lat) for p in locations),
            "longitude": ",".join(_coordinate(p.lng) for p in locations),
            "hourly": HOURLY,
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "temperature_unit": "fahrenheit",
            "timezone": "GMT",
            "start_hour": start.strftime(_STAMP),
            "end_hour": end.strftime(_STAMP),
        }
        unknown: list[HourlyForecast | None] = [None] * len(locations)
        fetched_at = self._now()
        try:
            body = await get_json(
                self._client,
                self._endpoint.url,
                params,
                service=SERVICE,
                policy=self._policy,
            )
        except ProviderUnavailableError as error:
            logger.warning("forecast chunk of %d locations failed: %s", len(locations), error)
            return unknown
        # One location comes back as an object, several as a list in request order.
        items = cast(list[object], body) if isinstance(body, list) else [body]
        if len(items) != len(locations):
            logger.warning("Open-Meteo returned %d of %d locations", len(items), len(locations))
            return unknown
        return [_forecast(item, fetched_at) for item in items]

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        start, end = self.servable_window(start_utc, end_utc)
        if start > end or not locations:
            return [None] * len(locations)
        chunks = [
            locations[i : i + self._chunk_size] for i in range(0, len(locations), self._chunk_size)
        ]
        results = await asyncio.gather(*(self._chunk(c, start, end) for c in chunks))
        return [forecast for chunk in results for forecast in chunk]
