"""Keeping one Plan's forecast locations within a budget (ADR 0006).

Checkpoint cells come first; the Corridor gets the locations left. When a budget runs out,
what is kept is spread along the Routes rather than cut off at one end.
"""

from collections import deque
from collections.abc import Collection, Iterable, Sequence

from domain.geo import LatLng
from domain.grid import CORRIDOR_STEPS_DEG, FORECAST_STEP_DEG, GridCell, corridor_cells_along, snap


def _spread_order[T](items: Sequence[T]) -> list[T]:
    """``items`` reordered so that every prefix is spread along them: both ends, then the
    middle, then the middles of each half, and so on."""
    n = len(items)
    if n <= 2:
        return list(items)
    order = [0, n - 1]
    spans = deque([(0, n - 1)])
    while spans:
        lo, hi = spans.popleft()
        if hi - lo >= 2:
            mid = (lo + hi) // 2
            order.append(mid)
            spans.extend(((lo, mid), (mid, hi)))
    return [items[i] for i in order]


def checkpoint_cells_within(
    routes: Sequence[Sequence[GridCell]], *, budget: int
) -> tuple[GridCell, ...]:
    """At most ``budget`` distinct cells of the Routes' Checkpoints (each Route's cells in
    order along it): all of them if they fit, else taken in turn from each Route, each
    Route's spread evenly along it."""
    if budget <= 0:
        return ()
    orders = [_spread_order(list(dict.fromkeys(cells))) for cells in routes]
    chosen: dict[GridCell, None] = {}
    for rank in range(max(map(len, orders), default=0)):
        for order in (o for o in orders if rank < len(o)):
            chosen.setdefault(order[rank])
            if len(chosen) == budget:
                return tuple(chosen)
    return tuple(chosen)


def _location(cell: GridCell) -> GridCell:
    """The forecast cell a Corridor grid point is fetched as."""
    return snap(cell.centre, FORECAST_STEP_DEG)


def corridor_within(
    polylines: Iterable[Sequence[LatLng]], *, fetched: Collection[GridCell], slots: int
) -> tuple[GridCell, ...]:
    """The Corridor on the finest grid whose cells need at most ``slots`` forecast locations
    beyond the ``fetched`` ones, sorted. If even the coarsest grid needs more, its cells
    already ``fetched`` plus ``slots`` others spread along the Routes."""
    lines = [tuple(polyline) for polyline in polylines]
    cells: tuple[GridCell, ...] = ()
    new: list[GridCell] = []
    for step_deg in CORRIDOR_STEPS_DEG:
        cells = corridor_cells_along(lines, step_deg=step_deg)
        new = list(dict.fromkeys(_location(c) for c in cells if _location(c) not in fetched))
        if len(new) <= slots:
            return tuple(sorted(cells))
    kept = set(_spread_order(new)[: max(slots, 0)])
    return tuple(sorted(c for c in cells if _location(c) in fetched or _location(c) in kept))
