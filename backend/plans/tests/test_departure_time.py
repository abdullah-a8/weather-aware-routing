"""The Departure Time is entered in the Origin's local time and stored in UTC."""

from datetime import UTC, datetime

from plans.services.trip import departure_utc


def test_winter_departure_in_denver_is_seven_hours_behind_utc() -> None:
    assert departure_utc(datetime(2026, 1, 15, 8, 0), "America/Denver") == datetime(
        2026, 1, 15, 15, 0, tzinfo=UTC
    )


def test_summer_departure_in_denver_is_six_hours_behind_utc() -> None:
    assert departure_utc(datetime(2026, 7, 15, 8, 0), "America/Denver") == datetime(
        2026, 7, 15, 14, 0, tzinfo=UTC
    )


def test_a_time_skipped_by_the_spring_forward_gap_moves_forward_by_the_gap() -> None:
    # 2026-03-08 02:30 never happens in Denver: clocks jump 02:00 MST -> 03:00 MDT.
    # It is read with the offset in force before the jump (MST, UTC-7): 09:30 UTC = 03:30 MDT.
    assert departure_utc(datetime(2026, 3, 8, 2, 30), "America/Denver") == datetime(
        2026, 3, 8, 9, 30, tzinfo=UTC
    )


def test_a_time_repeated_by_the_fall_back_fold_is_its_first_occurrence() -> None:
    # 2026-11-01 01:30 happens twice in Denver; the first is still daylight time (UTC-6).
    assert departure_utc(datetime(2026, 11, 1, 1, 30), "America/Denver") == datetime(
        2026, 11, 1, 7, 30, tzinfo=UTC
    )


def test_a_zone_without_daylight_saving_keeps_one_offset() -> None:
    assert departure_utc(datetime(2026, 7, 15, 8, 0), "America/Phoenix") == datetime(
        2026, 7, 15, 15, 0, tzinfo=UTC
    )
