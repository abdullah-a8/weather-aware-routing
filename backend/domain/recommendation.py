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


type _Key = tuple[float, float, float, tuple[bool, float], float]


def _key(summary: RouteSummary) -> _Key:
    """Comparable values in Criterion order, rounded so float noise never decides."""
    average = summary.average_risk
    return (
        round(summary.no_travel_mi, 1),
        round(summary.severe_mi, 1),
        round(summary.high_mi, 1),
        (average is None, round(average, 2) if average is not None else 0.0),
        round(summary.trip_s),
    )


def _deciding(best: _Key, other: _Key) -> Criterion | None:
    return next((c for c, a, b in zip(Criterion, best, other, strict=True) if a != b), None)


def recommend(summaries: Mapping[str, RouteSummary]) -> Recommendation:
    """Rank Routes by fewest No Travel, Severe and High miles, lowest Average Risk (``None``
    last), then shortest Trip Time. Complete ties keep the given order.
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
        no_safe_route=all(s.no_travel_mi > 0 for s in summaries.values()),
    )
