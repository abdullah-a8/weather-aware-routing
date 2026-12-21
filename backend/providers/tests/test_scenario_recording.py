from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, corridor_cells, snap
from domain.route import ProfilePoint, Route
from providers.scenarios.model import ScenarioInfo, ScenarioPlace, ScenarioTrip
from providers.scenarios.recording import record_scenario

MI_PER_DEG_LAT = 69.093419
# Departs 8:20 Mountain Standard Time (UTC-7), 15:20 UTC.
TRIP = ScenarioTrip(
    origin=ScenarioPlace("South", LatLng(40.0, -100.0)),
    destination=ScenarioPlace("North", LatLng(40.0 + 100 / MI_PER_DEG_LAT, -100.0)),
    departure_time=datetime(2026, 1, 10, 8, 20),
    origin_time_zone="America/Denver",
    load_weight_lb=45_000,
    tare_weight_lb=35_000,
)
INFO = ScenarioInfo(
    slug="test",
    title="Test",
    description="A test Scenario.",
    forecast_source="test",
    forecast_date=date(2026, 1, 10),
    trip=TRIP,
)
NORTHBOUND = Route(
    id="route-1",
    label="via US-83 N",
    is_detour=False,
    polyline=(TRIP.origin.location, TRIP.destination.location),
    drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(100.0, 7200.0)),
)


class _Routes:
    def __init__(self, route: Route = NORTHBOUND) -> None:
        self.asked: list[tuple[int, datetime]] = []
        self._route = route

    async def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> Sequence[Route]:
        self.asked.append((gross_weight_lb, departure_utc))
        return [self._route]


class _Forecasts:
    def __init__(self) -> None:
        self.locations: list[LatLng] = []
        self.window: tuple[datetime, datetime] | None = None

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> Sequence[HourlyForecast | None]:
        self.locations = list(locations)
        self.window = (start_utc, end_utc)
        hours = int((end_utc - start_utc) / timedelta(hours=1)) + 1
        series = HourlyForecast(
            hours_utc=tuple(start_utc + timedelta(hours=h) for h in range(hours)),
            wind_mph=(10.0,) * hours,
            gust_mph=(20.0,) * hours,
            rain_in_per_h=(0.0,) * hours,
            snow_in_per_h=(0.0,) * hours,
            temperature_f=(30.0,) * hours,
            weather_code=(3,) * hours,
        )
        # The last location could not be fetched.
        return [series] * (len(locations) - 1) + [None]


async def test_records_the_trips_routes_and_the_forecast_for_every_cell_it_can_need() -> None:
    routes, forecasts = _Routes(), _Forecasts()

    scenario = await record_scenario(INFO, routes=routes, forecasts=forecasts)

    assert scenario.info == INFO
    assert scenario.routes == (NORTHBOUND,)
    assert routes.asked == [(80_000, datetime(2026, 1, 10, 15, 20, tzinfo=UTC))]
    # From the hour before departure to an hour past Forecast Hour 48 (the 2 h trip ends
    # long before it).
    assert forecasts.window == (
        datetime(2026, 1, 10, 14, 0, tzinfo=UTC),
        datetime(2026, 1, 12, 16, 20, tzinfo=UTC),
    )
    asked_cells = {snap(p, FORECAST_STEP_DEG).id for p in forecasts.locations}
    # Every 10-mile Checkpoint (which includes the 25 and 50 mile ones' lines) ...
    for mile in range(0, 101, 10):
        point = LatLng(40.0 + mile / MI_PER_DEG_LAT, -100.0)
        assert snap(point, FORECAST_STEP_DEG).id in asked_cells
    # ... and every Corridor node, each asked once.
    for cell in corridor_cells([NORTHBOUND.polyline]):
        assert snap(cell.centre, FORECAST_STEP_DEG).id in asked_cells
    assert len(forecasts.locations) == len(asked_cells)
    # A cell that could not be fetched is left out, so it replays as Unknown.
    assert len(scenario.forecasts) == len(asked_cells) - 1


async def test_a_trip_arriving_after_forecast_hour_48_is_recorded_until_an_hour_past_arrival() -> (
    None
):
    # 29 h of driving with Hours of Service: drive 8, break 0.5, drive 3, rest 10, twice
    # (22 h of driving in 43 h), then 7 h more: arrival 50 h after departure.
    long_haul = Route(
        id="route-1",
        label="via US-83 N",
        is_detour=False,
        polyline=NORTHBOUND.polyline,
        drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(100.0, 29 * 3600.0)),
    )
    forecasts = _Forecasts()

    await record_scenario(INFO, routes=_Routes(long_haul), forecasts=forecasts)

    assert forecasts.window == (
        datetime(2026, 1, 10, 14, 0, tzinfo=UTC),
        datetime(2026, 1, 12, 18, 20, tzinfo=UTC),  # 15:20 UTC + 50 h + 1 h
    )
