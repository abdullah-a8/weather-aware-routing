"""Turning HERE routes into a polyline, a drive profile and the roads they use."""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass

from domain.geo import LatLng
from domain.route import ProfilePoint
from providers.here.polyline import decode_polyline
from providers.here.schema import HereRoute, Span

M_PER_MI = 1609.344
_DIRECTIONS = {"north": "N", "south": "S", "east": "E", "west": "W"}


@dataclass(frozen=True, slots=True)
class ParsedRoute:
    """A HERE route stitched across its sections, before it gets an id and a label.

    ``roads`` are route numbers (e.g. "I-80 W") ordered by how much of the route they cover.
    """

    polyline: tuple[LatLng, ...]
    drive_profile: tuple[ProfilePoint, ...]
    roads: tuple[str, ...]

    @property
    def drive_s(self) -> float:
        return self.drive_profile[-1].drive_s


def _stitch(polylines: Iterable[tuple[LatLng, ...]]) -> tuple[LatLng, ...]:
    """One polyline from consecutive ones, dropping repeated junction points."""
    points: list[LatLng] = []
    for polyline in polylines:
        start = 1 if points and polyline and points[-1] == polyline[0] else 0
        points.extend(polyline[start:])
    return tuple(points)


def _profile(spans: Iterable[Span]) -> tuple[ProfilePoint, ...]:
    points = [ProfilePoint(0.0, 0.0)]
    distance_m = drive_s = 0.0
    for span in spans:
        distance_m += span.length
        drive_s += span.duration
        points.append(ProfilePoint(distance_m / M_PER_MI, drive_s))
    return tuple(points)


def _roads(spans: Iterable[Span]) -> tuple[str, ...]:
    """Route numbers by covered length; each shown with its most-travelled direction."""
    by_number: defaultdict[str, float] = defaultdict(float)
    by_direction: defaultdict[tuple[str, str], float] = defaultdict(float)
    for span in spans:
        for number in span.route_numbers:
            by_number[number.value] += span.length
            if number.direction in _DIRECTIONS:
                by_direction[number.value, _DIRECTIONS[number.direction]] += span.length

    def shown(value: str) -> str:
        directions = [(m, d) for (v, d), m in by_direction.items() if v == value]
        return f"{value} {max(directions)[1]}" if directions else value

    return tuple(
        shown(value) for value in sorted(by_number, key=by_number.__getitem__, reverse=True)
    )


def parse_route(route: HereRoute) -> ParsedRoute:
    """Stitch a HERE route's sections into one polyline and one cumulative drive profile."""
    spans = [span for section in route.sections for span in section.spans]
    return ParsedRoute(
        polyline=_stitch(decode_polyline(section.polyline) for section in route.sections),
        drive_profile=_profile(spans),
        roads=_roads(spans),
    )
