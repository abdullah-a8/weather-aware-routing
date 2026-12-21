"""The caching ForecastProvider: Postgres-backed by 0.25° cell, fresh for an hour (ADR 0006)."""

import asyncio
import gc
from collections.abc import Callable, Sequence
from datetime import UTC, datetime, timedelta

import pytest
import respx

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.ports import ForecastProvider
from plans.services.forecast_cache import CachingForecastProvider
from plans.tests.upstream import mock_open_meteo
from plans.wiring import live_plan_providers
from providers.errors import ProviderRateLimitedError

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


def _cache(inner: ForecastProvider, clock: Clock | None = None) -> CachingForecastProvider:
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


async def test_every_series_says_when_it_was_fetched_cached_or_not() -> None:
    inner = RecordingProvider()
    clock = Clock(NOW)
    [fetched] = await _cache(inner, clock).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    clock.now = NOW + timedelta(minutes=30)

    [cached, new] = await _cache(inner, clock).hourly_forecasts(
        [RAWLINS, LARAMIE], start_utc=START, end_utc=END
    )

    assert fetched is not None
    assert cached is not None
    assert new is not None
    assert (fetched.fetched_at, cached.fetched_at, new.fetched_at) == (
        NOW,
        NOW,
        NOW + timedelta(minutes=30),
    )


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


class GatedProvider(RecordingProvider):
    """A ``RecordingProvider`` whose answers wait until ``release`` is set."""

    def __init__(self) -> None:
        super().__init__()
        self.entered = asyncio.Event()
        self.release = asyncio.Event()

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        self.entered.set()
        await self.release.wait()
        return await super().hourly_forecasts(locations, start_utc=start_utc, end_utc=end_utc)


async def test_concurrent_cold_requests_for_the_same_cells_fetch_them_once() -> None:
    inner = GatedProvider()
    first = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS, LARAMIE], start_utc=START, end_utc=END)
    )
    await inner.entered.wait()  # the first request is fetching ...
    second = asyncio.create_task(
        _cache(inner).hourly_forecasts([LARAMIE, RAWLINS], start_utc=START, end_utc=END)
    )
    await asyncio.sleep(0.2)  # ... and the second has had ample time to miss the cache too
    inner.release.set()

    results = await asyncio.gather(first, second)

    assert inner.calls == [[RAWLINS, LARAMIE]]
    assert results[0] == [_series(41.75), _series(41.25)]
    assert results[1] == [_series(41.25), _series(41.75)]


async def test_a_concurrent_request_for_other_cells_fetches_only_those() -> None:
    inner = GatedProvider()
    first = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    )
    await inner.entered.wait()
    second = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS, LARAMIE], start_utc=START, end_utc=END)
    )
    await asyncio.sleep(0.2)
    inner.release.set()

    results = await asyncio.gather(first, second)

    assert inner.calls == [[RAWLINS], [LARAMIE]]
    assert results[1] == [_series(41.75), _series(41.25)]


class CellGatedProvider(RecordingProvider):
    """A ``RecordingProvider`` that holds back answers for ``gated`` locations until
    ``release`` is set; other locations are answered at once."""

    def __init__(self, gated: frozenset[LatLng]) -> None:
        super().__init__()
        self.gated = gated
        self.entered = asyncio.Event()
        self.release = asyncio.Event()

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        if self.gated.intersection(locations):
            self.entered.set()
            await self.release.wait()
        return await super().hourly_forecasts(locations, start_utc=start_utc, end_utc=end_utc)


async def test_a_request_for_other_cells_never_waits_for_a_fetch_in_progress() -> None:
    inner = CellGatedProvider(gated=frozenset({RAWLINS}))
    slow = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    )
    await inner.entered.wait()  # RAWLINS is being fetched and will not finish yet

    other = await asyncio.wait_for(
        _cache(inner).hourly_forecasts([LARAMIE], start_utc=START, end_utc=END), timeout=2
    )

    assert other == [_series(41.25)]
    assert not slow.done()
    inner.release.set()
    assert await slow == [_series(41.75)]
    assert inner.calls == [[LARAMIE], [RAWLINS]]


