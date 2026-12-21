"""Trip rules the request schema cannot express: distance apart, Gross Weight, departure window."""

from dataclasses import replace
from datetime import UTC, datetime

import pytest

from domain.geo import LatLng
from plans.services.trip import NamedPlace, Trip, TripInvalidError, validate_trip

DENVER = NamedPlace("Denver, CO", LatLng(39.7392, -104.9903))
SALT_LAKE_CITY = NamedPlace("Salt Lake City, UT", LatLng(40.7608, -111.891))
# 21 Dec 2026, 12:00 UTC = 05:00 MST in Denver.
NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
TRIP = Trip(
    origin=DENVER,
    destination=SALT_LAKE_CITY,
    departure_time=datetime(2026, 12, 22, 8, 0),
    load_weight_lb=42_000,
    tare_weight_lb=35_000,
    sampling_interval_mi=25,
    hours_of_service=True,
)


def _field_rejected(trip: Trip) -> str:
    with pytest.raises(TripInvalidError) as caught:
        validate_trip(trip, origin_time_zone="America/Denver", now=NOW)
    return caught.value.field


def test_a_sensible_trip_is_valid() -> None:
    validate_trip(TRIP, origin_time_zone="America/Denver", now=NOW)


def test_gross_weight_is_load_plus_tare() -> None:
    assert TRIP.gross_weight_lb == 77_000


def test_gross_weight_of_exactly_80000_lb_is_allowed() -> None:
    validate_trip(replace(TRIP, load_weight_lb=45_000), origin_time_zone="America/Denver", now=NOW)


def test_gross_weight_over_80000_lb_names_the_load_weight() -> None:
    assert _field_rejected(replace(TRIP, load_weight_lb=45_001)) == "load_weight_lb"


def test_the_same_place_twice_names_the_destination() -> None:
    assert _field_rejected(replace(TRIP, destination=DENVER)) == "destination"


def test_a_destination_under_five_miles_away_is_too_close() -> None:
    # About 4.1 mi north of Denver's centre.
    nearby = NamedPlace("Globeville, CO", LatLng(39.7992, -104.9903))
    assert _field_rejected(replace(TRIP, destination=nearby)) == "destination"


def test_a_departure_up_to_an_hour_ago_in_the_origins_zone_is_allowed() -> None:
    # 04:00 MST = 11:00 UTC, exactly one hour before NOW.
    validate_trip(
        replace(TRIP, departure_time=datetime(2026, 12, 21, 4, 0)),
        origin_time_zone="America/Denver",
        now=NOW,
    )


def test_a_departure_more_than_an_hour_ago_is_rejected() -> None:
    # 03:59 MST = 10:59 UTC: 61 minutes before NOW, though 03:59 UTC-naive reads "earlier".
    departure = datetime(2026, 12, 21, 3, 59)
    assert _field_rejected(replace(TRIP, departure_time=departure)) == "departure_time"


def test_the_past_is_judged_in_the_origins_zone_not_utc() -> None:
    # 10:00 wall clock: in UTC terms that would be two hours ago, but in Denver it is
    # 17:00 UTC, five hours ahead.
    validate_trip(
        replace(TRIP, departure_time=datetime(2026, 12, 21, 10, 0)),
        origin_time_zone="America/Denver",
        now=NOW,
    )


def test_a_departure_exactly_14_days_ahead_is_allowed() -> None:
    # 05:00 MST on 4 Jan 2027 = 12:00 UTC, 14 days after NOW.
    validate_trip(
        replace(TRIP, departure_time=datetime(2027, 1, 4, 5, 0)),
        origin_time_zone="America/Denver",
        now=NOW,
    )


def test_a_departure_more_than_14_days_ahead_is_rejected() -> None:
    departure = datetime(2027, 1, 4, 5, 1)
    assert _field_rejected(replace(TRIP, departure_time=departure)) == "departure_time"


def test_the_error_carries_a_message_for_the_driver() -> None:
    with pytest.raises(TripInvalidError) as caught:
        validate_trip(
            replace(TRIP, load_weight_lb=50_000), origin_time_zone="America/Denver", now=NOW
        )
    assert caught.value.message == (
        "Gross Weight (Load Weight + Tare Weight) is 85,000 lb; the limit is 80,000 lb."
    )


def test_a_departure_time_skipped_by_the_spring_forward_gap_is_rejected() -> None:
    # 2027-03-14 02:30 never happens in Denver: clocks jump from 02:00 MST to 03:00 MDT.
    trip = replace(TRIP, departure_time=datetime(2027, 3, 14, 2, 30))

    with pytest.raises(TripInvalidError) as caught:
        validate_trip(
            trip, origin_time_zone="America/Denver", now=datetime(2027, 3, 13, tzinfo=UTC)
        )

    assert caught.value.field == "departure_time"
    assert "does not exist" in caught.value.message
    assert "02:30" in caught.value.message


def test_a_departure_time_repeated_by_the_fall_back_fold_is_accepted() -> None:
    trip = replace(TRIP, departure_time=datetime(2026, 11, 1, 1, 30))

    validate_trip(trip, origin_time_zone="America/Denver", now=datetime(2026, 10, 31, tzinfo=UTC))
