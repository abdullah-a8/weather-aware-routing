"""Risk classification: Risk Levels per Risk Factor, Load Rules, and the Checkpoint assessment."""

import math
from dataclasses import dataclass
from enum import IntEnum, StrEnum

from domain.weather import Conditions


class RiskLevel(IntEnum):
    """Danger class of the weather, ordered from least to most dangerous; the value is its score."""

    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


class RiskFactor(StrEnum):
    """A weather measure classified on its own, declared in Governing Factor tie-break order."""

    WIND = "wind"
    SNOW = "snow"
    RAIN = "rain"


@dataclass(frozen=True, slots=True)
class RiskAssessment:
    """Per-factor Risk Levels at a Checkpoint, the worst of them, and the factor that set it."""

    wind: RiskLevel
    rain: RiskLevel
    snow: RiskLevel
    level: RiskLevel
    governing_factor: RiskFactor


def _checked(value: float) -> float:
    """NaN compares false against every edge and would fall through to Low: refuse it."""
    if math.isnan(value):
        raise ValueError("a Risk Factor value that is not a number cannot be classified")
    return value


def _band_below_no_travel(value: float, moderate: float, high: float, severe: float) -> RiskLevel:
    """Classify a value against lower-inclusive band edges, up to Severe."""
    if value >= severe:
        return RiskLevel.SEVERE
    if value >= high:
        return RiskLevel.HIGH
    if value >= moderate:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def classify_wind(wind_mph: float, *, load_weight_lb: int) -> RiskLevel:
    """Risk Level of a sustained wind speed for a truck carrying ``load_weight_lb``."""
    if _checked(wind_mph) >= 55.0:
        return RiskLevel.NO_TRAVEL
    level = _band_below_no_travel(wind_mph, 25.0, 35.0, 45.0)
    if level is RiskLevel.SEVERE and load_weight_lb > 30_000:
        return RiskLevel.NO_TRAVEL
    if level is RiskLevel.HIGH and load_weight_lb > 40_000:
        return RiskLevel.SEVERE
    return level


def classify_rain(rain_in_per_h: float) -> RiskLevel:
    """Risk Level of a rain rate; exactly 1.00 in/h is still Severe (the spec's ``>`` wins)."""
    if _checked(rain_in_per_h) > 1.0:
        return RiskLevel.NO_TRAVEL
    return _band_below_no_travel(rain_in_per_h, 0.10, 0.25, 0.50)


def classify_snow(snow_in_per_h: float) -> RiskLevel:
    """Risk Level of a snowfall rate; exactly 3.0 in/h is still Severe."""
    if _checked(snow_in_per_h) > 3.0:
        return RiskLevel.NO_TRAVEL
    return _band_below_no_travel(snow_in_per_h, 0.5, 1.0, 2.0)


def assess(conditions: Conditions | None, *, load_weight_lb: int) -> RiskAssessment | None:
    """Assess a Checkpoint's weather; ``None`` in or out means Unknown (never Low)."""
    if conditions is None:
        return None
    levels = {
        RiskFactor.WIND: classify_wind(conditions.wind_mph, load_weight_lb=load_weight_lb),
        RiskFactor.SNOW: classify_snow(conditions.snow_in_per_h),
        RiskFactor.RAIN: classify_rain(conditions.rain_in_per_h),
    }
    # max() keeps the first of equal maxima, so the dict order is the tie-break order.
    governing_factor = max(levels, key=lambda factor: levels[factor])
    return RiskAssessment(
        wind=levels[RiskFactor.WIND],
        rain=levels[RiskFactor.RAIN],
        snow=levels[RiskFactor.SNOW],
        level=levels[governing_factor],
        governing_factor=governing_factor,
    )
