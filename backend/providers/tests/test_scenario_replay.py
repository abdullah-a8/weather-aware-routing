from datetime import UTC, date, datetime, timedelta

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import CORRIDOR_STEP_DEG, FORECAST_STEP_DEG, snap
from domain.route import ProfilePoint, Route
from providers.scenarios.codec import scenario_from_json, scenario_to_json
from providers.scenarios.model import Scenario, ScenarioInfo, ScenarioPlace, ScenarioTrip

START = datetime(2026, 3, 12, 14, tzinfo=UTC)
ROUTE = Route(
    id="route-1",
    label="via I-80 W",
    is_detour=False,
    polyline=(
        LatLng(41.31144, -105.59111),
        LatLng(41.6, -106.2),
        LatLng(41.79107, -107.23867),
    ),
    # Road miles pinned to polyline points where known, as HERE's span offsets give them.
    drive_profile=(
        ProfilePoint(0.0, 0.0, vertex=0),
        ProfilePoint(40.25, 2400.0),
        ProfilePoint(51.0, 3000.0, vertex=1),
        ProfilePoint(99.5, 5583.0, vertex=2),
    ),
)


def _series(wind: float) -> HourlyForecast:
    return HourlyForecast(
        hours_utc=(START, START + timedelta(hours=1)),
        wind_mph=(wind, None),
        gust_mph=(wind + 10, 61.2),
        rain_in_per_h=(0.0, 0.012),
        snow_in_per_h=(0.157, 0.0),
        temperature_f=(28.4, None),
        weather_code=(73, 3),
    )


ARLINGTON = snap(LatLng(41.6, -106.2), FORECAST_STEP_DEG)
CORRIDOR_NODE = snap(LatLng(42.0, -107.0), CORRIDOR_STEP_DEG)
SCENARIO = Scenario(
    info=ScenarioInfo(
        slug="wyoming-wind",
        title="High wind on I-80",
        description="A wind storm.",
        forecast_source="Open-Meteo Historical Forecast API",
        forecast_date=date(2026, 3, 12),
        trip=ScenarioTrip(
            origin=ScenarioPlace("Laramie, WY", LatLng(41.3114, -105.5911)),
            destination=ScenarioPlace("Rawlins, WY", LatLng(41.7911, -107.2387)),
            departure_time=datetime(2026, 3, 12, 8, 0),
            origin_time_zone="America/Denver",
            load_weight_lb=45_000,
            tare_weight_lb=35_000,
        ),
    ),
    routes=(ROUTE,),
    forecasts={
        snap(ARLINGTON.centre, FORECAST_STEP_DEG).id: _series(52.0),
        snap(CORRIDOR_NODE.centre, FORECAST_STEP_DEG).id: _series(30.0),
    },
)


def test_departure_time_is_origin_local_and_converts_to_utc() -> None:
    # 8:00 in Laramie on 12 March 2026 is daylight time (UTC-6): 14:00 UTC.
    assert SCENARIO.info.trip.departure_utc == datetime(2026, 3, 12, 14, 0, tzinfo=UTC)


def test_a_scenario_survives_the_round_trip_through_its_file_format() -> None:
    assert scenario_from_json(scenario_to_json(SCENARIO)) == SCENARIO


async def test_replayed_routes_are_the_recorded_ones() -> None:
    routes = await SCENARIO.route_provider().routes(
        LatLng(0.0, 0.0),
        LatLng(1.0, 1.0),
        gross_weight_lb=80_000,
        departure_utc=START,
    )

    assert list(routes) == [ROUTE]


async def test_replayed_forecasts_are_looked_up_by_forecast_grid_cell() -> None:
    inside_arlington_cell = LatLng(ARLINGTON.centre.lat + 0.1, ARLINGTON.centre.lng - 0.1)

    forecasts = await SCENARIO.forecast_provider().hourly_forecasts(
        [inside_arlington_cell, CORRIDOR_NODE.centre, LatLng(30.0, -90.0)],
        start_utc=START,
        end_utc=START + timedelta(hours=1),
    )

    assert [f.wind_mph[0] if f else None for f in forecasts] == [52.0, 30.0, None]
