"""Hours of Service: the Rest Stops a trip's driving forces, and elapsed time at any point.

The driver starts fully rested and the 70-hour cycle is ignored (ADR 0004).
"""

from dataclasses import dataclass
from enum import StrEnum
from math import isfinite

BREAK_AFTER_DRIVE_S = 8 * 3600.0
BREAK_S = 30 * 60.0
DRIVE_LIMIT_S = 11 * 3600.0
DUTY_WINDOW_S = 14 * 3600.0
REST_S = 10 * 3600.0
# Drive times reach us through float interpolation; closer than this to a stop counts as at it.
AT_STOP_TOLERANCE_S = 1e-3


class RestStopKind(StrEnum):
    BREAK = "break"  # 30 minutes after 8 hours of driving
    REST = "rest"  # 10 hours off duty after 11 hours of driving or the 14-hour window


@dataclass(frozen=True, slots=True)
class RestStop:
    """A pause at the exact point the limit is reached.

    ``drive_s`` is the Drive Time at which it happens and ``start_s`` the elapsed time since
    the Departure Time when it starts.
    """

    kind: RestStopKind
    drive_s: float
    start_s: float
    duration_s: float


@dataclass(frozen=True, slots=True)
class DriveSchedule:
    """The Rest Stops of a trip with ``total_drive_s`` of driving."""

    total_drive_s: float
    rest_stops: tuple[RestStop, ...]

    @property
    def trip_s(self) -> float:
        """Trip Time: Drive Time plus all Rest Stops."""
        return self.elapsed_s(self.total_drive_s)

    def elapsed_s(self, drive_s: float) -> float:
        """Time since departure on reaching ``drive_s`` of driving.

        A point exactly where a Rest Stop happens gets the arrival moment, before the stop.
        """
        reached = drive_s - AT_STOP_TOLERANCE_S
        return drive_s + sum(s.duration_s for s in self.rest_stops if s.drive_s < reached)


def schedule_drive(total_drive_s: float, *, hours_of_service: bool) -> DriveSchedule:
    """Place Rest Stops for ``total_drive_s`` of driving; none when Hours of Service are off.

    Raises ``ValueError`` unless ``total_drive_s`` is a finite amount of time, never negative
    (an endless drive would never stop scheduling).
    """
    if not (isfinite(total_drive_s) and total_drive_s >= 0):
        raise ValueError(f"drive time must be finite and not negative, got {total_drive_s}")
    if not hours_of_service:
        return DriveSchedule(total_drive_s=total_drive_s, rest_stops=())
    stops: list[RestStop] = []
    driven = elapsed = 0.0
    duty_start_drive = duty_start_elapsed = last_break_drive = 0.0
    while True:
        until_break = last_break_drive + BREAK_AFTER_DRIVE_S - driven
        until_rest = min(
            duty_start_drive + DRIVE_LIMIT_S - driven,
            duty_start_elapsed + DUTY_WINDOW_S - elapsed,
        )
        step = min(until_break, until_rest)
        if driven + step >= total_drive_s:
            return DriveSchedule(total_drive_s=total_drive_s, rest_stops=tuple(stops))
        driven += step
        elapsed += step
        if until_rest <= until_break:
            stops.append(RestStop(RestStopKind.REST, driven, elapsed, REST_S))
            elapsed += REST_S
            duty_start_drive = last_break_drive = driven
            duty_start_elapsed = elapsed
        else:
            stops.append(RestStop(RestStopKind.BREAK, driven, elapsed, BREAK_S))
            elapsed += BREAK_S
            last_break_drive = driven
