"""Douglas-Peucker simplification, so long Route polylines stay small in the Plan payload."""

import math
from bisect import bisect_right
from collections.abc import Sequence
from itertools import accumulate, pairwise

from domain.geo import LatLng, haversine_mi

EARTH_RADIUS_M = 6_371_008.8
DEFAULT_TOLERANCE_M = 75.0  # well under a line's width at the zoom a whole route is seen

type _Xy = tuple[float, float]


def _projected(points: Sequence[LatLng]) -> list[_Xy]:
    """Metres on a plane tangent at the mean latitude: accurate enough for a few hundred
    kilometres of tolerance checks, which only compare small offsets."""
    mean_lat = math.radians(sum(p.lat for p in points) / len(points))
    x_scale = EARTH_RADIUS_M * math.cos(mean_lat)
    return [(math.radians(p.lng) * x_scale, math.radians(p.lat) * EARTH_RADIUS_M) for p in points]


def _offset_m(p: _Xy, a: _Xy, b: _Xy) -> float:
    """Distance from ``p`` to the segment ``a``-``b``."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length_sq = dx * dx + dy * dy
    t = 0.0 if length_sq == 0 else ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length_sq
    t = min(max(t, 0.0), 1.0)
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def _kept(points: Sequence[LatLng], tolerance_m: float) -> tuple[int, ...]:
    """Indices of the points Douglas-Peucker keeps: both ends, and every point farther than
    ``tolerance_m`` from the chord of the stretch it lies in (iterative, any length)."""
    if len(points) < 3:
        return tuple(range(len(points)))
    xy = _projected(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        if last - first < 2:
            continue
        offsets = ((_offset_m(xy[i], xy[first], xy[last]), i) for i in range(first + 1, last))
        farthest_m, index = max(offsets)
        if farthest_m > tolerance_m:
            keep[index] = True
            stack.extend(((first, index), (index, last)))
    return tuple(i for i, kept in enumerate(keep) if kept)


def simplify(points: Sequence[LatLng], *, tolerance_m: float) -> tuple[LatLng, ...]:
    """The points Douglas-Peucker keeps (see ``SimplifiedLine``)."""
    return tuple(points[i] for i in _kept(points, tolerance_m))


class SimplifiedLine:
    """A polyline simplified by Douglas-Peucker, and positions on it carried over from the
    full polyline.

    The full polyline's order is kept, so a position on a Route that doubles back stays on
    the pass it is on, which searching the drawn line for the nearest point could not tell.
    """

    __slots__ = ("_along_m", "_kept", "points")

    def __init__(self, points: Sequence[LatLng], *, tolerance_m: float) -> None:
        self._kept = _kept(points, tolerance_m)
        self.points = tuple(points[i] for i in self._kept)
        self._along_m = (0.0, *accumulate(haversine_mi(a, b) for a, b in pairwise(points)))

    def _along(self, position: float) -> float:
        i = min(math.floor(position), len(self._along_m) - 2)
        return self._along_m[i] + (position - i) * (self._along_m[i + 1] - self._along_m[i])

    def index_of(self, position: float) -> float:
        """A fractional vertex index of the full polyline (2.5 is halfway from vertex 2 to
        3) as one of the simplified line: between the kept vertices around it, in proportion
        to the distance along the full polyline."""
        kept = self._kept
        if len(kept) < 2:
            return 0.0
        j = min(max(bisect_right(kept, position) - 1, 0), len(kept) - 2)
        start, end = self._along(kept[j]), self._along(kept[j + 1])
        if end > start:
            fraction = (self._along(position) - start) / (end - start)
        else:
            fraction = (position - kept[j]) / (kept[j + 1] - kept[j])
        return j + min(max(fraction, 0.0), 1.0)
