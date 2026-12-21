import pytest
from hypothesis import given
from hypothesis import strategies as st

from domain.geo import LatLng, haversine_mi
from domain.route import ProfilePoint
from providers.here.detours import (
    MAX_SLOWDOWN,
    detour_waypoints,
    farthest_point,
    overlap,
    select_distinct,
)
from providers.here.parsing import ParsedRoute

MI_PER_DEG_LAT = 69.093419


def _line(*points: tuple[float, float]) -> tuple[LatLng, ...]:
    return tuple(LatLng(lat, lng) for lat, lng in points)


def _route(polyline: tuple[LatLng, ...], drive_h: float) -> ParsedRoute:
    return ParsedRoute(
        polyline=polyline,
        drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(100.0, drive_h * 3600)),
        roads=(),
    )


NORTHBOUND = _line((40.0, -100.0), (42.0, -100.0))  # ~138 mi due north


def test_waypoints_sit_either_side_of_the_midpoint_at_two_offsets_scaled_to_the_trip() -> None:
    waypoints = detour_waypoints(NORTHBOUND)

    midpoint = LatLng(41.0, -100.0)
    # 15 % and 30 % of the ~138 mi trip, closest first, west (left of travel) before east.
    assert [round(haversine_mi(midpoint, w), 1) for w in waypoints] == [20.7, 20.7, 41.5, 41.5]
    assert [w.lng < -100.0 for w in waypoints] == [True, False, True, False]
    assert all(w.lat == pytest.approx(41.0, abs=1e-3) for w in waypoints)


def test_waypoint_offsets_stay_within_sensible_bounds() -> None:
    short = detour_waypoints(_line((40.0, -100.0), (40.2, -100.0)))  # ~14 mi
    long = detour_waypoints(_line((30.0, -120.0), (45.0, -75.0)))  # ~2,600 mi

    assert round(haversine_mi(LatLng(40.1, -100.0), short[0]), 1) == 10.0
    assert max(haversine_mi(LatLng(37.5, -97.5), w) for w in long) < 160


def test_the_midpoint_is_halfway_along_the_road_not_the_straight_line() -> None:
    # An L-shaped route: 2 degrees north, then 3 degrees east along 42N.
    waypoints = detour_waypoints(_line((40.0, -100.0), (42.0, -100.0), (42.0, -97.0)))

    # Halfway along the ~292 mi of road is near the corner at (42, -100), not mid-chord.
    centre = LatLng(sum(w.lat for w in waypoints[:2]) / 2, sum(w.lng for w in waypoints[:2]) / 2)
    assert haversine_mi(centre, LatLng(42.0, -99.8)) < 15


def test_overlap_is_the_share_of_a_route_lying_near_another() -> None:
    parallel = _line((40.0, -99.0), (42.0, -99.0))  # ~53 mi east
    half_shared = _line((40.0, -100.0), (41.0, -100.0), (42.0, -99.0))

    assert overlap(NORTHBOUND, NORTHBOUND) == pytest.approx(1.0)
    assert overlap(parallel, NORTHBOUND) == pytest.approx(0.0)
    # 69 mi shared plus ~3 mi of the ~87 mi diagonal still within 2 mi: 72 of 156 mi.
    assert overlap(half_shared, NORTHBOUND) == pytest.approx(0.46, abs=0.02)


def test_select_distinct_drops_near_duplicates_and_absurdly_slow_detours() -> None:
    main = _route(NORTHBOUND, drive_h=2.0)
    duplicate = _route(_line((40.0, -100.0), (42.0, -100.01)), drive_h=2.1)
    elsewhere = _route(_line((40.0, -100.0), (41.0, -99.0), (42.0, -100.0)), drive_h=3.0)
    too_slow = _route(_line((40.0, -100.0), (41.0, -101.0), (42.0, -100.0)), drive_h=3.3)

    kept = select_distinct(
        [duplicate, too_slow, elsewhere], accepted=[main], limit=2, max_slowdown=MAX_SLOWDOWN
    )

    assert kept == [elsewhere]


def test_select_distinct_keeps_slow_routes_without_a_slowdown_limit() -> None:
    main = _route(NORTHBOUND, drive_h=2.0)
    duplicate = _route(_line((40.0, -100.0), (42.0, -100.01)), drive_h=2.1)
    slow = _route(_line((40.0, -100.0), (41.0, -101.0), (42.0, -100.0)), drive_h=3.3)

    assert select_distinct([main, duplicate, slow], limit=3) == [main, slow]


def test_select_distinct_respects_routes_already_accepted_and_the_limit() -> None:
    main = _route(NORTHBOUND, drive_h=2.0)
    west = _route(_line((40.0, -100.0), (41.0, -101.0), (42.0, -100.0)), drive_h=2.5)
    east = _route(_line((40.0, -100.0), (41.0, -99.0), (42.0, -100.0)), drive_h=2.5)

    assert select_distinct([main, west, east], accepted=[main], limit=1) == [west]


def test_farthest_point_is_where_a_detour_strays_furthest_from_the_main_route() -> None:
    detour = _line((40.0, -100.0), (41.0, -101.0), (42.0, -100.0))

    point = farthest_point(detour, NORTHBOUND)

    assert haversine_mi(point, LatLng(41.0, -101.0)) < 1.5


_coordinate = st.tuples(st.floats(40.0, 42.0), st.floats(-101.0, -99.0))


@given(st.lists(_coordinate, min_size=2, max_size=6), st.lists(_coordinate, min_size=2, max_size=6))
def test_overlap_is_a_share_and_a_route_fully_overlaps_itself(
    a: list[tuple[float, float]], b: list[tuple[float, float]]
) -> None:
    route, other = _line(*a), _line(*b)

    assert 0.0 <= overlap(route, other) <= 1.0
    assert overlap(route, route) == 1.0
