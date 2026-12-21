import pytest

from domain.geo import LatLng
from domain.route import ProfilePoint, Route, RouteGeometry

MI_PER_DEGREE_LAT = 69.093419  # along a meridian, with the 3,958.7613 mi mean Earth radius


def _route(profile: tuple[ProfilePoint, ...] | None = None) -> Route:
    """Due north along 100°W from 40°N to 42°N: two equal segments of one degree each."""
    return Route(
        id="r1",
        label="Main",
        is_detour=False,
        polyline=(LatLng(40.0, -100.0), LatLng(41.0, -100.0), LatLng(42.0, -100.0)),
        drive_profile=profile
        or (
            ProfilePoint(0.0, 0.0),
            ProfilePoint(MI_PER_DEGREE_LAT, 3600.0),
            ProfilePoint(2 * MI_PER_DEGREE_LAT, 3 * 3600.0),
        ),
    )


def test_length_is_the_sum_of_polyline_segments() -> None:
    assert RouteGeometry(_route()).length_mi == pytest.approx(2 * MI_PER_DEGREE_LAT, abs=1e-3)


@pytest.mark.parametrize(
    ("mile", "expected_lat"),
    [
        (0.0, 40.0),
        (MI_PER_DEGREE_LAT / 2, 40.5),
        (MI_PER_DEGREE_LAT, 41.0),
        (1.5 * MI_PER_DEGREE_LAT, 41.5),
        (2 * MI_PER_DEGREE_LAT, 42.0),
    ],
)
def test_point_at_mile_interpolates_along_the_polyline(mile: float, expected_lat: float) -> None:
    point = RouteGeometry(_route()).point_at(mile)

    assert point.lat == pytest.approx(expected_lat, abs=1e-4)
    assert point.lng == pytest.approx(-100.0)


def test_point_at_mile_clamps_to_the_ends() -> None:
    geometry = RouteGeometry(_route())

    assert geometry.point_at(-5.0) == LatLng(40.0, -100.0)
    assert geometry.point_at(1_000.0) == LatLng(42.0, -100.0)


@pytest.mark.parametrize(
    ("mile", "expected_drive_s"),
    [
        (0.0, 0.0),
        (MI_PER_DEGREE_LAT / 2, 1800.0),
        (MI_PER_DEGREE_LAT, 3600.0),
        (1.5 * MI_PER_DEGREE_LAT, 7200.0),
        (2 * MI_PER_DEGREE_LAT, 10800.0),
    ],
)
def test_drive_seconds_at_mile_follow_the_profile_not_a_constant_speed(
    mile: float, expected_drive_s: float
) -> None:
    assert RouteGeometry(_route()).drive_s_at(mile) == pytest.approx(expected_drive_s, abs=0.1)


@pytest.mark.parametrize(
    ("drive_s", "expected_mile"),
    [
        (0.0, 0.0),
        (1800.0, MI_PER_DEGREE_LAT / 2),
        (3600.0, MI_PER_DEGREE_LAT),
        (7200.0, 1.5 * MI_PER_DEGREE_LAT),
        (10800.0, 2 * MI_PER_DEGREE_LAT),
        (99_999.0, 2 * MI_PER_DEGREE_LAT),
    ],
)
def test_mile_at_drive_seconds_inverts_the_profile(drive_s: float, expected_mile: float) -> None:
    assert RouteGeometry(_route()).mile_at_drive_s(drive_s) == pytest.approx(
        expected_mile, abs=1e-3
    )


def test_total_drive_time_is_the_last_profile_point() -> None:
    assert RouteGeometry(_route()).total_drive_s == 10800.0


def test_a_profile_measured_in_a_slightly_different_length_is_stretched_onto_the_polyline() -> None:
    # The routing API's road length is 140 mi, the polyline measures ~138.19 mi.
    geometry = RouteGeometry(
        _route((ProfilePoint(0.0, 0.0), ProfilePoint(70.0, 3600.0), ProfilePoint(140.0, 7200.0)))
    )

    assert geometry.drive_s_at(geometry.length_mi) == pytest.approx(7200.0)
    assert geometry.drive_s_at(geometry.length_mi / 2) == pytest.approx(3600.0)
    assert geometry.mile_at_drive_s(3600.0) == pytest.approx(geometry.length_mi / 2)


@pytest.mark.parametrize(
    ("polyline", "profile"),
    [
        ((LatLng(40.0, -100.0),), (ProfilePoint(0.0, 0.0), ProfilePoint(1.0, 60.0))),
        ((LatLng(40.0, -100.0), LatLng(41.0, -100.0)), (ProfilePoint(0.0, 0.0),)),
        (
            (LatLng(40.0, -100.0), LatLng(41.0, -100.0)),
            (ProfilePoint(1.0, 0.0), ProfilePoint(2.0, 60.0)),
        ),
        (
            (LatLng(40.0, -100.0), LatLng(41.0, -100.0)),
            (ProfilePoint(0.0, 0.0), ProfilePoint(2.0, 60.0), ProfilePoint(1.0, 120.0)),
        ),
        (
            (LatLng(40.0, -100.0), LatLng(41.0, -100.0)),
            (ProfilePoint(0.0, 0.0), ProfilePoint(1.0, 60.0), ProfilePoint(2.0, 30.0)),
        ),
    ],
    ids=[
        "single-point polyline",
        "single-point profile",
        "profile not starting at zero",
        "distance going backwards",
        "drive time going backwards",
    ],
)
def test_malformed_routes_are_rejected(
    polyline: tuple[LatLng, ...], profile: tuple[ProfilePoint, ...]
) -> None:
    with pytest.raises(ValueError, match="route"):
        Route(id="x", label="x", is_detour=False, polyline=polyline, drive_profile=profile)


def test_a_polyline_that_never_moves_is_rejected() -> None:
    route = Route(
        id="x",
        label="x",
        is_detour=False,
        polyline=(LatLng(40.0, -100.0), LatLng(40.0, -100.0)),
        drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(1.0, 60.0)),
    )

    with pytest.raises(ValueError, match="route"):
        RouteGeometry(route)


def test_a_profile_covering_no_distance_is_rejected() -> None:
    with pytest.raises(ValueError, match="route"):
        Route(
            id="x",
            label="x",
            is_detour=False,
            polyline=(LatLng(40.0, -100.0), LatLng(41.0, -100.0)),
            drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(0.0, 60.0)),
        )
