"""Rounding payload values without changing how they read once displayed.

Levels are decided on unrounded values, so a shown value must read in the same band: 34.96 mph
is Moderate, and rounded to 0.1 it would read 35.0, which is High. Such a value keeps the
extra digits that show which side of the edge it is on. Miles likewise keep the digits that
read the same once the UI rounds them to a tenth or a whole mile: 0.049 mi is a sliver
("<0.1 mi"), which rounded to 0.05 would read "0.1 mi".
"""

import math
from collections.abc import Callable

from domain.recommendation import has_miles
from domain.risk import RiskLevel, classify_rain, classify_snow, classify_wind

type Classifier = Callable[[float], RiskLevel]
_EXTRA_DIGITS = 4


def _wind_band(mph: float) -> RiskLevel:
    """The band of the speed alone: the Load Rules raise levels, they do not move edges."""
    return classify_wind(mph, load_weight_lb=0)


def round_in_band(value: float | None, digits: int, classify: Classifier) -> float | None:
    """``value`` rounded to ``digits`` decimals, or to the fewest more (up to four) that keep
    it in the band ``classify`` puts it in; unrounded if even that does not."""
    if value is None or not math.isfinite(value):
        return value
    band = classify(value)
    for places in range(digits, digits + _EXTRA_DIGITS + 1):
        rounded = round(value, places)
        if classify(rounded) is band:
            return rounded
    return value


def wind_value(mph: float | None, digits: int) -> float | None:
    return round_in_band(mph, digits, _wind_band)


def rain_value(in_per_h: float | None, digits: int) -> float | None:
    return round_in_band(in_per_h, digits, classify_rain)


def snow_value(in_per_h: float | None, digits: int) -> float | None:
    return round_in_band(in_per_h, digits, classify_snow)


def _mile_reading(miles: float) -> tuple[bool, int, int]:
    """Whether there are any miles, and the tenths and whole miles they show as (halves up,
    as the UI rounds)."""
    return has_miles(miles), math.floor(miles * 10 + 0.5), math.floor(miles + 0.5)


def miles_value(miles: float) -> float:
    """``miles`` to 0.01, or to the fewest more decimals (up to four) that read the same once
    displayed; unrounded if even that does not."""
    reading = _mile_reading(miles)
    for places in range(2, 2 + _EXTRA_DIGITS + 1):
        rounded = round(miles, places)
        if _mile_reading(rounded) == reading:
            return rounded
    return miles
