"""The recorded Scenarios load, replay offline and give the headline results we observed."""

from datetime import UTC, datetime

import pytest

from domain.corridor import corridor_frames
from domain.evaluation import Evaluation, TripParameters, evaluate_routes, schedule_route
from domain.forecast import HourlyForecast
from domain.grid import FORECAST_STEP_DEG, corridor_cells, snap
from domain.recommendation import Criterion
from providers.scenarios.definitions import HURRICANE_FRANCINE_RAIN, WYOMING_HIGH_WIND
from providers.scenarios.model import Scenario, ScenarioInfo
from providers.scenarios.registry import UnknownScenarioError, get_scenario, list_scenarios


async def _evaluate(
    scenario: Scenario, *, interval_mi: float = 25.0, hours_of_service: bool = True
) -> Evaluation:
    """Evaluate the Scenario the way the live path does: fetch each Checkpoint's grid cell
    through the forecast port, then look forecasts up by cell."""
    trip = scenario.info.trip
    parameters = TripParameters(
        departure_utc=trip.departure_utc,
        load_weight_lb=trip.load_weight_lb,
        sampling_interval_mi=interval_mi,
        hours_of_service=hours_of_service,
    )
    routes = await scenario.route_provider().routes(
        trip.origin.location,
        trip.destination.location,
        gross_weight_lb=trip.load_weight_lb + trip.tare_weight_lb,
        departure_utc=trip.departure_utc,
    )
    cells = sorted(
        {
            snap(c.location, FORECAST_STEP_DEG)
            for route in routes
            for c in schedule_route(route, parameters).checkpoints
        }
    )
    series = await scenario.forecast_provider().hourly_forecasts(
        [cell.centre for cell in cells], start_utc=trip.departure_utc, end_utc=trip.departure_utc
    )
    by_cell: dict[str, HourlyForecast | None] = {
        cell.id: forecast for cell, forecast in zip(cells, series, strict=True)
    }
    return evaluate_routes(
        routes, parameters, lambda point: by_cell[snap(point, FORECAST_STEP_DEG).id]
    )


def test_both_scenarios_are_listed_with_the_trips_they_replay() -> None:
    assert [s.slug for s in list_scenarios()] == [
        "wyoming-high-wind",
        "hurricane-francine-rain",
    ]
    wind = list_scenarios()[0]
    assert wind.trip.departure_utc == datetime(2026, 3, 12, 14, 0, tzinfo=UTC)  # 8:00 MDT
    assert wind.trip.load_weight_lb == 45_000


@pytest.mark.parametrize("info", [WYOMING_HIGH_WIND, HURRICANE_FRANCINE_RAIN])
def test_each_recorded_file_matches_its_definition(info: ScenarioInfo) -> None:
    assert get_scenario(info.slug).info == info


def test_an_unknown_slug_is_an_error() -> None:
    with pytest.raises(UnknownScenarioError):
        get_scenario("sunny-day")


def test_wyoming_replays_three_real_routes_across_the_rockies() -> None:
    routes = get_scenario("wyoming-high-wind").routes

    assert [(r.id, r.label, r.is_detour) for r in routes] == [
        ("route-1", "via I-80 W", False),
        ("route-2", "via I-70 W", False),
        ("route-3", "via US-40 W", False),
    ]


async def test_wyoming_wind_steers_the_heavy_load_off_the_fastest_route() -> None:
    evaluation = await _evaluate(get_scenario("wyoming-high-wind"))

    i80, i70, us40 = (r.summary for r in evaluation.routes)
    # Sustained 45-51 mph across southern Wyoming: No Travel and Severe for 45,000 lb.
    assert (round(i80.no_travel_mi, 1), round(i80.severe_mi, 1)) == (75.0, 100.0)
    assert round(i80.distance_mi, 3) == 534.803  # HERE's road miles
    assert (i70.no_travel_mi, i70.severe_mi, i70.high_mi) == (0.0, 0.0, 0.0)
    assert (us40.no_travel_mi, us40.severe_mi, us40.high_mi) == (0.0, 0.0, 0.0)
    assert i80.drive_s < i70.drive_s < us40.drive_s
    recommendation = evaluation.recommendation
    assert recommendation.route_id == "route-2"  # I-70, not the fastest I-80
    assert recommendation.ranking == ("route-2", "route-3", "route-1")
    assert recommendation.deciding_criterion is Criterion.AVERAGE_RISK
    assert not recommendation.no_safe_route


