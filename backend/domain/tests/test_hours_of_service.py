import pytest
from hypothesis import given
from hypothesis import strategies as st

from domain.hours_of_service import RestStop, RestStopKind, schedule_drive

H = 3600.0


def test_twenty_hours_of_driving_matches_the_worked_example() -> None:
    # drive 8, break 0.5, drive 3, rest 10, drive 8, break 0.5, drive 1 -> Trip Time 31 h
    schedule = schedule_drive(20 * H, hours_of_service=True)

    assert schedule.rest_stops == (
        RestStop(kind=RestStopKind.BREAK, drive_s=8 * H, start_s=8 * H, duration_s=0.5 * H),
        RestStop(kind=RestStopKind.REST, drive_s=11 * H, start_s=11.5 * H, duration_s=10 * H),
        RestStop(kind=RestStopKind.BREAK, drive_s=19 * H, start_s=29.5 * H, duration_s=0.5 * H),
    )
    assert schedule.trip_s == 31 * H


@pytest.mark.parametrize(
    ("drive_h", "expected_trip_h"),
    [
        (7.99, 7.99),
        (8.0, 8.0),  # the 8 h break is not needed if the trip ends there
        (8.01, 8.51),
        (11.0, 11.5),  # nor is the 11 h rest
        (11.01, 21.51),
        (19.0, 29.5),  # nor the second duty period's break
        (22.0, 33.0),  # nor the second rest
        (22.01, 43.01),
    ],
)
def test_a_stop_is_only_taken_if_driving_continues_past_the_limit(
    drive_h: float, expected_trip_h: float
) -> None:
    schedule = schedule_drive(drive_h * H, hours_of_service=True)

    assert schedule.trip_s == pytest.approx(expected_trip_h * H)


def test_the_14_hour_window_never_cuts_in_before_11_hours_of_driving_for_a_fresh_driver() -> None:
    # 11 h driving + one 30-min break is 11.5 h on duty, inside the 14 h window, so the rest
    # comes from the 11 h driving limit, at 11.5 h elapsed.
    rest = schedule_drive(12 * H, hours_of_service=True).rest_stops[-1]

    assert rest.kind is RestStopKind.REST
    assert rest.start_s == 11.5 * H


def test_elapsed_time_adds_every_stop_taken_before_that_point() -> None:
    schedule = schedule_drive(20 * H, hours_of_service=True)

    assert schedule.elapsed_s(4 * H) == 4 * H
    assert schedule.elapsed_s(9 * H) == 9.5 * H
    assert schedule.elapsed_s(12 * H) == 22.5 * H
    assert schedule.elapsed_s(20 * H) == 31 * H


def test_a_point_exactly_at_a_rest_stop_gets_the_arrival_moment() -> None:
    schedule = schedule_drive(20 * H, hours_of_service=True)

    assert schedule.elapsed_s(8 * H) == 8 * H
    assert schedule.elapsed_s(11 * H) == 11.5 * H


def test_a_point_a_float_hair_past_a_rest_stop_still_gets_the_arrival_moment() -> None:
    # Interpolated drive times carry float noise; a microsecond is not a real position.
    schedule = schedule_drive(20 * H, hours_of_service=True)

    assert schedule.elapsed_s(8 * H + 1e-6) == pytest.approx(8 * H)
    assert schedule.elapsed_s(8 * H + 0.01) == pytest.approx(8.5 * H + 0.01)


def test_with_hours_of_service_off_there_are_no_stops() -> None:
    schedule = schedule_drive(20 * H, hours_of_service=False)

    assert schedule.rest_stops == ()
    assert schedule.trip_s == 20 * H
    assert schedule.elapsed_s(12 * H) == 12 * H


_drive = st.floats(min_value=0, max_value=80 * H, allow_nan=False)


@given(total=_drive, a=_drive, b=_drive)
def test_elapsed_never_runs_backwards_and_never_beats_drive_time(
    total: float, a: float, b: float
) -> None:
    schedule = schedule_drive(total, hours_of_service=True)
    low, high = sorted((min(a, total), min(b, total)))

    assert schedule.elapsed_s(low) <= schedule.elapsed_s(high)
    assert schedule.elapsed_s(low) >= low


@given(total=_drive, at=_drive)
def test_with_hours_of_service_off_elapsed_is_drive_time(total: float, at: float) -> None:
    assert schedule_drive(total, hours_of_service=False).elapsed_s(min(at, total)) == min(at, total)


@pytest.mark.parametrize("total", [float("inf"), float("nan"), -1.0])
@pytest.mark.parametrize("hours_of_service", [True, False])
def test_a_drive_time_that_is_not_a_finite_amount_is_refused(
    total: float, hours_of_service: bool
) -> None:
    with pytest.raises(ValueError, match="drive time"):
        schedule_drive(total, hours_of_service=hours_of_service)
