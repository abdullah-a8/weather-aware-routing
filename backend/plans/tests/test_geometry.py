"""Douglas-Peucker simplification of Route polylines for the Plan payload."""

from hypothesis import given
from hypothesis import strategies as st

from domain.geo import LatLng
from plans.services.geometry import simplify

# At 41° N one degree of latitude is about 111.2 km; 0.001° ≈ 111 m, 0.0005° ≈ 56 m.
WEST = LatLng(41.0, -106.0)
EAST = LatLng(41.0, -105.0)


def test_points_on_a_straight_line_collapse_to_its_ends() -> None:
    line = [LatLng(41.0, -106.0 + i / 10) for i in range(11)]

    assert simplify(line, tolerance_m=75) == (WEST, EAST)


def test_a_bend_further_than_the_tolerance_is_kept() -> None:
    bend = LatLng(41.001, -105.5)  # ~111 m off the line

    assert simplify([WEST, bend, EAST], tolerance_m=75) == (WEST, bend, EAST)


def test_a_wiggle_within_the_tolerance_is_dropped() -> None:
    wiggle = LatLng(41.0005, -105.5)  # ~56 m off the line

    assert simplify([WEST, wiggle, EAST], tolerance_m=75) == (WEST, EAST)


def test_the_farthest_point_is_kept_first_and_the_rest_recursively() -> None:
    peak = LatLng(41.1, -105.5)
    shoulder = LatLng(41.0505, -105.75)  # within ~56 m of the West-peak chord
    knee = LatLng(41.06, -105.25)  # ~1 km off the peak-East chord

    assert simplify([WEST, shoulder, peak, knee, EAST], tolerance_m=75) == (
        WEST,
        peak,
        knee,
        EAST,
    )


def test_a_two_point_line_is_unchanged() -> None:
    assert simplify([WEST, EAST], tolerance_m=75) == (WEST, EAST)


@given(
    st.lists(
        st.builds(
            LatLng,
            st.floats(min_value=30, max_value=45),
            st.floats(min_value=-110, max_value=-90),
        ),
        min_size=2,
        max_size=60,
    )
)
def test_simplifying_keeps_both_ends_and_a_subsequence_of_the_points(
    points: list[LatLng],
) -> None:
    simplified = simplify(points, tolerance_m=75)

    assert simplified[0] == points[0]
    assert simplified[-1] == points[-1]
    remaining = iter(points)
    assert all(any(p == q for q in remaining) for p in simplified)
