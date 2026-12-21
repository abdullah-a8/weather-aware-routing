"""The Recommendation payload reports the values the ranking compared."""

from dataclasses import replace
from datetime import UTC, datetime

from domain.evaluation import EvaluatedRoute, Evaluation
from domain.recommendation import Criterion, recommend
from domain.summary import RouteSummary
from plans.services.snapshot import recommendation_out
from plans.tests.fakes import I70


def _summary(*, no_travel: float, trip_h: float) -> RouteSummary:
    return RouteSummary(
        distance_mi=26.0,
        drive_s=trip_h * 3600,
        trip_s=trip_h * 3600,
        arrival_utc=datetime(2026, 12, 22, 16, 0, tzinfo=UTC),
        low_mi=26.0 - no_travel,
        moderate_mi=0.0,
        high_mi=0.0,
        severe_mi=0.0,
        no_travel_mi=no_travel,
        unknown_mi=0.0,
        average_risk=0.0,
    )


def _evaluation(summaries: dict[str, RouteSummary]) -> Evaluation:
    routes = tuple(
        EvaluatedRoute(
            route=replace(I70, id=route_id), checkpoints=(), rest_stops=(), summary=summary
        )
        for route_id, summary in summaries.items()
    )
    return Evaluation(routes=routes, recommendation=recommend(summaries))


def test_a_sliver_of_no_travel_miles_is_reported_as_more_than_none() -> None:
    evaluation = _evaluation(
        {
            "sliver": _summary(no_travel=0.02, trip_h=0.5),
            "clear": _summary(no_travel=0.0, trip_h=0.52),
        }
    )

    comparison = recommendation_out(evaluation).comparisons[0]

    assert comparison.criterion is Criterion.NO_TRAVEL_MILES
    assert (comparison.recommended_value, comparison.other_value) == (0.0, 0.02)


def test_a_sliver_too_small_for_hundredths_still_reads_as_some_miles() -> None:
    evaluation = _evaluation(
        {
            "sliver": _summary(no_travel=0.003, trip_h=0.5),
            "clear": _summary(no_travel=0.0, trip_h=0.52),
        }
    )

    comparison = recommendation_out(evaluation).comparisons[0]

    assert (comparison.recommended_value, comparison.other_value) == (0.0, 0.01)


def test_miles_that_decide_are_reported_to_a_tenth() -> None:
    evaluation = _evaluation(
        {
            "more": _summary(no_travel=12.46, trip_h=0.5),
            "fewer": _summary(no_travel=3.04, trip_h=0.52),
        }
    )

    comparison = recommendation_out(evaluation).comparisons[0]

    assert (comparison.recommended_value, comparison.other_value) == (3.0, 12.5)
