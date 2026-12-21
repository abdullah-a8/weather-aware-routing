"""Route Summaries in the payload read as the ranking compared them."""

from dataclasses import replace
from datetime import UTC, datetime

import pytest

from domain.evaluation import EvaluatedRoute, Evaluation
from domain.recommendation import recommend
from domain.summary import RouteSummary
from plans.schemas.plan import RouteSummaryOut
from plans.services.snapshot import routes_out
from plans.tests.fakes import I70


def _summary(**values: float) -> RouteSummary:
    base = RouteSummary(
        distance_mi=400.0,
        drive_s=6 * 3600,
        trip_s=6 * 3600,
        arrival_utc=datetime(2026, 12, 22, 21, 0, tzinfo=UTC),
        low_mi=400.0,
        moderate_mi=0.0,
        high_mi=0.0,
        severe_mi=0.0,
        no_travel_mi=0.0,
        unknown_mi=0.0,
        average_risk=0.0,
    )
    return replace(base, **values)


def _summaries_out(*summaries: RouteSummary) -> list[RouteSummaryOut]:
    by_id = {f"route-{i}": s for i, s in enumerate(summaries)}
    evaluation = Evaluation(
        routes=tuple(
            EvaluatedRoute(replace(I70, id=route_id), (), (), summary)
            for route_id, summary in by_id.items()
        ),
        recommendation=recommend(by_id),
    )
    return [r.summary for r in routes_out(evaluation, lambda _: "America/Denver")]


def test_average_risk_reads_at_the_precision_it_was_ranked_at() -> None:
    lower, higher = _summaries_out(_summary(average_risk=0.1249), _summary(average_risk=0.1251))

    assert (lower.average_risk, higher.average_risk) == (0.12, 0.13)


@pytest.mark.parametrize(
    ("no_travel_mi", "shown"),
    [
        (0.049, 0.049),  # a sliver under 0.05 stays a sliver ("<0.1 mi"), never 0.05 ("0.1 mi")
        (0.000004, 0.000004),  # real road, however little, never reads as none
        (12.3449, 12.34),  # away from a tenth's edge, hundredths as before
        (150.496, 150.496),  # would read 151 whole miles at hundredths, 150 in truth
    ],
)
def test_miles_keep_the_digits_that_read_the_same_once_rounded_for_display(
    no_travel_mi: float, shown: float
) -> None:
    (summary,) = _summaries_out(_summary(no_travel_mi=no_travel_mi))

    assert summary.no_travel_mi == shown
