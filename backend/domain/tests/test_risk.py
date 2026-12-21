from collections.abc import Callable

import pytest
from hypothesis import given
from hypothesis import strategies as st

from domain.risk import (
    RiskAssessment,
    RiskFactor,
    RiskLevel,
    assess,
    classify_rain,
    classify_snow,
    classify_wind,
)
from domain.weather import Conditions


@pytest.mark.parametrize(
    ("wind_mph", "expected"),
    [
        (0.0, RiskLevel.LOW),
        (24.99, RiskLevel.LOW),
        (25.0, RiskLevel.MODERATE),
        (34.99, RiskLevel.MODERATE),
        (35.0, RiskLevel.HIGH),
        (44.99, RiskLevel.HIGH),
        (45.0, RiskLevel.SEVERE),
        (54.99, RiskLevel.SEVERE),
        (55.0, RiskLevel.NO_TRAVEL),
        (120.0, RiskLevel.NO_TRAVEL),
    ],
)
def test_empty_truck_wind_follows_the_spec_bands(wind_mph: float, expected: RiskLevel) -> None:
    assert classify_wind(wind_mph, load_weight_lb=0) is expected


@pytest.mark.parametrize(
    ("rain_in_per_h", "expected"),
    [
        (0.0, RiskLevel.LOW),
        (0.0999, RiskLevel.LOW),
        (0.10, RiskLevel.MODERATE),
        (0.2499, RiskLevel.MODERATE),
        (0.25, RiskLevel.HIGH),
        (0.4999, RiskLevel.HIGH),
        (0.50, RiskLevel.SEVERE),
        (1.00, RiskLevel.SEVERE),
        (1.0001, RiskLevel.NO_TRAVEL),
        (4.0, RiskLevel.NO_TRAVEL),
    ],
)
def test_rain_follows_the_spec_bands_with_exactly_one_inch_severe(
    rain_in_per_h: float, expected: RiskLevel
) -> None:
    assert classify_rain(rain_in_per_h) is expected


@pytest.mark.parametrize(
    ("snow_in_per_h", "expected"),
    [
        (0.0, RiskLevel.LOW),
        (0.499, RiskLevel.LOW),
        (0.5, RiskLevel.MODERATE),
        (0.999, RiskLevel.MODERATE),
        (1.0, RiskLevel.HIGH),
        (1.999, RiskLevel.HIGH),
        (2.0, RiskLevel.SEVERE),
        (3.0, RiskLevel.SEVERE),
        (3.0001, RiskLevel.NO_TRAVEL),
        (8.0, RiskLevel.NO_TRAVEL),
    ],
)
def test_snow_follows_the_spec_bands_with_exactly_three_inches_severe(
    snow_in_per_h: float, expected: RiskLevel
) -> None:
    assert classify_snow(snow_in_per_h) is expected


@pytest.mark.parametrize(
    ("wind_mph", "load_weight_lb", "expected"),
    [
        # 45-54 mph: over 30,000 lb is No Travel; exactly 30,000 lb is not.
        (45.0, 30_000, RiskLevel.SEVERE),
        (45.0, 30_001, RiskLevel.NO_TRAVEL),
        (54.99, 30_000, RiskLevel.SEVERE),
        (54.99, 30_001, RiskLevel.NO_TRAVEL),
        (44.99, 30_001, RiskLevel.HIGH),
        # 35-44 mph: over 40,000 lb is Severe; exactly 40,000 lb is not.
        (35.0, 40_000, RiskLevel.HIGH),
        (35.0, 40_001, RiskLevel.SEVERE),
        (44.99, 40_000, RiskLevel.HIGH),
        (44.99, 40_001, RiskLevel.SEVERE),
        (34.99, 40_001, RiskLevel.MODERATE),
        (34.99, 80_000, RiskLevel.MODERATE),
        # >=55 mph is No Travel for any load, including none.
        (55.0, 0, RiskLevel.NO_TRAVEL),
        (55.0, 45_000, RiskLevel.NO_TRAVEL),
    ],
)
def test_load_rules_raise_the_wind_level_for_heavy_loads(
    wind_mph: float, load_weight_lb: int, expected: RiskLevel
) -> None:
    assert classify_wind(wind_mph, load_weight_lb=load_weight_lb) is expected