async def test_a_request_sharing_a_cell_in_progress_fetches_only_its_other_cells() -> None:
    inner = CellGatedProvider(gated=frozenset({RAWLINS}))
    first = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    )
    await inner.entered.wait()
    second = asyncio.create_task(
        _cache(inner).hourly_forecasts([LARAMIE, RAWLINS], start_utc=START, end_utc=END)
    )
    for _ in range(50):  # LARAMIE is fetched at once while RAWLINS is still held back
        if [LARAMIE] in inner.calls:
            break
        await asyncio.sleep(0.01)
    assert inner.calls == [[LARAMIE]]
    assert not second.done()  # it still needs RAWLINS from the first request's fetch

    inner.release.set()

    assert await second == [_series(41.25), _series(41.75)]
    assert await first == [_series(41.75)]
    assert inner.calls == [[LARAMIE], [RAWLINS]]  # RAWLINS was fetched once, for both


class FailingOnceProvider(GatedProvider):
    """A ``GatedProvider`` whose first answer is ``None`` (a failed fetch) for every location."""

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        answer = await super().hourly_forecasts(locations, start_utc=start_utc, end_utc=end_utc)
        return [None] * len(locations) if len(self.calls) == 1 else answer


async def test_a_cell_the_shared_fetch_failed_to_get_is_fetched_by_the_waiting_request() -> None:
    inner = FailingOnceProvider()
    first = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    )
    await inner.entered.wait()
    second = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    )
    await asyncio.sleep(0.05)
    inner.release.set()

    assert await first == [None]
    assert await second == [_series(41.75)]
    assert inner.calls == [[RAWLINS], [RAWLINS]]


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


def _served_until(last: datetime) -> Callable[[datetime, datetime], tuple[datetime, datetime]]:
    """A provider's servable window that stops at ``last`` (its forecast horizon)."""
    return lambda start, end: (start, min(end, last))


async def test_a_series_ending_at_the_horizon_covers_a_window_reaching_past_it() -> None:
    inner = RecordingProvider()  # its series ends at END
    cache = CachingForecastProvider(inner, now=Clock(NOW), servable=_served_until(END))
    await cache.hourly_forecasts([RAWLINS], start_utc=START, end_utc=END + timedelta(hours=5))

    forecasts = await cache.hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END + timedelta(hours=5)
    )

    assert len(inner.calls) == 1
    assert forecasts == [_series(41.75)]


async def test_a_series_short_of_the_horizon_is_still_refetched() -> None:
    inner = RecordingProvider()  # its series ends at END, an hour short of what is served
    cache = CachingForecastProvider(
        inner, now=Clock(NOW), servable=_served_until(END + timedelta(hours=1))
    )
    await cache.hourly_forecasts([RAWLINS], start_utc=START, end_utc=END + timedelta(hours=5))

    await cache.hourly_forecasts([RAWLINS], start_utc=START, end_utc=END + timedelta(hours=5))

    assert len(inner.calls) == 2


async def test_live_forecasts_past_the_horizon_are_fetched_once_while_fresh(
    offline: respx.MockRouter,
) -> None:
    open_meteo = mock_open_meteo(offline)
    today = datetime.now(UTC)
    window = {"start_utc": today + timedelta(days=14), "end_utc": today + timedelta(days=18)}

    for _ in range(2):
        [forecast] = await live_plan_providers().forecasts.hourly_forecasts([RAWLINS], **window)
        assert forecast is not None

    assert open_meteo.call_count == 1


class WeatherProvider:
    """Answers every location with the same series of ``wind_mph``."""

    def __init__(self, wind_mph: float) -> None:
        self.wind_mph = wind_mph
        self.calls = 0

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        self.calls += 1
        return [_series(self.wind_mph) for _ in locations]


