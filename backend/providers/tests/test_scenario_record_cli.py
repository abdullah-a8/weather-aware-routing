from collections.abc import Sequence
from datetime import UTC, datetime

import pytest

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from providers.errors import ProviderRateLimitedError
from providers.scenarios import record
from providers.scenarios.record import CompleteForecasts, main

WHEN = datetime(2026, 3, 12, 14, tzinfo=UTC)
SERIES = HourlyForecast(
    hours_utc=(WHEN,),
    wind_mph=(10.0,),
    gust_mph=(None,),
    rain_in_per_h=(0.0,),
    snow_in_per_h=(0.0,),
    temperature_f=(None,),
    weather_code=(None,),
)


class _Flaky:
    """Throttles ``throttled`` times, then answers with ``answer``."""

    def __init__(self, throttled: int, answer: list[HourlyForecast | None]) -> None:
        self.calls = 0
        self._throttled = throttled
        self._answer = answer

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> Sequence[HourlyForecast | None]:
        self.calls += 1
        if self.calls <= self._throttled:
            raise ProviderRateLimitedError("Open-Meteo", "busy", retry_after_s=None)
        return self._answer


@pytest.fixture(autouse=True)
def _no_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(record, "RATE_LIMIT_PAUSE_S", 0.0)


async def test_recording_waits_out_throttling_and_then_records() -> None:
    inner = _Flaky(throttled=2, answer=[SERIES])

    series = await CompleteForecasts(inner).hourly_forecasts(
        [LatLng(41.75, -107.25)], start_utc=WHEN, end_utc=WHEN
    )

    assert list(series) == [SERIES]
    assert inner.calls == 3


async def test_recording_gives_up_after_three_throttled_attempts() -> None:
    with pytest.raises(ProviderRateLimitedError):
        await CompleteForecasts(_Flaky(throttled=3, answer=[SERIES])).hourly_forecasts(
            [LatLng(41.75, -107.25)], start_utc=WHEN, end_utc=WHEN
        )


async def test_recording_refuses_to_store_a_scenario_with_gaps() -> None:
    with pytest.raises(RuntimeError, match="1 of 2"):
        await CompleteForecasts(_Flaky(throttled=0, answer=[SERIES, None])).hourly_forecasts(
            [LatLng(41.75, -107.25), LatLng(42.0, -107.5)], start_utc=WHEN, end_utc=WHEN
        )


def test_an_unknown_scenario_is_refused() -> None:
    with pytest.raises(SystemExit, match="unknown scenarios: sunny-day"):
        main(["sunny-day"])


def test_recording_needs_the_here_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("HERE_API_KEY", raising=False)

    with pytest.raises(SystemExit, match="HERE_API_KEY"):
        main(["wyoming-high-wind"])
