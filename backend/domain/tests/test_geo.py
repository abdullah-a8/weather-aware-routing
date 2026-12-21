import pytest

from domain.geo import LatLng, haversine_mi


def test_one_degree_of_latitude_is_about_69_miles() -> None:
    assert haversine_mi(LatLng(40.0, -100.0), LatLng(41.0, -100.0)) == pytest.approx(
        69.09, abs=0.01
    )


def test_new_york_to_los_angeles_great_circle() -> None:
    new_york = LatLng(40.7128, -74.0060)
    los_angeles = LatLng(34.0522, -118.2437)

    assert haversine_mi(new_york, los_angeles) == pytest.approx(2445.6, rel=0.002)


def test_distance_to_itself_is_zero() -> None:
    point = LatLng(35.0, -97.0)

    assert haversine_mi(point, point) == 0.0
