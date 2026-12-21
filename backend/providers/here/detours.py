"""Pure decisions behind Detour Routes (ADR 0005): where to aim them and which to keep."""

import math
from collections import defaultdict
from collections.abc import Iterable, Iterator, Sequence
from itertools import pairwise

from domain.geo import EARTH_RADIUS_MI, LatLng, haversine_mi
from providers.here.parsing import ParsedRoute

OFFSET_FRACTIONS = (0.15, 0.30)  # of the straight-line trip length
MIN_OFFSET_MI = 10.0
MAX_OFFSET_MI = 150.0
NEAR_MI = 2.0  # a sample this close to another route counts as shared road
DUPLICATE_OVERLAP = 0.8  # routes sharing at least this much road are near-duplicates
MAX_SLOWDOWN = 1.6  # detours over 60 % slower than the fastest route are absurd
_SAMPLE_SPACING_MI = 1.0
_BUCKET_DEG = 0.1  # spatial hash cell; wider than NEAR_MI everywhere in the US
_MI_PER_DEG = math.radians(EARTH_RADIUS_MI)


def _samples(polyline: Sequence[LatLng], spacing_mi: float = _SAMPLE_SPACING_MI) -> list[LatLng]:
    """Points every ``spacing_mi`` along the polyline, plus its last point."""
    points = [polyline[0]]
    carried_mi = 0.0
    for a, b in pairwise(polyline):
        segment_mi = haversine_mi(a, b)
        at_mi = spacing_mi - carried_mi
        while at_mi <= segment_mi:
            f = at_mi / segment_mi
            points.append(LatLng(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f))
            at_mi += spacing_mi
        carried_mi = segment_mi - (at_mi - spacing_mi)
    points.append(polyline[-1])
    return points


def _midpoint(polyline: Sequence[LatLng]) -> LatLng:
    """The point halfway along the polyline's length."""
    lengths = [haversine_mi(a, b) for a, b in pairwise(polyline)]
    remaining = sum(lengths) / 2
    for (a, b), length in zip(pairwise(polyline), lengths, strict=True):
        if remaining <= length and length > 0:
            f = remaining / length
            return LatLng(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f)
        remaining -= length
    return polyline[-1]


def detour_waypoints(polyline: Sequence[LatLng]) -> tuple[LatLng, ...]:
    """Points to route through: either side of the route's midpoint, perpendicular to the
    Origin-Destination line, at offsets scaled to the trip; closest first, left before right.
    """
    origin, destination, middle = polyline[0], polyline[-1], _midpoint(polyline)
    cos_lat = math.cos(math.radians(middle.lat))
    east_mi = (destination.lng - origin.lng) * cos_lat * _MI_PER_DEG
    north_mi = (destination.lat - origin.lat) * _MI_PER_DEG
    chord_mi = math.hypot(east_mi, north_mi)
    left_east, left_north = -north_mi / chord_mi, east_mi / chord_mi
    offsets = dict.fromkeys(
        min(max(f * haversine_mi(origin, destination), MIN_OFFSET_MI), MAX_OFFSET_MI)
        for f in OFFSET_FRACTIONS
    )
    return tuple(
        LatLng(
            middle.lat + side * offset * left_north / _MI_PER_DEG,
            middle.lng + side * offset * left_east / (_MI_PER_DEG * cos_lat),
        )
        for offset in offsets
        for side in (1, -1)
    )


class _Proximity:
    """Answers "how far is the nearest sample of this route?" for nearby points quickly."""

    def __init__(self, polyline: Sequence[LatLng]) -> None:
        self._buckets: defaultdict[tuple[int, int], list[LatLng]] = defaultdict(list)
        for point in _samples(polyline):
            self._buckets[self._key(point)].append(point)

    @staticmethod
    def _key(point: LatLng) -> tuple[int, int]:
        return math.floor(point.lat / _BUCKET_DEG), math.floor(point.lng / _BUCKET_DEG)

    def _near(self, point: LatLng) -> Iterator[LatLng]:
        lat_key, lng_key = self._key(point)
        for d_lat in (-1, 0, 1):
            for d_lng in (-1, 0, 1):
                yield from self._buckets.get((lat_key + d_lat, lng_key + d_lng), ())

    def is_near(self, point: LatLng) -> bool:
        return any(haversine_mi(point, s) <= NEAR_MI for s in self._near(point))


def overlap(route: Sequence[LatLng], other: Sequence[LatLng]) -> float:
    """Share of ``route``'s length lying within ``NEAR_MI`` of ``other``, from 0 to 1."""
    proximity = _Proximity(other)
    samples = _samples(route)
    return sum(proximity.is_near(p) for p in samples) / len(samples)


def select_distinct(
    routes: Iterable[ParsedRoute],
    *,
    accepted: Sequence[ParsedRoute] = (),
    limit: int,
    max_slowdown: float | None = None,
) -> list[ParsedRoute]:
    """Up to ``limit`` of ``routes``, in order, that are not near-duplicates of an accepted or
    earlier kept route; with ``max_slowdown`` (for Detour Routes), also none whose Drive Time
    exceeds that multiple of the fastest of them all.
    """
    candidates = list(routes)
    fastest_s = min(r.drive_s for r in (*accepted, *candidates))
    kept: list[ParsedRoute] = []
    for route in candidates:
        if len(kept) == limit:
            break
        if max_slowdown is not None and route.drive_s > max_slowdown * fastest_s:
            continue
        if all(overlap(route.polyline, o.polyline) < DUPLICATE_OVERLAP for o in (*accepted, *kept)):
            kept.append(route)
    return kept


def farthest_point(route: Sequence[LatLng], main: Sequence[LatLng]) -> LatLng:
    """The sample of ``route`` farthest from any sample of ``main``: where a detour goes."""
    main_samples = _samples(main, spacing_mi=5.0)
    return max(_samples(route), key=lambda p: min(haversine_mi(p, m) for m in main_samples))