async def test_an_older_fetch_finishing_last_never_overwrites_a_newer_one() -> None:
    # Two workers miss the same cell: the one that fetched at NOW + 1 min stores first, then
    # the one that fetched at NOW (older weather) finishes and tries to store too.
    newer, older = WeatherProvider(40.0), WeatherProvider(10.0)
    await CachingForecastProvider(newer, now=Clock(NOW + timedelta(minutes=1))).hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END
    )
    late = await CachingForecastProvider(older, now=Clock(NOW)).hourly_forecasts(
        [RAWLINS],
        start_utc=START,
        end_utc=END + timedelta(hours=1),  # not covered: it fetches
    )
    reader = WeatherProvider(0.0)

    cached = await CachingForecastProvider(
        reader, now=Clock(NOW + timedelta(minutes=2))
    ).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)

    assert older.calls == 1
    assert late == [_series(10.0)]  # the late caller still gets what it fetched
    assert reader.calls == 0
    assert cached == [_series(40.0)]


async def test_a_newer_fetch_replaces_an_older_one() -> None:
    await CachingForecastProvider(WeatherProvider(10.0), now=Clock(NOW)).hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END
    )
    later = NOW + timedelta(minutes=90)
    await CachingForecastProvider(WeatherProvider(40.0), now=Clock(later)).hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END
    )

    cached = await CachingForecastProvider(WeatherProvider(0.0), now=Clock(later)).hourly_forecasts(
        [RAWLINS], start_utc=START, end_utc=END
    )

    assert cached == [_series(40.0)]


class WindowProvider:
    """Answers each location with a series covering exactly the requested window; the first
    call waits until ``release`` is set, and ``error`` (if set) is raised instead of answering."""

    def __init__(self, error: Exception | None = None) -> None:
        self.calls: list[tuple[list[LatLng], datetime, datetime]] = []
        self.entered = asyncio.Event()
        self.release = asyncio.Event()
        self._error = error

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        self.calls.append((list(locations), start_utc, end_utc))
        self.entered.set()
        await self.release.wait()
        if self._error is not None:
            raise self._error
        hours = int((end_utc - start_utc) / timedelta(hours=1)) + 1
        return [_series(p.lat, start=start_utc, hours=hours) for p in locations]


async def test_requests_outgrowing_a_shared_fetch_extend_it_once_between_them() -> None:
    inner = WindowProvider()
    short = asyncio.create_task(
        _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
    )
    await inner.entered.wait()  # a short window is being fetched ...
    long_end = START + timedelta(hours=48)
    longs = [
        asyncio.create_task(
            _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=long_end)
        )
        for _ in range(2)
    ]
    await asyncio.sleep(0.05)  # ... and two 48 h requests for the same cell wait on it
    inner.release.set()

    results = await asyncio.gather(short, *longs)

    assert [(start, end) for _, start, end in inner.calls] == [(START, END), (START, long_end)]
    assert results[1] == results[2]
    first_result = results[1][0]
    assert first_result is not None
    assert first_result.hours_utc[-1] == long_end


async def test_a_fetch_failing_after_its_only_requester_was_cancelled_reports_nothing() -> None:
    loop = asyncio.get_running_loop()
    reported: list[dict[str, object]] = []
    loop.set_exception_handler(lambda _, context: reported.append(context))
    try:
        inner = WindowProvider(
            error=ProviderRateLimitedError("Open-Meteo", "throttled", retry_after_s=60)
        )
        request = asyncio.create_task(
            _cache(inner).hourly_forecasts([RAWLINS], start_utc=START, end_utc=END)
        )
        await inner.entered.wait()
        request.cancel()
        with pytest.raises(asyncio.CancelledError):
            await request
        inner.release.set()  # the shielded fetch goes on, and fails upstream
        for _ in range(20):
            await asyncio.sleep(0)
        del request
        gc.collect()
    finally:
        loop.set_exception_handler(None)

    assert [c["message"] for c in reported] == []
