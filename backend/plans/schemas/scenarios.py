"""The Scenario list of ``GET /scenarios``."""

from datetime import date

from ninja import Field, Schema

from plans.schemas.plan import PlaceOut
from providers.scenarios.model import ScenarioInfo, ScenarioPlace


class ScenarioTripOut(Schema):
    origin: PlaceOut
    destination: PlaceOut
    departure_time: str = Field(description="Origin-local 'YYYY-MM-DDTHH:MM'.")
    origin_time_zone: str
    load_weight_lb: int
    tare_weight_lb: int


class ScenarioOut(Schema):
    slug: str
    title: str
    description: str
    forecast_source: str
    forecast_date: date
    trip: ScenarioTripOut


def _place(place: ScenarioPlace) -> PlaceOut:
    return PlaceOut(label=place.label, lat=place.location.lat, lng=place.location.lng)


def scenario_out(info: ScenarioInfo) -> ScenarioOut:
    trip = info.trip
    return ScenarioOut(
        slug=info.slug,
        title=info.title,
        description=info.description,
        forecast_source=info.forecast_source,
        forecast_date=info.forecast_date,
        trip=ScenarioTripOut(
            origin=_place(trip.origin),
            destination=_place(trip.destination),
            departure_time=trip.departure_time.strftime("%Y-%m-%dT%H:%M"),
            origin_time_zone=trip.origin_time_zone,
            load_weight_lb=trip.load_weight_lb,
            tare_weight_lb=trip.tare_weight_lb,
        ),
    )
