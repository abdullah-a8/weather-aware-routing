"""A Trip as the driver enters it, the rules it must meet, and its local Departure Time in UTC."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from domain.geo import LatLng, haversine_mi

MAX_GROSS_WEIGHT_LB = 80_000
MIN_TRIP_MI = 5.0  # straight line; closer than this is the same place for a truck route
MAX_PAST = timedelta(hours=1)
MAX_AHEAD = timedelta(days=14)

type SamplingIntervalMi = Literal[10, 25, 50]


@dataclass(frozen=True, slots=True)
class NamedPlace:
    """An Origin or Destination: what the driver picked and where it is."""

    label: str
    location: LatLng


@dataclass(frozen=True, slots=True)
class Trip:
    """A Trip; ``departure_time`` is naive wall-clock time at the Origin."""

    origin: NamedPlace
    destination: NamedPlace
    departure_time: datetime
    load_weight_lb: int
    tare_weight_lb: int
    sampling_interval_mi: SamplingIntervalMi
    hours_of_service: bool

    @property
    def gross_weight_lb(self) -> int:
        return self.load_weight_lb + self.tare_weight_lb


class TripInvalidError(ValueError):
    """The Trip breaks a rule; ``field`` names the request field to fix."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field
        self.message = message


def departure_utc(local: datetime, time_zone: str) -> datetime:
    """The UTC moment of a naive wall-clock time in ``time_zone``.

    Daylight-saving edges are resolved deterministically (``fold=0``): a time skipped by the
    spring-forward gap is read with the offset before the jump (so 02:30 becomes 03:30
    daylight time), and a time repeated by the fall-back fold is its first occurrence.
    """
    return local.replace(tzinfo=ZoneInfo(time_zone), fold=0).astimezone(UTC)


def validate_trip(trip: Trip, *, origin_time_zone: str, now: datetime | None) -> None:
    """Raise ``TripInvalidError`` for the first rule ``trip`` breaks.

    The departure window (at most an hour before ``now``, at most 14 days after) is judged on
    the Departure Time read in the Origin's zone; ``now=None`` skips it (Scenario replays).
    """
    if haversine_mi(trip.origin.location, trip.destination.location) < MIN_TRIP_MI:
        raise TripInvalidError(
            "destination", f"The Destination must be at least {MIN_TRIP_MI:g} mi from the Origin."
        )
    if trip.gross_weight_lb > MAX_GROSS_WEIGHT_LB:
        raise TripInvalidError(
            "load_weight_lb",
            f"Gross Weight (Load Weight + Tare Weight) is {trip.gross_weight_lb:,} lb; "
            f"the limit is {MAX_GROSS_WEIGHT_LB:,} lb.",
        )
    if now is None:
        return
    departure = departure_utc(trip.departure_time, origin_time_zone)
    if departure < now - MAX_PAST:
        raise TripInvalidError(
            "departure_time", "The Departure Time is more than an hour in the past."
        )
    if departure > now + MAX_AHEAD:
        raise TripInvalidError(
            "departure_time", "The Departure Time is more than 14 days ahead; forecasts end there."
        )
