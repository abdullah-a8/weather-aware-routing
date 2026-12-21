"""Fixed-window per-client rate limits, counted atomically in Postgres.

Each hit increments the counter of the client's current window with one
``INSERT ... ON CONFLICT DO UPDATE ... RETURNING``, so concurrent requests (across workers)
never lose a count. Ended windows are purged as new ones open.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from asgiref.sync import sync_to_async
from django.db import connection

from plans.models import RateLimitCounter

_TABLE = RateLimitCounter._meta.db_table
_UPSERT = f"""
    INSERT INTO {_TABLE} (key, window_start, hits) VALUES (%s, %s, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET hits = {_TABLE}.hits + 1
    RETURNING hits
"""  # noqa: S608 - the table name is ours; values are bound parameters
PURGE_BATCH = 100
# Counters of a limit's ended windows (fixed windows: any before the current one), a bounded
# batch at a time.
_PURGE = f"""
    DELETE FROM {_TABLE} WHERE ctid = ANY(ARRAY(
        SELECT ctid FROM {_TABLE}
        WHERE starts_with(key, %s) AND window_start < %s
        LIMIT {PURGE_BATCH}
    ))
"""  # noqa: S608 - the table name and batch size are ours; values are bound parameters


@dataclass(frozen=True, slots=True)
class Limit:
    """At most ``max_hits`` per fixed window of ``window_s`` seconds (aligned to the epoch)."""

    name: str
    max_hits: int
    window_s: int


class RateLimitedError(Exception):
    """Over a limit; the client may retry after ``retry_after_s`` whole seconds."""

    def __init__(self, retry_after_s: int) -> None:
        super().__init__(f"rate limited; retry after {retry_after_s} s")
        self.retry_after_s = retry_after_s


def _window_start(now: datetime, window_s: int) -> datetime:
    epoch_s = now.timestamp()
    return datetime.fromtimestamp(epoch_s - epoch_s % window_s, UTC)


def _count(limit: Limit, client: str, window_start: datetime) -> int:
    """This hit's count in the window; a client's first hit in a window also clears up to
    ``PURGE_BATCH`` ended counters of the limit, so the table cannot grow without bound."""
    with connection.cursor() as cursor:
        cursor.execute(_UPSERT, [f"{limit.name}:{client}", window_start])
        (hits,) = cursor.fetchone() or (0,)  # RETURNING always yields the row
        if hits == 1:
            cursor.execute(_PURGE, [f"{limit.name}:", window_start])
    return int(hits)


async def hit(client: str, limits: Sequence[Limit], *, now: datetime) -> None:
    """Count one hit by ``client`` against each limit in turn; raise ``RateLimitedError`` at
    the first one exceeded (later limits are then not counted)."""
    for limit in limits:
        start = _window_start(now, limit.window_s)
        hits = await sync_to_async(_count)(limit, client, start)
        if hits > limit.max_hits:
            wait = start + timedelta(seconds=limit.window_s) - now
            raise RateLimitedError(max(1, math.ceil(wait.total_seconds())))
