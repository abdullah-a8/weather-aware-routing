from datetime import UTC, datetime, timedelta

import pytest

from domain.forecast import HourlyForecast
from domain.risk import RiskLevel, assess
from domain.weather import Conditions

T0 = datetime(2026, 1, 10, 0, 0, tzinfo=UTC)
HOURS = (T0, T0 + timedelta(hours=1), T0 + timedelta(hours=2))


def _forecast(**overrides: tuple[float | None, ...]) -> HourlyForecast:
    columns: dict[str, tuple[float | None, ...]] = {
        "wind_mph": (10.0, 20.0, 40.0),
        "gust_mph": (15.0, 30.0, 55.0),
        "rain_in_per_h": (0.0, 0.2, 0.6),
        "snow_in_per_h": (0.0, 0.0, 1.5),
        "temperature_f": (30.0, 34.0, 32.0),
    } | overrides
    return HourlyForecast(
        hours_utc=HOURS,
        wind_mph=columns["wind_mph"],
        gust_mph=columns["gust_mph"],
        rain_in_per_h=columns["rain_in_per_h"],
        snow_in_per_h=columns["snow_in_per_h"],
        temperature_f=columns["temperature_f"],
        weather_code=(0, 61, 73),
    )


def test_on_an_hour_stamp_every_value_is_that_hours() -> None:
    assert _forecast().conditions_at(T0 + timedelta(hours=1)) == Conditions(
        wind_mph=20.0,
        gust_mph=30.0,
        rain_in_per_h=0.2,
        snow_in_per_h=0.0,
        temperature_f=34.0,
        weather_code=61,
    )


def test_between_hours_wind_is_interpolated_and_accumulations_use_the_containing_hour() -> None:
    # 01:15 lies in the hour ending 02:00, whose rain/snow/gust/code sum the preceding hour.
    assert _forecast().conditions_at(T0 + timedelta(hours=1, minutes=15)) == Conditions(
        wind_mph=25.0,
        gust_mph=55.0,
        rain_in_per_h=0.6,
        snow_in_per_h=1.5,
        temperature_f=33.5,
        weather_code=73,
    )


@pytest.mark.parametrize(
    "at",
    [T0 - timedelta(minutes=1), T0 + timedelta(hours=2, seconds=1)],
    ids=["before the series", "after the series"],
)
def test_outside_the_series_is_unknown(at: datetime) -> None:
    assert _forecast().conditions_at(at) is None


def test_the_first_and_last_stamps_are_inside_the_series() -> None:
    forecast = _forecast()

    assert forecast.conditions_at(T0) is not None
    assert forecast.conditions_at(HOURS[-1]) is not None


@pytest.mark.parametrize(
    "column",
    ["wind_mph", "rain_in_per_h", "snow_in_per_h"],
)
def test_a_missing_risk_factor_value_is_unknown(column: str) -> None:
    forecast = _forecast(**{column: (10.0, None, None)})

    assert forecast.conditions_at(T0 + timedelta(minutes=30)) is None


def test_missing_display_values_leave_only_those_values_empty() -> None:
    forecast = _forecast(gust_mph=(None, None, None), temperature_f=(None, None, None))

    conditions = forecast.conditions_at(T0 + timedelta(minutes=30))

    assert conditions is not None
    assert conditions.gust_mph is None
    assert conditions.temperature_f is None
    assert conditions.wind_mph == 15.0


def test_columns_of_different_lengths_are_rejected() -> None:
    with pytest.raises(ValueError, match="column"):
        _forecast(wind_mph=(1.0, 2.0))


@pytest.mark.parametrize(
    "hours",
    [
        (T0, T0 + timedelta(hours=2), T0 + timedelta(hours=3)),
        (T0.replace(tzinfo=None), T0.replace(tzinfo=None) + timedelta(hours=1)),
        (),
    ],
    ids=["gap", "naive", "empty"],
)
def test_hours_must_be_consecutive_utc_stamps(hours: tuple[datetime, ...]) -> None:
    n = len(hours)
    with pytest.raises(ValueError, match="hours"):
        HourlyForecast(
            hours_utc=hours,
            wind_mph=(1.0,) * n,
            gust_mph=(1.0,) * n,
            rain_in_per_h=(0.0,) * n,
            snow_in_per_h=(0.0,) * n,
            temperature_f=(0.0,) * n,
            weather_code=(0,) * n,
        )


def _wind_series(start: datetime, wind_mph: tuple[float, ...]) -> HourlyForecast:
    n = len(wind_mph)
    return HourlyForecast(
        hours_utc=tuple(start + timedelta(hours=i) for i in range(n)),
        wind_mph=wind_mph,
        gust_mph=(None,) * n,
        rain_in_per_h=(0.0,) * n,
        snow_in_per_h=(0.0,) * n,
        temperature_f=(None,) * n,
        weather_code=(None,) * n,
    )


@pytest.mark.parametrize(
    ("before_mph", "after_mph", "minutes", "expected_mph"),
    [
        (20.5, 25.9, 50, 25.0),  # 20.5 + 5.4 * 50/60
        (31.0, 35.8, 50, 35.0),  # 31.0 + 4.8 * 50/60
        (41.0, 45.8, 50, 45.0),
        (51.0, 55.8, 50, 55.0),
    ],
    ids=["25 mph", "35 mph", "45 mph", "55 mph"],
)
def test_interpolated_wind_exactly_on_a_band_edge_is_that_edge_not_a_hair_under(
    before_mph: float, after_mph: float, minutes: int, expected_mph: float
) -> None:
    # Four hours into the series, the float offset carries noise that put these a hair under.
    forecast = _wind_series(T0, (0.0, 0.0, 0.0, 0.0, before_mph, after_mph))

    conditions = forecast.conditions_at(T0 + timedelta(hours=4, minutes=minutes))

    assert conditions is not None
    assert conditions.wind_mph == expected_mph


def test_recorded_wyoming_wind_between_42_9_and_46_5_mph_at_12_35_is_45_mph() -> None:
    # Wyoming Scenario, cell 0.25:160:-422: the series starts 2026-03-12T13:00Z, and hours 23
    # and 24 (12:00 and 13:00 on 03-13) give 42.9 and 46.5 mph; 42.9 + 3.6 * 35/60 = 45.0.
    start = datetime(2026, 3, 12, 13, 0, tzinfo=UTC)
    forecast = _wind_series(start, (0.0,) * 23 + (42.9, 46.5))

    conditions = forecast.conditions_at(datetime(2026, 3, 13, 12, 35, tzinfo=UTC))

    assert conditions is not None
    assert conditions.wind_mph == 45.0
    assessment = assess(conditions, load_weight_lb=45_000)
    assert assessment is not None
    assert assessment.wind == RiskLevel.NO_TRAVEL  # 45-54 mph with a Load over 30,000 lb


@pytest.mark.parametrize(
    "column", ["wind_mph", "rain_in_per_h", "snow_in_per_h"], ids=["wind", "rain", "snow"]
)
def test_a_nan_risk_factor_value_is_unknown_not_low(column: str) -> None:
    forecast = _forecast(**{column: (float("nan"),) * 3})

    assert forecast.conditions_at(T0 + timedelta(hours=1)) is None
