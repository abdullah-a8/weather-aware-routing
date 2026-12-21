"""An hourly forecast series for one location, and the Conditions it gives at any instant."""

import math
from dataclasses import dataclass, field, fields
from datetime import datetime, timedelta
from itertools import pairwise

from domain.weather import Conditions

HOUR = timedelta(hours=1)
WIND_DECIMALS = 10


@dataclass(frozen=True, slots=True)
class HourlyForecast:
    """Consecutive hourly values for one location, one entry per UTC hour stamp.

    Rain (rain + showers), snowfall, gusts and the weather code are totals or maxima over the
    hour *ending* at the stamp; wind and temperature are instantaneous at the stamp. Any value
    may be missing.

    ``fetched_at`` is when the series was fetched from the forecast service, if known; it is
    not part of the weather, so two series with the same values are equal whenever fetched.
    """

    hours_utc: tuple[datetime, ...]
    wind_mph: tuple[float | None, ...]
    gust_mph: tuple[float | None, ...]
    rain_in_per_h: tuple[float | None, ...]
    snow_in_per_h: tuple[float | None, ...]
    temperature_f: tuple[float | None, ...]
    weather_code: tuple[int | None, ...]
    fetched_at: datetime | None = field(default=None, compare=False)

    def __post_init__(self) -> None:
        hours = self.hours_utc
        if not hours or any(h.utcoffset() != timedelta(0) for h in hours):
            raise ValueError("forecast hours must be a non-empty series of UTC stamps")
        if any(b - a != HOUR for a, b in pairwise(hours)):
            raise ValueError("forecast hours must be consecutive")
        columns = (f.name for f in fields(self) if f.name != "fetched_at")
        if any(len(getattr(self, name)) != len(hours) for name in columns):
            raise ValueError("every forecast column must have one value per hour")

    def conditions_at(self, at: datetime) -> Conditions | None:
        """Conditions at the instant ``at``; ``None`` (Unknown) outside the series or when a
        Risk Factor value is missing or NaN.

        Accumulated values come from the hour containing ``at`` (the stamp at or after it);
        instantaneous values are interpolated between the two bracketing stamps.
        """
        offset_h = (at - self.hours_utc[0]) / HOUR
        if not 0 <= offset_h <= len(self.hours_utc) - 1:
            return None
        before = math.floor(offset_h)
        containing = math.ceil(offset_h)
        fraction = offset_h - before

        def between(column: tuple[float | None, ...]) -> float | None:
            a, b = column[before], column[containing]
            if a is None or b is None:
                return None
            return a + (b - a) * fraction

        wind = between(self.wind_mph)
        if wind is not None:
            # Far finer than the forecast's 0.1 mph, coarse enough to drop float noise that
            # would put a wind landing exactly on a band edge a hair under it.
            wind = round(wind, WIND_DECIMALS)
        rain = self.rain_in_per_h[containing]
        snow = self.snow_in_per_h[containing]
        if wind is None or rain is None or snow is None:
            return None
        if math.isnan(wind) or math.isnan(rain) or math.isnan(snow):
            return None  # not a number is no forecast: Unknown, never Low
        return Conditions(
            wind_mph=wind,
            gust_mph=self.gust_mph[containing],
            rain_in_per_h=rain,
            snow_in_per_h=snow,
            temperature_f=between(self.temperature_f),
            weather_code=self.weather_code[containing],
        )
