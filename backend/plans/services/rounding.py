"""Rounding Risk Factor values for display without moving them across a Risk Level edge.

Levels are decided on unrounded values, so a shown value must read in the same band: 34.96 mph
is Moderate, and rounded to 0.1 it would read 35.0, which is High. Such a value keeps the
extra digits that show which side of the edge it is on.
"""

import math
from collections.abc import Callable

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
