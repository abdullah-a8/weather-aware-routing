"""Weather conditions at one place and moment, as read from a forecast."""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Conditions:
    """Forecast weather at a Checkpoint's ETA.

    The three Risk Factors are always present; gusts, temperature and the WMO weather code
    are for display only and may be missing.
    """

    wind_mph: float
    gust_mph: float | None
    rain_in_per_h: float
    snow_in_per_h: float
    temperature_f: float | None
    weather_code: int | None
