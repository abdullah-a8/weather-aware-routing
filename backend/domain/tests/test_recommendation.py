import random
from datetime import UTC, datetime

import pytest
from hypothesis import given
from hypothesis import strategies as st

from domain.recommendation import Comparison, Criterion, recommend
from domain.summary import RouteSummary

H = 3600.0


def _summary(
    *,
    no_travel: float = 0.0,
    severe: float = 0.0,
    high: float = 0.0,
    average: float | None = 0.5,
    trip_h: float = 10.0,
) -> RouteSummary:
    return RouteSummary(
        distance_mi=500.0,
        drive_s=trip_h * H,
        trip_s=trip_h * H,
        arrival_utc=datetime(2026, 1, 11, tzinfo=UTC),
        low_mi=100.0,
        moderate_mi=0.0,
        high_mi=high,
        severe_mi=severe,
        no_travel_mi=no_travel,
        unknown_mi=0.0,
        average_risk=average,
    )


@pytest.mark.parametrize(
    ("worse", "better", "criterion"),
    [
        (_summary(no_travel=5.0), _summary(severe=200.0, high=200.0), Criterion.NO_TRAVEL_MILES),
        (_summary(severe=25.0), _summary(severe=12.5, high=300.0), Criterion.SEVERE_MILES),
        (_summary(high=25.0), _summary(high=10.0, average=3.0), Criterion.HIGH_MILES),
        (_summary(average=1.25), _summary(average=1.24, trip_h=30.0), Criterion.AVERAGE_RISK),
        (_summary(trip_h=12.0), _summary(trip_h=11.5), Criterion.TRIP_TIME),
    ],
)
def test_routes_are_compared_criterion_by_criterion(
    worse: RouteSummary, better: RouteSummary, criterion: Criterion
) -> None:
    recommendation = recommend({"a": worse, "b": better})

    assert recommendation.route_id == "b"
    assert recommendation.deciding_criterion is criterion
    assert recommendation.comparisons == (Comparison(route_id="a", criterion=criterion),)
    assert recommendation.ranking == ("b", "a")


def test_float_noise_in_miles_never_decides() -> None:
    # 10.04 and 9.96 both round to 10.0 Severe miles, so High miles decide.
    recommendation = recommend(
        {"a": _summary(severe=9.96, high=30.0), "b": _summary(severe=10.04, high=20.0)}
    )

    assert recommendation.route_id == "b"
    assert recommendation.deciding_criterion is Criterion.HIGH_MILES


def test_a_sliver_of_no_travel_miles_loses_to_a_route_with_none() -> None:
    # A 25.04 mi Route ending in No Travel at its Destination (0.02 mi of Coverage, which
    # rounds to 0.0) against an all-Low 26 mi Route that takes longer: open road wins.
    sliver = _summary(no_travel=0.02, average=0.0, trip_h=0.50)
    clear = _summary(average=0.0, trip_h=0.52)

    recommendation = recommend({"sliver": sliver, "clear": clear})

    assert recommendation.route_id == "clear"
    assert recommendation.deciding_criterion is Criterion.NO_TRAVEL_MILES
    assert recommendation.no_safe_route is False


@pytest.mark.parametrize(
    ("sliver", "criterion"),
    [
        (_summary(severe=0.04), Criterion.SEVERE_MILES),
        (_summary(high=0.04), Criterion.HIGH_MILES),
    ],
)
def test_a_sliver_of_severe_or_high_miles_loses_to_a_route_with_none(
    sliver: RouteSummary, criterion: Criterion
) -> None:
    recommendation = recommend({"sliver": sliver, "clear": _summary(trip_h=20.0)})

    assert recommendation.route_id == "clear"
    assert recommendation.deciding_criterion is criterion


def test_every_route_with_a_sliver_of_no_travel_miles_is_no_safe_route() -> None:
    recommendation = recommend({"a": _summary(no_travel=0.02), "b": _summary(no_travel=0.04)})

    assert recommendation.no_safe_route is True


def test_float_noise_in_average_risk_never_decides() -> None:
    recommendation = recommend(
        {"a": _summary(average=1.2349, trip_h=11.0), "b": _summary(average=1.2251, trip_h=10.0)}
    )

    assert recommendation.route_id == "b"
    assert recommendation.deciding_criterion is Criterion.TRIP_TIME


