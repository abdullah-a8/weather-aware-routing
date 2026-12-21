"""Fixed global grids: forecast cells for Checkpoints (ADR 0006) and the Corridor's grid points."""

import math
from collections.abc import Callable, Iterable, Iterator, Sequence
from dataclasses import dataclass
from itertools import pairwise

from domain.geo import EARTH_RADIUS_MI, LatLng, haversine_mi

FORECAST_STEP_DEG = 0.25
CORRIDOR_STEP_DEG = 0.5
CORRIDOR_MAX_STEP_DEG = 2.0  # the coarsest a Corridor is thinned to (about 140 mi)
CORRIDOR_RADIUS_MI = 30.0
# Routes are probed this often for nearby grid points; a probe on the route stands for at most
# 1 mi of road either side.
_PROBE_SPACING_MI = 2.0
_MI_PER_DEG_LAT = math.radians(EARTH_RADIUS_MI)


@dataclass(frozen=True, slots=True, order=True)
class GridCell:
    """The cell around one node of a regular lat/lng grid with ``step_deg`` spacing."""

    step_deg: float
    lat_index: int
    lng_index: int

    @property
    def id(self) -> str:
        """Stable key, e.g. for caching a cell's forecast."""
        return f"{self.step_deg:g}:{self.lat_index}:{self.lng_index}"

    @property
    def centre(self) -> LatLng:
        return LatLng(self.lat_index * self.step_deg, self.lng_index * self.step_deg)


def _nearest_index(degrees: float, step_deg: float) -> int:
    return math.floor(degrees / step_deg + 0.5)  # halves round up, unlike round()


def snap(point: LatLng, step_deg: float) -> GridCell:
    """The grid cell whose node is nearest to ``point``."""
    return GridCell(
        step_deg, _nearest_index(point.lat, step_deg), _nearest_index(point.lng, step_deg)
    )


def _probes(polyline: Sequence[LatLng], spacing_mi: float) -> Iterator[LatLng]:
    """Points along the polyline every ``spacing_mi`` of path, plus both ends."""
    yield polyline[0]
    since_last_mi = 0.0
    for a, b in pairwise(polyline):
        segment_mi = haversine_mi(a, b)
        next_at_mi = spacing_mi - since_last_mi
        while next_at_mi <= segment_mi:
            f = next_at_mi / segment_mi
            yield LatLng(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f)
            next_at_mi += spacing_mi
        since_last_mi = segment_mi - (next_at_mi - spacing_mi)
    yield polyline[-1]


def _nodes_near(probe: LatLng, radius_mi: float, step_deg: float) -> Iterator[GridCell]:
    lat_reach = radius_mi / _MI_PER_DEG_LAT
    lng_reach = lat_reach / max(math.cos(math.radians(probe.lat)), 1e-6)
    for lat_index in range(
        math.ceil((probe.lat - lat_reach) / step_deg),
        math.floor((probe.lat + lat_reach) / step_deg) + 1,
    ):
        for lng_index in range(
            math.ceil((probe.lng - lng_reach) / step_deg),
            math.floor((probe.lng + lng_reach) / step_deg) + 1,
        ):
            yield GridCell(step_deg, lat_index, lng_index)


def corridor_cells(
    polylines: Iterable[Sequence[LatLng]],
    *,
    radius_mi: float = CORRIDOR_RADIUS_MI,
    step_deg: float = CORRIDOR_STEP_DEG,
) -> tuple[GridCell, ...]:
    """Grid cells whose node lies within ``radius_mi`` of any of the polylines, plus the node
    nearest each point along them (so a grid coarser than the band leaves no stretch without
    one), sorted.

    Each polyline is probed every couple of miles rather than vertex by vertex, so the cost
    grows with route length, not with how finely the routing API drew the line.
    """
    cells: set[GridCell] = set()
    for polyline in polylines:
        for probe in _probes(polyline, _PROBE_SPACING_MI):
            cells.add(snap(probe, step_deg))
            for cell in _nodes_near(probe, radius_mi, step_deg):
                if cell not in cells and haversine_mi(probe, cell.centre) <= radius_mi:
                    cells.add(cell)
    return tuple(sorted(cells))


def thinned_corridor_cells(
    polylines: Iterable[Sequence[LatLng]], *, fits: Callable[[Sequence[GridCell]], bool]
) -> tuple[GridCell, ...]:
    """The Corridor on the finest grid, in multiples of 0.5° up to 2°, whose cells ``fits``
    accepts; on the 2° grid if none is accepted. All cells share one ``step_deg``."""
    lines = [tuple(polyline) for polyline in polylines]
    steps = round(CORRIDOR_MAX_STEP_DEG / CORRIDOR_STEP_DEG)
    cells: tuple[GridCell, ...] = ()
    for multiple in range(1, steps + 1):
        cells = corridor_cells(lines, step_deg=multiple * CORRIDOR_STEP_DEG)
        if fits(cells):
            break
    return cells
