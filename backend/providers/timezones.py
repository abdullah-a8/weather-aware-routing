"""IANA time zone at a point, looked up offline (deterministic, no network)."""

import threading
from functools import cache

from timezonefinder import TimezoneFinder

from domain.geo import LatLng


@cache
def _finder() -> TimezoneFinder:
    return TimezoneFinder()  # loads its boundary data once (~0.3 s)


# The finder reads its boundary file with seeks on one shared handle: one lookup at a time.
_lock = threading.Lock()


def time_zone_at(point: LatLng) -> str:
    """The IANA zone name ("America/Denver") at ``point``; at sea, its nautical Etc/ zone.

    Safe to call from several threads (Plans are built in worker threads)."""
    with _lock:
        return _finder().timezone_at(lat=point.lat, lng=point.lng) or "UTC"
