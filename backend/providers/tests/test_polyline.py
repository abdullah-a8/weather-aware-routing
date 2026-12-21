import pytest

from domain.geo import LatLng
from providers.here.polyline import decode_polyline


def test_decodes_the_reference_vector_from_the_here_specification() -> None:
    points = decode_polyline("BFoz5xJ67i1B1B7PzIhaxL7Y")

    assert points == (
        LatLng(50.10228, 8.69821),
        LatLng(50.10201, 8.69567),
        LatLng(50.10063, 8.6915),
        LatLng(50.09878, 8.68752),
    )


def test_drops_a_third_dimension() -> None:
    # Reference vector with altitude (3D) from the HERE specification.
    points = decode_polyline("BlBoz5xJ67i1BU1B7PUzIhaUxL7YU")

    assert points[0] == LatLng(50.10228, 8.69821)
    assert len(points) == 4


def test_rejects_garbage() -> None:
    with pytest.raises(ValueError, match="polyline"):
        decode_polyline("!!!")
