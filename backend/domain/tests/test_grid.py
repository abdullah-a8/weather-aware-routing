import time
from itertools import pairwise

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from domain.geo import LatLng, haversine_mi
from domain.grid import (
    CORRIDOR_MAX_STEP_DEG,
    CORRIDOR_STEP_DEG,
    FORECAST_STEP_DEG,
    GridCell,
    corridor_cells,
    snap,
    thinned_corridor_cells,
)


@pytest.mark.parametrize(
    ("point", "centre"),
    [
        (LatLng(40.1, -100.1), LatLng(40.0, -100.0)),
        (LatLng(40.13, -99.87), LatLng(40.25, -99.75)),
        (LatLng(40.1249, -100.1249), LatLng(40.0, -100.0)),
        (LatLng(40.125, -100.125), LatLng(40.25, -100.0)),  # halves go up (north and east)
    ],
)
def test_forecast_points_snap_to_the_nearest_quarter_degree_node(
    point: LatLng, centre: LatLng
) -> None:
    assert snap(point, FORECAST_STEP_DEG).centre == centre


def test_cell_ids_are_stable_and_shared_within_a_cell() -> None:
    cell = snap(LatLng(40.1, -100.1), FORECAST_STEP_DEG)

    assert cell.id == "0.25:160:-400"
    assert snap(LatLng(39.9, -99.9), FORECAST_STEP_DEG).id == cell.id
    assert snap(LatLng(39.87, -99.9), FORECAST_STEP_DEG).id != cell.id


def test_the_corridor_holds_half_degree_nodes_within_30_miles_of_the_route() -> None:
    route = (LatLng(40.0, -100.0), LatLng(41.0, -100.0), LatLng(42.0, -100.0))

    centres = {cell.centre for cell in corridor_cells([route])}

    assert LatLng(40.0, -100.0) in centres  # on the route
    assert LatLng(41.0, -100.5) in centres  # ~26 mi west
    assert LatLng(41.0, -99.5) in centres  # ~26 mi east
    assert LatLng(41.0, -101.0) not in centres  # ~52 mi west
    assert LatLng(42.5, -100.0) not in centres  # ~35 mi past the Destination
    assert LatLng(39.5, -100.0) not in centres  # ~35 mi before the Origin


def test_the_corridor_covers_every_route_once() -> None:
    north = (LatLng(40.0, -100.0), LatLng(42.0, -100.0))
    east = (LatLng(40.0, -100.0), LatLng(40.0, -97.0))

    cells = corridor_cells([north, east])

    assert len(cells) == len(set(cells))
    centres = {cell.centre for cell in cells}
    assert LatLng(42.0, -100.0) in centres
    assert LatLng(40.0, -97.0) in centres


_us_point = st.builds(
    LatLng,
    st.floats(min_value=35, max_value=40, allow_nan=False),
    st.floats(min_value=-105, max_value=-98, allow_nan=False),
)


def _dense(polyline: list[LatLng], step_mi: float = 1.0) -> list[LatLng]:
    """Brute-force oracle: the polyline subdivided into ~1 mi steps."""
    points = [polyline[0]]
    for a, b in pairwise(polyline):
        n = max(1, int(haversine_mi(a, b) / step_mi))
        points += [
            LatLng(a.lat + (b.lat - a.lat) * k / n, a.lng + (b.lng - a.lng) * k / n)
            for k in range(1, n + 1)
        ]
    return points


@settings(max_examples=20, deadline=None)
@given(st.lists(_us_point, min_size=2, max_size=4))
def test_corridor_nodes_are_near_the_route_and_near_nodes_are_not_missed(
    polyline: list[LatLng],
) -> None:
    dense = _dense(polyline)
    cells = set(corridor_cells([polyline]))

    def distance_to_route(node: LatLng) -> float:
        return min(haversine_mi(node, p) for p in dense)

    for cell in cells:
        assert distance_to_route(cell.centre) <= 30.6  # 30 mi plus the oracle's own half-step
    for vertex in polyline:
        nearest = snap(vertex, CORRIDOR_STEP_DEG)
        if distance_to_route(nearest.centre) <= 29.0:
            assert nearest in cells


def test_three_long_routes_with_dense_polylines_grid_quickly() -> None:
    # Three ~1,500 mi routes with a vertex every ~0.15 mi, like a decoded routing polyline.
    routes = [
        [LatLng(33.0 + i * 0.0015, -118.0 + i * 0.0021 + offset) for i in range(10_000)]
        for offset in (0.0, 0.5, 1.0)
    ]

    started = time.perf_counter()
    cells = corridor_cells(routes)
    elapsed = time.perf_counter() - started

    assert len(cells) > 100
    assert elapsed < 1.0


def test_a_coarse_corridor_still_has_a_node_beside_every_stretch_of_route() -> None:
    # Along 40.5°N the 1° nodes at 40°N and 41°N are ~35 mi away, beyond the 30 mi band.
    route = (LatLng(40.5, -100.2), LatLng(40.5, -95.2))

    cells = corridor_cells([route], step_deg=1.0)

    assert {c.centre for c in cells} >= {LatLng(41.0, -100.0), LatLng(41.0, -95.0)}
    assert all(c.step_deg == 1.0 for c in cells)


def test_the_corridor_thins_to_the_finest_half_degree_multiple_that_fits() -> None:
    route = (LatLng(40.0, -100.0), LatLng(40.0, -90.0))
    half = corridor_cells([route])
    whole = corridor_cells([route], step_deg=1.0)

    assert thinned_corridor_cells([route], fits=lambda cells: True) == half
    assert thinned_corridor_cells([route], fits=lambda cells: len(cells) < len(half)) == whole
    coarsest = thinned_corridor_cells([route], fits=lambda cells: False)
    assert coarsest
    assert {c.step_deg for c in coarsest} == {CORRIDOR_MAX_STEP_DEG}


def test_cells_come_back_in_a_stable_order() -> None:
    route = (LatLng(40.0, -100.0), LatLng(41.0, -99.0))

    cells = corridor_cells([route])

    assert list(cells) == sorted(cells, key=lambda c: (c.lat_index, c.lng_index))
    assert all(isinstance(c, GridCell) for c in cells)
