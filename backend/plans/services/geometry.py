"""Douglas-Peucker simplification, so long Route polylines stay small in the Plan payload."""

import math
from collections.abc import Sequence

from domain.geo import LatLng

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


def simplify(points: Sequence[LatLng], *, tolerance_m: float) -> tuple[LatLng, ...]:
    """The points Douglas-Peucker keeps: both ends, and every point farther than
    ``tolerance_m`` from the chord of the stretch it lies in (iterative, any length)."""
    if len(points) < 3:
        return tuple(points)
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
    return tuple(p for p, kept in zip(points, keep, strict=True) if kept)
