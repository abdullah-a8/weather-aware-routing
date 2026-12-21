"""The Recommendation: ranking Routes by their Route Summaries (ADR 0001)."""

from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum

from domain.summary import RouteSummary


class Criterion(StrEnum):
    """Ranking criteria, declared in the order they are compared."""

    NO_TRAVEL_MILES = "no_travel_miles"
    SEVERE_MILES = "severe_miles"
    HIGH_MILES = "high_miles"
    AVERAGE_RISK = "average_risk"
    TRIP_TIME = "trip_time"


@dataclass(frozen=True, slots=True)
class Comparison:
    """Why the recommended Route ranks ahead of ``route_id``; ``None`` if they tie on everything."""

    route_id: str
    criterion: Criterion | None


@dataclass(frozen=True, slots=True)
class Recommendation:
    """The suggested Route, the full ranking, and the reason it beats each other Route."""

    route_id: str
    ranking: tuple[str, ...]
    comparisons: tuple[Comparison, ...]
    no_safe_route: bool

    @property
    def deciding_criterion(self) -> Criterion | None:
        """What separated the recommended Route from the runner-up; ``None`` if nothing did."""
        return self.comparisons[0].criterion if self.comparisons else None


_POSITIVE_MI = 1e-6
"""Miles above this are real road at that level, however few; below it is float noise."""

type _MilesKey = tuple[bool, float]
type _Key = tuple[_MilesKey, _MilesKey, _MilesKey, tuple[bool, float], float]


def has_miles(miles: float) -> bool:
    """Whether a Route has any road at a level: the test No Safe Route and ranking share."""
    return miles > _POSITIVE_MI


def _miles_key(miles: float) -> _MilesKey:
    """Any miles rank behind none, then miles compare rounded to 0.1 mi."""
    return (has_miles(miles), round(miles, 1))


def _key(summary: RouteSummary) -> _Key:
    """Comparable values in Criterion order, rounded so float noise never decides."""
    average = summary.average_risk
    return (
        _miles_key(summary.no_travel_mi),
        _miles_key(summary.severe_mi),
        _miles_key(summary.high_mi),
        (average is None, round(average, 2) if average is not None else 0.0),
        round(summary.trip_s),
    )


def _deciding(best: _Key, other: _Key) -> Criterion | None:
    return next((c for c, a, b in zip(Criterion, best, other, strict=True) if a != b), None)


def recommend(summaries: Mapping[str, RouteSummary]) -> Recommendation:
    """Rank Routes by fewest No Travel, Severe and High miles, lowest Average Risk (``None``
    last), then shortest Trip Time. Complete ties keep the given order.

    On each miles criterion a Route with none ranks ahead of any Route with some, however few.
    """
    if not summaries:
        raise ValueError("there must be at least one route to recommend")
    keys = {route_id: _key(summary) for route_id, summary in summaries.items()}
    ranking = sorted(keys, key=keys.__getitem__)
    best = ranking[0]
    return Recommendation(
        route_id=best,
        ranking=tuple(ranking),
        comparisons=tuple(
            Comparison(route_id=other, criterion=_deciding(keys[best], keys[other]))
            for other in ranking[1:]
        ),
        no_safe_route=all(has_miles(s.no_travel_mi) for s in summaries.values()),
    )
