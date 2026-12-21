"""Turning HERE routes into a polyline, a drive profile in road miles and the roads they use."""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from domain.geo import LatLng
from domain.route import ProfilePoint, Route, RouteGeometry
from providers.here.polyline import decode_polyline
from providers.here.schema import HereRoute, Section, Span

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


def _stitch(sections: Sequence[Section]) -> tuple[tuple[LatLng, ...], tuple[ProfilePoint, ...]]:
    """One polyline from the sections' polylines (dropping repeated junction points) and one
    cumulative drive profile from their spans, each span end pinned to its polyline vertex."""
    points: list[LatLng] = []
    profile = [ProfilePoint(0.0, 0.0, vertex=0)]
    distance_m = drive_s = 0.0
    for section in sections:
        polyline = decode_polyline(section.polyline)
        skip = 1 if points and polyline and points[-1] == polyline[0] else 0
        first_vertex = len(points) - skip  # global index of the section's point 0
        points.extend(polyline[skip:])
        span_ends = [*(span.offset for span in section.spans[1:]), len(polyline) - 1]
        for span, end in zip(section.spans, span_ends, strict=True):
            distance_m += span.length
            drive_s += span.duration
            profile.append(ProfilePoint(distance_m / M_PER_MI, drive_s, first_vertex + end))
    return tuple(points), tuple(profile)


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


def _check_routable(polyline: tuple[LatLng, ...], profile: tuple[ProfilePoint, ...]) -> None:
    """Raise ``ValueError`` unless these make a domain Route that can be measured along."""
    RouteGeometry(Route(id="", label="", is_detour=False, polyline=polyline, drive_profile=profile))


def parse_route(route: HereRoute) -> ParsedRoute:
    """Stitch a HERE route's sections into one polyline and one cumulative drive profile.

    Raises ``ValueError`` if the result would not be a valid domain Route (no sections, a span
    beyond its polyline, no road length...).
    """
    polyline, profile = _stitch(route.sections)
    _check_routable(polyline, profile)
    return ParsedRoute(
        polyline=polyline,
        drive_profile=profile,
        roads=_roads(span for section in route.sections for span in section.spans),
    )
