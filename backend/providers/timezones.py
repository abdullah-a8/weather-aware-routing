"""IANA time zone at a point, looked up offline (deterministic, no network)."""

from functools import cache

from timezonefinder import TimezoneFinder

from domain.geo import LatLng


@cache
def _finder() -> TimezoneFinder:
    return TimezoneFinder()  # loads its boundary data once (~0.3 s)


def time_zone_at(point: LatLng) -> str:
    """The IANA zone name ("America/Denver") at ``point``; at sea, its nautical Etc/ zone."""
    return _finder().timezone_at(lat=point.lat, lng=point.lng) or "UTC"
