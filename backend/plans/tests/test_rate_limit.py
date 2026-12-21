"""Fixed-window per-client rate limits counted atomically in Postgres."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest

from plans.services.rate_limit import Limit, RateLimitedError, hit

pytestmark = pytest.mark.django_db(transaction=True)

PER_MINUTE = Limit("plans-minute", max_hits=2, window_s=60)
PER_DAY = Limit("plans-day", max_hits=3, window_s=86_400)
# 20 s into a minute and 12:00:20 into a UTC day.
NOW = datetime(2026, 12, 21, 12, 0, 20, tzinfo=UTC)


async def _retry_after(client: str, *limits: Limit, now: datetime = NOW) -> int:
    with pytest.raises(RateLimitedError) as caught:
        await hit(client, limits, now=now)
    return caught.value.retry_after_s


async def test_hits_up_to_the_limit_are_allowed() -> None:
    await hit("203.0.113.7", [PER_MINUTE], now=NOW)
    await hit("203.0.113.7", [PER_MINUTE], now=NOW)


async def test_the_hit_over_the_limit_waits_for_the_window_to_end() -> None:
    await hit("203.0.113.7", [PER_MINUTE], now=NOW)
    await hit("203.0.113.7", [PER_MINUTE], now=NOW)

    assert await _retry_after("203.0.113.7", PER_MINUTE) == 40


async def test_a_new_window_starts_counting_again() -> None:
    for _ in range(2):
        await hit("203.0.113.7", [PER_MINUTE], now=NOW)

    await hit("203.0.113.7", [PER_MINUTE], now=NOW + timedelta(seconds=40))


async def test_clients_are_counted_separately() -> None:
    for _ in range(2):
        await hit("203.0.113.7", [PER_MINUTE], now=NOW)

    await hit("198.51.100.4", [PER_MINUTE], now=NOW)


async def test_the_daily_limit_holds_across_minutes() -> None:
    limits = [PER_MINUTE, PER_DAY]
    await hit("203.0.113.7", limits, now=NOW)
    await hit("203.0.113.7", limits, now=NOW)
    await hit("203.0.113.7", limits, now=NOW + timedelta(minutes=1))

    retry = await _retry_after("203.0.113.7", *limits, now=NOW + timedelta(minutes=2))

    assert retry == 12 * 3600 - 2 * 60 - 20  # until midnight UTC


async def test_a_partial_second_rounds_the_wait_up() -> None:
    for _ in range(2):
        await hit("203.0.113.7", [PER_MINUTE], now=NOW)

    later = NOW + timedelta(seconds=39, milliseconds=500)
    assert await _retry_after("203.0.113.7", PER_MINUTE, now=later) == 1


async def test_concurrent_hits_are_all_counted() -> None:
    limit = Limit("burst", max_hits=5, window_s=60)

    outcomes = await asyncio.gather(
        *(hit("203.0.113.7", [limit], now=NOW) for _ in range(8)), return_exceptions=True
    )

    assert sum(isinstance(o, RateLimitedError) for o in outcomes) == 3
