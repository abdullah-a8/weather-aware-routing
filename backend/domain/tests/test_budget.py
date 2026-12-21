from domain.budget import checkpoint_cells_within, corridor_within
from domain.geo import LatLng
from domain.grid import (
    CORRIDOR_MAX_STEP_DEG,
    CORRIDOR_STEP_DEG,
    FORECAST_STEP_DEG,
    GridCell,
    corridor_cells,
    snap,
)


def _cells(*lng_indices: int) -> list[GridCell]:
    return [GridCell(FORECAST_STEP_DEG, 160, i) for i in lng_indices]


NINE = _cells(*range(9))


def test_checkpoint_cells_within_the_budget_are_all_kept() -> None:
    assert set(checkpoint_cells_within([NINE, NINE[:3]], budget=9)) == set(NINE)


def test_checkpoint_cells_over_the_budget_are_spread_evenly_from_both_ends() -> None:
    assert set(checkpoint_cells_within([NINE], budget=3)) == set(_cells(0, 4, 8))
    assert set(checkpoint_cells_within([NINE], budget=5)) == set(_cells(0, 2, 4, 6, 8))


def test_a_route_listing_a_cell_twice_spends_one_location_on_it() -> None:
    repeated = [*_cells(0, 0, 1, 2, 2), *_cells(3, 4)]

    assert set(checkpoint_cells_within([repeated], budget=3)) == set(_cells(0, 2, 4))


def test_every_route_gets_its_share_of_the_budget() -> None:
    north = [GridCell(FORECAST_STEP_DEG, 170, i) for i in range(9)]

    chosen = set(checkpoint_cells_within([NINE, north], budget=4))

    assert chosen == {NINE[0], NINE[8], north[0], north[8]}


def test_a_cell_two_routes_share_is_counted_once() -> None:
    shared_start = [NINE[0], *(GridCell(FORECAST_STEP_DEG, 170, i) for i in range(1, 9))]

    chosen = checkpoint_cells_within([NINE, shared_start], budget=3)

    assert set(chosen) == {NINE[0], NINE[8], shared_start[8]}


def test_choosing_checkpoint_cells_is_deterministic() -> None:
    routes = [NINE, list(reversed(NINE))]

    assert checkpoint_cells_within(routes, budget=4) == checkpoint_cells_within(routes, budget=4)


ROUTE = (LatLng(40.0, -100.0), LatLng(40.0, -80.0))  # ~1,050 mi east along 40°N


def _locations(cells: tuple[GridCell, ...]) -> set[GridCell]:
    return {snap(c.centre, FORECAST_STEP_DEG) for c in cells}


def test_a_corridor_that_fits_keeps_the_finest_grid() -> None:
    finest = corridor_cells([ROUTE])

    assert corridor_within([ROUTE], fetched=set(), slots=len(finest)) == finest


def test_a_corridor_over_the_slots_left_thins_to_a_coarser_grid_that_fits() -> None:
    finest = corridor_cells([ROUTE])

    cells = corridor_within([ROUTE], fetched=set(), slots=len(finest) - 1)

    assert len(cells) < len(finest)
    assert {c.step_deg for c in cells} == {cells[0].step_deg}
    assert cells[0].step_deg > CORRIDOR_STEP_DEG


def test_already_fetched_cells_cost_the_corridor_nothing() -> None:
    finest = corridor_cells([ROUTE])

    assert corridor_within([ROUTE], fetched=_locations(finest), slots=0) == finest


def test_a_corridor_too_big_even_at_its_coarsest_adds_only_the_slots_left_spread_along_it() -> None:
    coarsest = corridor_cells([ROUTE], step_deg=CORRIDOR_MAX_STEP_DEG)
    fetched = {snap(coarsest[len(coarsest) // 2].centre, FORECAST_STEP_DEG)}

    cells = corridor_within([ROUTE], fetched=fetched, slots=2)

    assert {c.step_deg for c in cells} == {CORRIDOR_MAX_STEP_DEG}
    new = _locations(cells) - fetched
    assert len(new) == 2
    assert fetched <= _locations(cells)  # free cells stay
    assert min(c.centre.lng for c in new) <= -98.0  # one near each end, not one end only
    assert max(c.centre.lng for c in new) >= -82.0


def test_with_no_slots_left_the_corridor_adds_no_location() -> None:
    cells = corridor_within([ROUTE], fetched=set(), slots=0)

    assert cells == ()