def _conditions(
    wind_mph: float = 0.0, rain_in_per_h: float = 0.0, snow_in_per_h: float = 0.0
) -> Conditions:
    return Conditions(
        wind_mph=wind_mph,
        gust_mph=None,
        rain_in_per_h=rain_in_per_h,
        snow_in_per_h=snow_in_per_h,
        temperature_f=None,
        weather_code=None,
    )


def test_checkpoint_level_is_the_worst_factor_and_names_it() -> None:
    assessment = assess(
        _conditions(wind_mph=30, rain_in_per_h=0.3, snow_in_per_h=0.6), load_weight_lb=0
    )

    assert assessment == RiskAssessment(
        wind=RiskLevel.MODERATE,
        rain=RiskLevel.HIGH,
        snow=RiskLevel.MODERATE,
        level=RiskLevel.HIGH,
        governing_factor=RiskFactor.RAIN,
    )


def test_governing_factor_is_wind_after_load_rules_raise_it() -> None:
    assessment = assess(_conditions(wind_mph=40, rain_in_per_h=0.6), load_weight_lb=45_000)

    assert assessment is not None
    assert assessment.wind is RiskLevel.SEVERE
    assert assessment.level is RiskLevel.SEVERE
    assert assessment.governing_factor is RiskFactor.WIND


@pytest.mark.parametrize(
    ("conditions", "expected"),
    [
        (_conditions(wind_mph=30, rain_in_per_h=0.1, snow_in_per_h=0.5), RiskFactor.WIND),
        (_conditions(rain_in_per_h=0.6, snow_in_per_h=2.5), RiskFactor.SNOW),
        (_conditions(wind_mph=46, rain_in_per_h=0.6), RiskFactor.WIND),
        (_conditions(), RiskFactor.WIND),
    ],
)
def test_ties_are_broken_wind_then_snow_then_rain(
    conditions: Conditions, expected: RiskFactor
) -> None:
    assessment = assess(conditions, load_weight_lb=0)

    assert assessment is not None
    assert assessment.governing_factor is expected


def test_no_forecast_is_unknown_not_low() -> None:
    assert assess(None, load_weight_lb=0) is None


_weather = st.floats(min_value=0, max_value=200, allow_nan=False)
_rate = st.floats(min_value=0, max_value=10, allow_nan=False)
_load = st.integers(min_value=0, max_value=80_000)


@given(wind=_weather, rain=_rate, snow=_rate, load=_load, extra=_rate, extra_load=_load)
def test_more_load_or_worse_weather_never_lowers_the_level(
    *, wind: float, rain: float, snow: float, load: int, extra: float, extra_load: int
) -> None:
    base = assess(_conditions(wind, rain, snow), load_weight_lb=load)
    worse = [
        assess(_conditions(wind + extra, rain, snow), load_weight_lb=load),
        assess(_conditions(wind, rain + extra, snow), load_weight_lb=load),
        assess(_conditions(wind, rain, snow + extra), load_weight_lb=load),
        assess(_conditions(wind, rain, snow), load_weight_lb=load + extra_load),
    ]

    assert base is not None
    for assessment in worse:
        assert assessment is not None
        assert assessment.level >= base.level


def _classify_empty_truck_wind(wind_mph: float) -> RiskLevel:
    return classify_wind(wind_mph, load_weight_lb=0)


@pytest.mark.parametrize(
    "classify",
    [_classify_empty_truck_wind, classify_rain, classify_snow],
    ids=["wind", "rain", "snow"],
)
def test_classifying_nan_is_an_error_never_low(classify: Callable[[float], RiskLevel]) -> None:
    with pytest.raises(ValueError, match="not a number"):
        classify(float("nan"))
