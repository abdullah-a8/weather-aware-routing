"""Route Summary: the per-Route totals a driver compares."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

from domain.risk import RiskLevel


@dataclass(frozen=True, slots=True)
class RouteSummary:
    """Distance, times, Risk Miles per level, Unknown Miles and Average Risk of one Route."""

    distance_mi: float
    drive_s: float
    trip_s: float
    arrival_utc: datetime
    low_mi: float
    moderate_mi: float
    high_mi: float
    severe_mi: float
    no_travel_mi: float
    unknown_mi: float
    average_risk: float | None

    def miles_at(self, level: RiskLevel) -> float:
        """Risk Miles at ``level``."""
        return (self.low_mi, self.moderate_mi, self.high_mi, self.severe_mi, self.no_travel_mi)[
            level
        ]


def summarize(
    coverage_levels: Iterable[tuple[float, RiskLevel | None]],
    *,
    distance_mi: float,
    drive_s: float,
    trip_s: float,
    arrival_utc: datetime,
) -> RouteSummary:
    """Total each Checkpoint's Coverage by its Risk Level (``None`` is Unknown).

    Average Risk is the Coverage-weighted mean score of known Checkpoints, ``None`` if none.
    """
    miles = dict.fromkeys(RiskLevel, 0.0)
    unknown_mi = 0.0
    for coverage_mi, level in coverage_levels:
        if level is None:
            unknown_mi += coverage_mi
        else:
            miles[level] += coverage_mi
    known_mi = sum(miles.values())
    weighted = sum(level.value * mi for level, mi in miles.items())
    return RouteSummary(
        distance_mi=distance_mi,
        drive_s=drive_s,
        trip_s=trip_s,
        arrival_utc=arrival_utc,
        low_mi=miles[RiskLevel.LOW],
        moderate_mi=miles[RiskLevel.MODERATE],
        high_mi=miles[RiskLevel.HIGH],
        severe_mi=miles[RiskLevel.SEVERE],
        no_travel_mi=miles[RiskLevel.NO_TRAVEL],
        unknown_mi=unknown_mi,
        average_risk=weighted / known_mi if known_mi > 0 else None,
    )
