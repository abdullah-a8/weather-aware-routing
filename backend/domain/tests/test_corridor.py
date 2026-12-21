from datetime import UTC, datetime, timedelta

import pytest

from domain.corridor import corridor_frames
from domain.forecast import HourlyForecast
from domain.risk import RiskLevel

T0 = datetime(2026, 1, 10, 0, 0, tzinfo=UTC)


def _forecast(wind_mph: tuple[float, ...]) -> HourlyForecast:
    n = len(wind_mph)
    return HourlyForecast(
        hours_utc=tuple(T0 + timedelta(hours=i) for i in range(n)),
        wind_mph=wind_mph,
        gust_mph=(None,) * n,
        rain_in_per_h=(0.0,) * n,
        snow_in_per_h=(0.0,) * n,
        temperature_f=(None,) * n,
        weather_code=(None,) * n,
    )


def test_there_is_one_frame_per_forecast_hour_from_0_to_48() -> None:
    frames = corridor_frames(_forecast((10.0,) * 60), departure_utc=T0, load_weight_lb=0)

    assert [f.forecast_hour for f in frames] == list(range(49))


def test_each_frame_is_classified_for_the_plans_load() -> None:
    forecast = _forecast((10.0, 40.0, 50.0))

    light = corridor_frames(forecast, departure_utc=T0, load_weight_lb=20_000)
    heavy = corridor_frames(forecast, departure_utc=T0, load_weight_lb=45_000)

    assert [f.level for f in light[:3]] == [RiskLevel.LOW, RiskLevel.HIGH, RiskLevel.SEVERE]
    assert [f.level for f in heavy[:3]] == [RiskLevel.LOW, RiskLevel.SEVERE, RiskLevel.NO_TRAVEL]


def test_frames_are_taken_at_departure_plus_whole_hours() -> None:
    frames = corridor_frames(
        _forecast((10.0, 20.0, 30.0)), departure_utc=T0 + timedelta(minutes=30), load_weight_lb=0
    )

    assert frames[0].conditions is not None
    assert frames[0].conditions.wind_mph == pytest.approx(15.0)
    assert frames[1].conditions is not None
    assert frames[1].conditions.wind_mph == pytest.approx(25.0)


def test_hours_beyond_the_forecast_or_without_one_are_unknown() -> None:
    short = corridor_frames(_forecast((10.0, 10.0)), departure_utc=T0, load_weight_lb=0)
    missing = corridor_frames(None, departure_utc=T0, load_weight_lb=0)

    assert [f.level for f in short[:3]] == [RiskLevel.LOW, RiskLevel.LOW, None]
    assert short[2].conditions is None
    assert all(f.level is None and f.conditions is None for f in missing)