def test_francine_tops_up_two_here_routes_with_a_detour() -> None:
    routes = get_scenario("hurricane-francine-rain").routes

    assert [(r.id, r.label, r.is_detour) for r in routes] == [
        ("route-1", "via I-10 E", False),
        ("route-2", "via US-90 E", False),
        ("route-3", "Detour via Lecompte, LA", True),
    ]


async def test_francine_rain_makes_the_coastal_route_and_the_detour_no_travel() -> None:
    evaluation = await _evaluate(get_scenario("hurricane-francine-rain"))

    i10, us90, detour = (r.summary for r in evaluation.routes)
    assert (i10.no_travel_mi, round(i10.severe_mi, 1)) == (0.0, 36.3)
    assert (round(us90.no_travel_mi, 1), round(us90.severe_mi, 1)) == (50.0, 35.3)
    assert round(detour.no_travel_mi, 1) == 47.9
    governing = {
        c.risk.governing_factor.value
        for route in evaluation.routes
        for c in route.checkpoints
        if c.risk is not None and c.level is not None and c.level.value >= 3
    }
    assert governing == {"rain"}
    recommendation = evaluation.recommendation
    assert recommendation.route_id == "route-1"
    assert recommendation.deciding_criterion is Criterion.NO_TRAVEL_MILES


# Placing Checkpoints in HERE road miles moved three Wyoming Checkpoints (I-80 miles 190 and
# 420 at 10 mi, I-70 mile 250 at every interval) into 0.25° cells the recording never asked
# for. Only a new recording can fill them (``python -m providers.scenarios.record``); until
# then they replay as Unknown, as any unrecorded cell does.
_WYOMING_GAPS = pytest.mark.xfail(
    strict=True, reason="three Wyoming cells were not recorded; re-record the Scenario"
)


@pytest.mark.parametrize(
    "slug",
    [pytest.param("wyoming-high-wind", marks=_WYOMING_GAPS), "hurricane-francine-rain"],
)
@pytest.mark.parametrize("interval_mi", [10.0, 25.0, 50.0])
@pytest.mark.parametrize("hours_of_service", [True, False])
async def test_every_checkpoint_has_a_recorded_forecast(
    slug: str, interval_mi: float, hours_of_service: bool
) -> None:
    evaluation = await _evaluate(
        get_scenario(slug), interval_mi=interval_mi, hours_of_service=hours_of_service
    )

    assert all(r.summary.unknown_mi == 0.0 for r in evaluation.routes)


async def test_wyomings_unrecorded_cells_are_the_known_three_and_no_more() -> None:
    gaps: set[tuple[str, int]] = set()
    for interval_mi in (10.0, 25.0, 50.0):
        evaluation = await _evaluate(get_scenario("wyoming-high-wind"), interval_mi=interval_mi)
        gaps |= {
            (route.route.id, round(c.checkpoint.mile))
            for route in evaluation.routes
            for c in route.checkpoints
            if c.is_unknown
        }

    assert gaps == {("route-1", 190), ("route-1", 420), ("route-2", 250)}


@pytest.mark.parametrize("slug", ["wyoming-high-wind", "hurricane-francine-rain"])
async def test_every_corridor_point_has_weather_for_forecast_hours_0_to_48(slug: str) -> None:
    scenario = get_scenario(slug)
    trip = scenario.info.trip
    nodes = [c.centre for c in corridor_cells(r.polyline for r in scenario.routes)]

    series = await scenario.forecast_provider().hourly_forecasts(
        nodes, start_utc=trip.departure_utc, end_utc=trip.departure_utc
    )

    for forecast in series:
        frames = corridor_frames(
            forecast, departure_utc=trip.departure_utc, load_weight_lb=trip.load_weight_lb
        )
        assert all(frame.level is not None for frame in frames)
