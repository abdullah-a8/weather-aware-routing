"""A Route as the routing provider gives it, and distance/time lookups along it."""

from bisect import bisect_left
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import accumulate, pairwise

from domain.geo import LatLng, haversine_mi


@dataclass(frozen=True, slots=True)
class ProfilePoint:
    """A cumulative (road distance, drive time) pair from the start of a Route."""

    distance_mi: float
    drive_s: float


@dataclass(frozen=True, slots=True)
class Route:
    """One candidate path from Origin to Destination.

    ``drive_profile`` maps road distance to Drive Time, typically one point per routing span.
    It starts at (0, 0); both columns never decrease. Its distances may be measured slightly
    differently from the polyline (e.g. the routing API's own road length): they are stretched
    onto the polyline's length, so the last point always lands on the Destination.
    """

    id: str
    label: str
    is_detour: bool
    polyline: tuple[LatLng, ...]
    drive_profile: tuple[ProfilePoint, ...]

    def __post_init__(self) -> None:
        if len(self.polyline) < 2:
            raise ValueError("route polyline needs at least two points")
        profile = self.drive_profile
        if len(profile) < 2 or profile[0] != ProfilePoint(0.0, 0.0):
            raise ValueError("route drive profile must start at (0, 0) and have an end point")
        for before, after in pairwise(profile):
            if after.distance_mi < before.distance_mi or after.drive_s < before.drive_s:
                raise ValueError("route drive profile must never decrease")
        if profile[-1].distance_mi <= 0:
            raise ValueError("route drive profile must cover some distance")


def _interpolate(xs: Sequence[float], ys: Sequence[float], x: float) -> float:
    """Piecewise-linear y at x, clamped to the ends; on a flat run of xs, the first y wins."""
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = bisect_left(xs, x)
    x0, x1, y0, y1 = xs[i - 1], xs[i], ys[i - 1], ys[i]
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0)


class RouteGeometry:
    """Precomputed distance and time lookups along one Route."""

    __slots__ = ("_drive_s", "_polyline", "_profile_mi", "_vertex_mi", "length_mi", "total_drive_s")

    def __init__(self, route: Route) -> None:
        self._polyline = route.polyline
        segments = (haversine_mi(a, b) for a, b in pairwise(route.polyline))
        self._vertex_mi = (0.0, *accumulate(segments))
        self.length_mi = self._vertex_mi[-1]
        if self.length_mi <= 0:
            raise ValueError("route polyline has zero length")
        stretch = self.length_mi / route.drive_profile[-1].distance_mi
        self._profile_mi = tuple(p.distance_mi * stretch for p in route.drive_profile)
        self._drive_s = tuple(p.drive_s for p in route.drive_profile)
        self.total_drive_s = self._drive_s[-1]

    def point_at(self, mile: float) -> LatLng:
        """Position ``mile`` miles along the polyline, clamped to its ends."""
        polyline = self._polyline
        if mile <= 0:
            return polyline[0]
        if mile >= self.length_mi:
            return polyline[-1]
        i = bisect_left(self._vertex_mi, mile)
        start_mi, end_mi = self._vertex_mi[i - 1], self._vertex_mi[i]
        fraction = (mile - start_mi) / (end_mi - start_mi)
        a, b = polyline[i - 1], polyline[i]
        return LatLng(a.lat + (b.lat - a.lat) * fraction, a.lng + (b.lng - a.lng) * fraction)

    def drive_s_at(self, mile: float) -> float:
        """Drive Time from the Origin to ``mile``."""
        return _interpolate(self._profile_mi, self._drive_s, mile)

    def mile_at_drive_s(self, drive_s: float) -> float:
        """Mile reached after ``drive_s`` seconds of driving (the first such mile)."""
        return _interpolate(self._drive_s, self._profile_mi, drive_s)