def test_a_route_without_average_risk_ranks_last_on_that_key() -> None:
    recommendation = recommend(
        {"unknown": _summary(average=None, trip_h=5.0), "stormy": _summary(average=2.9)}
    )

    assert recommendation.route_id == "stormy"
    assert recommendation.deciding_criterion is Criterion.AVERAGE_RISK


def test_all_routes_without_average_risk_fall_through_to_trip_time() -> None:
    recommendation = recommend(
        {"a": _summary(average=None, trip_h=12.0), "b": _summary(average=None, trip_h=11.0)}
    )

    assert recommendation.route_id == "b"
    assert recommendation.deciding_criterion is Criterion.TRIP_TIME


def test_each_other_route_is_explained_by_what_put_it_behind() -> None:
    recommendation = recommend(
        {
            "slow": _summary(trip_h=14.0),
            "best": _summary(trip_h=12.0),
            "stormy": _summary(severe=40.0, trip_h=9.0),
        }
    )

    assert recommendation.route_id == "best"
    assert recommendation.ranking == ("best", "slow", "stormy")
    assert recommendation.comparisons == (
        Comparison(route_id="slow", criterion=Criterion.TRIP_TIME),
        Comparison(route_id="stormy", criterion=Criterion.SEVERE_MILES),
    )


def test_a_single_route_is_recommended_with_nothing_to_compare() -> None:
    recommendation = recommend({"only": _summary()})

    assert recommendation.route_id == "only"
    assert recommendation.deciding_criterion is None
    assert recommendation.comparisons == ()
    assert recommendation.no_safe_route is False


def test_a_complete_tie_keeps_the_first_route_and_names_no_criterion() -> None:
    recommendation = recommend({"first": _summary(), "second": _summary()})

    assert recommendation.route_id == "first"
    assert recommendation.deciding_criterion is None


def test_when_every_route_has_no_travel_miles_one_is_still_recommended_as_no_safe_route() -> None:
    recommendation = recommend({"a": _summary(no_travel=30.0), "b": _summary(no_travel=12.5)})

    assert recommendation.route_id == "b"
    assert recommendation.no_safe_route is True


def test_one_route_free_of_no_travel_miles_means_a_safe_route_exists() -> None:
    recommendation = recommend({"a": _summary(no_travel=30.0), "b": _summary(severe=300.0)})

    assert recommendation.no_safe_route is False


def test_there_must_be_a_route_to_recommend() -> None:
    with pytest.raises(ValueError, match="route"):
        recommend({})


_summaries = st.builds(
    _summary,
    no_travel=st.sampled_from([0.0, 12.5, 25.0]),
    severe=st.sampled_from([0.0, 12.5, 25.0]),
    high=st.sampled_from([0.0, 12.5]),
    average=st.one_of(st.none(), st.sampled_from([0.5, 1.0, 2.0])),
    trip_h=st.sampled_from([10.0, 11.0]),
)


@given(st.lists(_summaries, min_size=1, max_size=5), st.randoms())
def test_the_recommended_route_does_not_depend_on_listing_order(
    summaries: list[RouteSummary], rng: random.Random
) -> None:
    named = {f"r{i}": s for i, s in enumerate(summaries)}
    shuffled_names = list(named)
    rng.shuffle(shuffled_names)

    first = recommend(named)
    second = recommend({name: named[name] for name in shuffled_names})

    assert sorted(first.ranking) == sorted(named)
    assert named[second.route_id] == named[first.route_id]


_miles = st.one_of(st.just(0.0), st.floats(min_value=0.001, max_value=500.0))


@given(
    clear=st.builds(
        _summary,
        severe=_miles,
        high=_miles,
        average=st.one_of(st.none(), st.floats(min_value=0.0, max_value=4.0)),
        trip_h=st.floats(min_value=1.0, max_value=60.0),
    ),
    closed=st.builds(
        _summary,
        no_travel=st.floats(min_value=0.001, max_value=500.0),
        severe=_miles,
        high=_miles,
        average=st.one_of(st.none(), st.floats(min_value=0.0, max_value=4.0)),
        trip_h=st.floats(min_value=1.0, max_value=60.0),
    ),
)
def test_a_route_without_no_travel_miles_never_ranks_below_one_with_some(
    clear: RouteSummary, closed: RouteSummary
) -> None:
    for summaries in ({"clear": clear, "closed": closed}, {"closed": closed, "clear": clear}):
        recommendation = recommend(summaries)

        assert recommendation.ranking == ("clear", "closed")
        assert recommendation.no_safe_route is False
