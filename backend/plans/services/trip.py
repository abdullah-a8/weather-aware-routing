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

    A time repeated by the fall-back fold is its first occurrence (``fold=0``). A time the
    spring-forward gap skips has no moment; ``validate_trip`` rejects it first.
    """
    return local.replace(tzinfo=ZoneInfo(time_zone), fold=0).astimezone(UTC)


def _exists(local: datetime, time_zone: str) -> bool:
    """False for a wall-clock time the spring-forward gap skips: its UTC moment reads back
    as a different local time."""
    zone = ZoneInfo(time_zone)
    return departure_utc(local, time_zone).astimezone(zone).replace(tzinfo=None) == local


def validate_trip(trip: Trip, *, origin_time_zone: str, now: datetime | None) -> None:
    """Raise ``TripInvalidError`` for the first rule ``trip`` breaks, including a Departure
    Time the Origin's clocks skip (spring forward).

    The departure window (at most an hour before ``now``, at most 14 days after) is judged on
    the Departure Time read in the Origin's zone; ``now=None`` skips it (Scenario replays and
    re-runs of saved Trips).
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
    if not _exists(trip.departure_time, origin_time_zone):
        raise TripInvalidError(
            "departure_time",
            f"{trip.departure_time:%H:%M} on {trip.departure_time.day} "
            f"{trip.departure_time:%B %Y} does not exist "
            "at the Origin: the clocks spring forward over it. Pick a time outside the "
            "skipped hour.",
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
