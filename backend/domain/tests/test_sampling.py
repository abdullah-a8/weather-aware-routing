import math
from itertools import pairwise

import pytest
from hypothesis import given
from hypothesis import strategies as st

from domain.sampling import CheckpointPlacement, place_checkpoints


def test_checkpoints_sit_at_origin_every_interval_and_destination() -> None:
    assert place_checkpoints(60.0, 25.0) == (
        CheckpointPlacement(mile=0.0, coverage_mi=12.5),
        CheckpointPlacement(mile=25.0, coverage_mi=25.0),
        CheckpointPlacement(mile=50.0, coverage_mi=17.5),
        CheckpointPlacement(mile=60.0, coverage_mi=5.0),
    )


def test_an_interval_point_on_the_destination_is_not_duplicated() -> None:
    assert place_checkpoints(50.0, 25.0) == (
        CheckpointPlacement(mile=0.0, coverage_mi=12.5),
        CheckpointPlacement(mile=25.0, coverage_mi=25.0),
        CheckpointPlacement(mile=50.0, coverage_mi=12.5),
    )


def test_an_interval_point_a_hair_before_the_destination_is_not_duplicated() -> None:
    miles = [p.mile for p in place_checkpoints(50.004, 25.0)]

    assert miles == [0.0, 25.0, 50.004]


def test_a_route_shorter_than_the_interval_has_origin_and_destination_only() -> None:
    assert place_checkpoints(8.0, 10.0) == (
        CheckpointPlacement(mile=0.0, coverage_mi=4.0),
        CheckpointPlacement(mile=8.0, coverage_mi=4.0),
    )


@pytest.mark.parametrize("interval_mi", [0.0, -10.0])
def test_a_non_positive_interval_is_rejected(interval_mi: float) -> None:
    with pytest.raises(ValueError, match="interval"):
        place_checkpoints(100.0, interval_mi)


@pytest.mark.parametrize("length_mi", [0.0, -1.0])
def test_a_route_without_length_is_rejected(length_mi: float) -> None:
    with pytest.raises(ValueError, match="length"):
        place_checkpoints(length_mi, 25.0)


@given(
    length_mi=st.floats(min_value=0.5, max_value=3_000, allow_nan=False),
    interval_mi=st.sampled_from([10.0, 25.0, 50.0]),
)
def test_checkpoints_run_origin_to_destination_and_coverages_sum_to_length(
    length_mi: float, interval_mi: float
) -> None:
    placements = place_checkpoints(length_mi, interval_mi)
    miles = [p.mile for p in placements]

    assert miles[0] == 0.0
    assert miles[-1] == length_mi
    assert all(a < b for a, b in pairwise(miles))
    assert math.isclose(sum(p.coverage_mi for p in placements), length_mi, rel_tol=1e-9)
