from datetime import UTC, datetime

import pytest

from domain.risk import RiskLevel
from domain.summary import summarize

ARRIVAL = datetime(2026, 1, 11, 6, 0, tzinfo=UTC)


def test_risk_miles_add_up_coverage_per_level_and_unknown_is_kept_apart() -> None:
    summary = summarize(
        [(12.5, RiskLevel.LOW), (25.0, RiskLevel.HIGH), (17.5, RiskLevel.SEVERE), (5.0, None)],
        distance_mi=60.0,
        drive_s=3600.0,
        trip_s=3600.0,
        arrival_utc=ARRIVAL,
    )

    assert summary.low_mi == 12.5
    assert summary.moderate_mi == 0.0
    assert summary.high_mi == 25.0
    assert summary.severe_mi == 17.5
    assert summary.no_travel_mi == 0.0
    assert summary.unknown_mi == 5.0
    # (0 x 12.5 + 2 x 25 + 3 x 17.5) / 55 known miles = 102.5 / 55
    assert summary.average_risk == pytest.approx(1.863636, abs=1e-6)


def test_the_summary_echoes_distance_and_times() -> None:
    summary = summarize(
        [(60.0, RiskLevel.LOW)],
        distance_mi=60.0,
        drive_s=3600.0,
        trip_s=5400.0,
        arrival_utc=ARRIVAL,
    )

    assert (summary.distance_mi, summary.drive_s, summary.trip_s, summary.arrival_utc) == (
        60.0,
        3600.0,
        5400.0,
        ARRIVAL,
    )


def test_average_risk_weights_by_coverage_including_no_travel_as_four() -> None:
    summary = summarize(
        [(10.0, RiskLevel.MODERATE), (30.0, RiskLevel.NO_TRAVEL)],
        distance_mi=40.0,
        drive_s=1.0,
        trip_s=1.0,
        arrival_utc=ARRIVAL,
    )

    assert summary.average_risk == pytest.approx(3.25)  # (1 x 10 + 4 x 30) / 40
    assert summary.no_travel_mi == 30.0


def test_a_route_with_no_known_weather_has_no_average_risk() -> None:
    summary = summarize(
        [(20.0, None), (20.0, None)],
        distance_mi=40.0,
        drive_s=1.0,
        trip_s=1.0,
        arrival_utc=ARRIVAL,
    )

    assert summary.average_risk is None
    assert summary.unknown_mi == 40.0


def test_miles_at_a_level_reads_the_matching_total() -> None:
    summary = summarize(
        [(float(level.value + 1), level) for level in RiskLevel],
        distance_mi=15.0,
        drive_s=1.0,
        trip_s=1.0,
        arrival_utc=ARRIVAL,
    )

    assert [summary.miles_at(level) for level in RiskLevel] == [1.0, 2.0, 3.0, 4.0, 5.0]
