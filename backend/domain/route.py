"""A Route as the routing provider gives it, and distance/time lookups along it."""

from bisect import bisect_left
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import accumulate, pairwise
from math import isfinite

from domain.geo import LatLng, haversine_mi


@dataclass(frozen=True, slots=True)
class ProfilePoint:
    """A cumulative (road distance, drive time) pair from the start of a Route.

    ``vertex`` is the index of the polyline point the distance is measured at (where a routing
    span ends), or ``None`` when that is not known.
    """

    distance_mi: float
    drive_s: float
    vertex: int | None = None


@dataclass(frozen=True, slots=True)
class Route:
    """One candidate path from Origin to Destination.

    ``drive_profile`` maps road distance to Drive Time, typically one point per routing span.
    It starts at (0, 0); both columns never decrease. Its last distance is the Route's length:
    road miles, as the routing API measures them, not the polyline's straight-line length.
    Points with a ``vertex`` pin that road mile to a polyline point; between pins, road miles
    spread over the polyline in proportion to its segments' lengths. The ends are always
    pinned to the Origin and the Destination.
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
        if len(profile) < 2 or (profile[0].distance_mi, profile[0].drive_s) != (0.0, 0.0):
            raise ValueError("route drive profile must start at (0, 0) and have an end point")
        if not all(isfinite(p.distance_mi) and isfinite(p.drive_s) for p in profile):
            raise ValueError("route drive profile values must be finite")
        for before, after in pairwise(profile):
            if after.distance_mi < before.distance_mi or after.drive_s < before.drive_s:
                raise ValueError("route drive profile must never decrease")
        if profile[-1].distance_mi <= 0:
            raise ValueError("route drive profile must cover some distance")
        vertices = [p.vertex for p in profile if p.vertex is not None]
        if any(not 0 <= v < len(self.polyline) for v in vertices):
            raise ValueError("route drive profile vertex lies outside the polyline")
        if any(b < a for a, b in pairwise(vertices)):
            raise ValueError("route drive profile vertices must never decrease")


def _pins(route: Route) -> list[tuple[int, float]]:
    """(polyline vertex, road mile) pairs with strictly increasing vertices, from the Origin
    (0, 0) to the Destination (last vertex, length); of several pins on one interior vertex
    the last wins."""
    last = len(route.polyline) - 1
    interior = {
        p.vertex: p.distance_mi
        for p in route.drive_profile
        if p.vertex is not None and 0 < p.vertex < last
    }
    return [(0, 0.0), *sorted(interior.items()), (last, route.drive_profile[-1].distance_mi)]


def _vertex_miles(route: Route) -> tuple[float, ...]:
    """Road mile of every polyline vertex: between pins, each segment gets a share of the
    road miles proportional to its straight-line length (equal shares if they have none)."""
    segments = [haversine_mi(a, b) for a, b in pairwise(route.polyline)]
    if sum(segments) <= 0:
        raise ValueError("route polyline has zero length")
    miles = [0.0]
    for (v0, mi0), (v1, mi1) in pairwise(_pins(route)):
        stretch = segments[v0:v1]
        total = sum(stretch)
        shares = [s / total for s in stretch] if total > 0 else [1 / len(stretch)] * len(stretch)
        miles.extend(mi0 + (mi1 - mi0) * share for share in accumulate(shares))
        miles[-1] = mi1
    return tuple(miles)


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
    """Precomputed distance and time lookups along one Route, in road miles."""

    __slots__ = ("_drive_s", "_polyline", "_profile_mi", "_vertex_mi", "length_mi", "total_drive_s")

    def __init__(self, route: Route) -> None:
        self._polyline = route.polyline
        self._vertex_mi = _vertex_miles(route)
        self.length_mi = route.drive_profile[-1].distance_mi
        self._profile_mi = tuple(p.distance_mi for p in route.drive_profile)
        self._drive_s = tuple(p.drive_s for p in route.drive_profile)
        self.total_drive_s = self._drive_s[-1]

    def point_at(self, mile: float) -> LatLng:
        """Position ``mile`` road miles along the Route, clamped to its ends."""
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

    def position_at(self, mile: float) -> float:
        """Where ``mile`` road miles along lies on the polyline, as a fractional vertex index
        (2.5 is halfway from vertex 2 to vertex 3), clamped to its ends."""
        if mile <= 0:
            return 0.0
        last = len(self._polyline) - 1
        if mile >= self.length_mi:
            return float(last)
        i = bisect_left(self._vertex_mi, mile)
        start_mi, end_mi = self._vertex_mi[i - 1], self._vertex_mi[i]
        return i - 1 + (mile - start_mi) / (end_mi - start_mi)

    def drive_s_at(self, mile: float) -> float:
        """Drive Time from the Origin to ``mile``."""
        return _interpolate(self._profile_mi, self._drive_s, mile)

    def mile_at_drive_s(self, drive_s: float) -> float:
        """Mile reached after ``drive_s`` seconds of driving (the first such mile)."""
        return _interpolate(self._drive_s, self._profile_mi, drive_s)
