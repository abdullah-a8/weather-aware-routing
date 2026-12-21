"""The Scenarios we replay: each a fixed Trip timed to meet a real, recorded storm."""

from datetime import date, datetime

from domain.geo import LatLng
from providers.scenarios.model import ScenarioInfo, ScenarioPlace, ScenarioTrip

FORECAST_SOURCE = "Open-Meteo Historical Forecast API (archived best-match model forecasts)"

WYOMING_HIGH_WIND = ScenarioInfo(
    slug="wyoming-high-wind",
    title="High wind on I-80 in southern Wyoming",
    description=(
        "Denver to Salt Lake City with a 45,000 lb load on 12 March 2026, when a wind storm "
        "drove sustained winds of 45-55 mph across I-80 between Laramie and Rawlins."
    ),
    forecast_source=FORECAST_SOURCE,
    forecast_date=date(2026, 3, 12),
    trip=ScenarioTrip(
        origin=ScenarioPlace("Denver, CO", LatLng(39.7392, -104.9903)),
        destination=ScenarioPlace("Salt Lake City, UT", LatLng(40.7608, -111.891)),
        departure_time=datetime(2026, 3, 12, 8, 0),
        origin_time_zone="America/Denver",
        load_weight_lb=45_000,
        tare_weight_lb=35_000,
    ),
)

HURRICANE_FRANCINE_RAIN = ScenarioInfo(
    slug="hurricane-francine-rain",
    title="Hurricane Francine rain on the Gulf Coast",
    description=(
        "Houston to New Orleans with a 45,000 lb load on 11 September 2024, the day Hurricane "
        "Francine came ashore in Louisiana with rain bands of more than an inch an hour."
    ),
    forecast_source=FORECAST_SOURCE,
    forecast_date=date(2024, 9, 11),
    trip=ScenarioTrip(
        origin=ScenarioPlace("Houston, TX", LatLng(29.7604, -95.3698)),
        destination=ScenarioPlace("New Orleans, LA", LatLng(29.9511, -90.0715)),
        departure_time=datetime(2024, 9, 11, 7, 0),
        origin_time_zone="America/Chicago",
        load_weight_lb=45_000,
        tare_weight_lb=35_000,
    ),
)

SCENARIOS = {s.slug: s for s in (WYOMING_HIGH_WIND, HURRICANE_FRANCINE_RAIN)}
