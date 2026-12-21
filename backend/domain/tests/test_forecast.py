from datetime import UTC, datetime, timedelta

import pytest

from domain.forecast import HourlyForecast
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


@pytest.mark.parametrize(
    "column", ["wind_mph", "rain_in_per_h", "snow_in_per_h"], ids=["wind", "rain", "snow"]
)
def test_a_nan_risk_factor_value_is_unknown_not_low(column: str) -> None:
    forecast = _forecast(**{column: (float("nan"),) * 3})

    assert forecast.conditions_at(T0 + timedelta(hours=1)) is None
