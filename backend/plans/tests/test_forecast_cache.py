"""The caching ForecastProvider: Postgres-backed by 0.25° cell, fresh for an hour (ADR 0006)."""

import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

import pytest

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from plans.services.forecast_cache import CachingForecastProvider

pytestmark = pytest.mark.django_db(transaction=True)

START = datetime(2026, 12, 22, 15, 0, tzinfo=UTC)
END = START + timedelta(hours=2)
NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
# Cell centres on the 0.25° grid, and points inside those cells.
ARLINGTON = LatLng(41.5, -106.25)
NEAR_ARLINGTON = LatLng(41.56, -106.3)
RAWLINS = LatLng(41.75, -107.25)
LARAMIE = LatLng(41.25, -105.5)


def _series(wind_mph: float, start: datetime = START, hours: int = 3) -> HourlyForecast:
    return HourlyForecast(
        hours_utc=tuple(start + timedelta(hours=h) for h in range(hours)),
        wind_mph=(wind_mph,) * hours,
        gust_mph=(wind_mph + 10.5,) * hours,
        rain_in_per_h=(0.012,) * hours,
        snow_in_per_h=(0.0,) * hours,
        temperature_f=(28.4,) * (hours - 1) + (None,),
        weather_code=(3,) * hours,
    )


class RecordingProvider:
    """Answers each cell centre with a series whose wind encodes the latitude; records calls."""

    def __init__(self, *, failing: frozenset[LatLng] = frozenset()) -> None:
        self.calls: list[list[LatLng]] = []
        self._failing = failing

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        self.calls.append(list(locations))
        await asyncio.sleep(0)
        return [None if p in self._failing else _series(p.lat) for p in locations]


class Clock:
    def __init__(self, now: datetime) -> None:
        self.now = now

    def __call__(self) -> datetime:
        return self.now


def _cache(inner: RecordingProvider, clock: Clock | None = None) -> CachingForecastProvider:
    return CachingForecastProvider(inner, now=clock or Clock(NOW))


async def test_a_miss_fetches_cell_centres_in_one_call_and_keeps_the_callers_order() -> None:
    inner = RecordingProvider()

    forecasts = await _cache(inner).hourly_forecasts(
        [RAWLINS, NEAR_ARLINGTON, LARAMIE], start_utc=START, end_utc=END
    )

    assert inner.calls == [[RAWLINS, ARLINGTON, LARAMIE]]
    assert forecasts == [_series(41.75), _series(41.5), _series(41.25)]


async def test_points_in_the_same_cell_share_one_upstream_location() -> None:
    inner = RecordingProvider()

    forecasts = await _cache(inner).hourly_forecasts(
        [ARLINGTON, NEAR_ARLINGTON], start_utc=START, end_utc=END
    )

    assert inner.calls == [[ARLINGTON]]
    assert forecasts[0] == forecasts[1] == _series(41.5)


async def test_a_second_request_within_the_hour_is_served_from_the_database() -> None:
    inner = RecordingProvider()
    clock = Clock(NOW)
    await _cache(inner, clock).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    clock.now = NOW + timedelta(minutes=59)

    forecasts = await _cache(inner, clock).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)

    assert len(inner.calls) == 1
    assert forecasts == [_series(41.75)]  # the full series survives the round trip


async def test_a_partial_hit_fetches_only_the_missing_cells() -> None:
    inner = RecordingProvider()
    await _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)

    forecasts = await _cache(inner).hourly_forecasts(
        [LARAMIE, RAWLINS], start_utc=START, end_utc=END
    )

    assert inner.calls == [[RAWLINS], [LARAMIE]]
    assert forecasts == [_series(41.25), _series(41.75)]


async def test_an_entry_older_than_an_hour_is_stale_and_refetched() -> None:
    inner = RecordingProvider()
    clock = Clock(NOW)
    await _cache(inner, clock).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    clock.now = NOW + timedelta(minutes=61)

    await _cache(inner, clock).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)

    assert inner.calls == [[RAWLINS], [RAWLINS]]


async def test_an_entry_not_covering_the_requested_window_is_refetched() -> None:
    inner = RecordingProvider()
    await _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)

    await _cache(inner).hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END + timedelta(hours=1)
    )
    await _cache(inner).hourly_forecasts(
        [RAWLINS], start_utc=START + timedelta(hours=1), end_utc=END
    )

    assert inner.calls == [[RAWLINS], [RAWLINS]]  # the wider second fetch covers the third


async def test_a_failed_cell_is_unknown_and_not_cached() -> None:
    inner = RecordingProvider(failing=frozenset({LARAMIE}))

    first = await _cache(inner).hourly_forecasts([LARAMIE, RAWLINS], start_utc=START, end_utc=END)
    await _cache(RecordingProvider()).hourly_forecasts([LARAMIE], start_utc=START, end_utc=END)

    assert first == [None, _series(41.75)]
    assert inner.calls == [[LARAMIE, RAWLINS]]


async def test_everything_cached_makes_no_upstream_call() -> None:
    inner = RecordingProvider()
    await _cache(inner).hourly_forecasts([RAWLINS, LARAMIE], start_utc=START, end_utc=END)

    await _cache(inner).hourly_forecasts([LARAMIE, RAWLINS], start_utc=START, end_utc=END)

    assert len(inner.calls) == 1


async def test_no_locations_make_no_call() -> None:
    inner = RecordingProvider()

    assert await _cache(inner).hourly_forecasts([], start_utc=START, end_utc=END) == []
    assert inner.calls == []


async def test_concurrent_duplicate_fetches_are_harmless() -> None:
    inner = RecordingProvider()

    results = await asyncio.gather(
        _cache(inner).hourly_forecasts([RAWLINS, LARAMIE], start_utc=START, end_utc=END),
        _cache(inner).hourly_forecasts([LARAMIE, RAWLINS], start_utc=START, end_utc=END),
    )

    assert results[0] == [_series(41.75), _series(41.25)]
    assert results[1] == [_series(41.25), _series(41.75)]
    after = RecordingProvider()
    await _cache(after).hourly_forecasts([RAWLINS, LARAMIE], start_utc=START, end_utc=END)
    assert after.calls == []


async def test_coverage_is_judged_on_the_hours_returned_not_the_window_asked_for() -> None:
    # The upstream series stops at END (e.g. the forecast horizon), short of the asked END + 5 h.
    inner = RecordingProvider()
    await _cache(inner).hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END + timedelta(hours=5)
    )

    await _cache(inner).hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END + timedelta(hours=5)
    )
    await _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)

    assert inner.calls == [[RAWLINS], [RAWLINS]]  # the short series never counts as covering
