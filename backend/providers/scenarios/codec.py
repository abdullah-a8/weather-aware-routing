"""The Scenario file format: compact, validated JSON (polylines encoded, forecasts columnar)."""

from datetime import UTC, date, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.route import ProfilePoint, Route
from providers.here.polyline import decode_polyline, encode_polyline
from providers.scenarios.model import Scenario, ScenarioInfo, ScenarioPlace, ScenarioTrip

_LOCAL_MINUTE = "%Y-%m-%dT%H:%M"
type _Column = tuple[float | None, ...]


class _Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class _Place(_Model):
    label: str
    lat: float
    lng: float


class _Trip(_Model):
    origin: _Place
    destination: _Place
    departure_time: str  # "YYYY-MM-DDTHH:MM" in the Origin's local time
    origin_time_zone: str
    load_weight_lb: int
    tare_weight_lb: int


class _Route(_Model):
    id: str
    label: str
    is_detour: bool
    polyline: str  # HERE flexible polyline, 5 decimal places
    # (road miles, drive seconds, polyline vertex or null), one per routing span end
    drive_profile: tuple[tuple[float, float, int | None], ...]


class _Series(_Model):
    wind_mph: _Column
    gust_mph: _Column
    rain_in_per_h: _Column
    snow_in_per_h: _Column
    temperature_f: _Column
    weather_code: tuple[int | None, ...]


class _Forecasts(_Model):
    start_utc: datetime  # the first hour stamp; every series is hourly from here
    cells: dict[str, _Series]  # by 0.25° forecast grid cell id


class _ScenarioFile(_Model):
    format: Literal[2]
    slug: str
    title: str
    description: str
    forecast_source: str
    forecast_date: date
    trip: _Trip
    routes: tuple[_Route, ...]
    forecasts: _Forecasts


def _place_out(place: ScenarioPlace) -> _Place:
    return _Place(label=place.label, lat=place.location.lat, lng=place.location.lng)


def _place_in(place: _Place) -> ScenarioPlace:
    return ScenarioPlace(place.label, LatLng(place.lat, place.lng))


def _series_out(forecast: HourlyForecast) -> _Series:
    def rounded(column: _Column) -> _Column:
        return tuple(None if v is None else round(v, 4) for v in column)

    return _Series(
        wind_mph=rounded(forecast.wind_mph),
        gust_mph=rounded(forecast.gust_mph),
        rain_in_per_h=rounded(forecast.rain_in_per_h),
        snow_in_per_h=rounded(forecast.snow_in_per_h),
        temperature_f=rounded(forecast.temperature_f),
        weather_code=forecast.weather_code,
    )


def _series_in(series: _Series, start_utc: datetime) -> HourlyForecast:
    return HourlyForecast(
        hours_utc=tuple(start_utc + timedelta(hours=i) for i in range(len(series.wind_mph))),
        wind_mph=series.wind_mph,
        gust_mph=series.gust_mph,
        rain_in_per_h=series.rain_in_per_h,
        snow_in_per_h=series.snow_in_per_h,
        temperature_f=series.temperature_f,
        weather_code=series.weather_code,
    )


def scenario_to_json(scenario: Scenario) -> str:
    """The Scenario as file contents. All series must start at the same hour."""
    info, trip = scenario.info, scenario.info.trip
    starts = {f.hours_utc[0] for f in scenario.forecasts.values()}
    if len(starts) > 1:
        raise ValueError("every recorded series must start at the same hour")
    start = starts.pop() if starts else trip.departure_utc
    document = _ScenarioFile(
        format=2,
        slug=info.slug,
        title=info.title,
        description=info.description,
        forecast_source=info.forecast_source,
        forecast_date=info.forecast_date,
        trip=_Trip(
            origin=_place_out(trip.origin),
            destination=_place_out(trip.destination),
            departure_time=trip.departure_time.strftime(_LOCAL_MINUTE),
            origin_time_zone=trip.origin_time_zone,
            load_weight_lb=trip.load_weight_lb,
            tare_weight_lb=trip.tare_weight_lb,
        ),
        routes=tuple(
            _Route(
                id=r.id,
                label=r.label,
                is_detour=r.is_detour,
                polyline=encode_polyline(r.polyline),
                drive_profile=tuple((p.distance_mi, p.drive_s, p.vertex) for p in r.drive_profile),
            )
            for r in scenario.routes
        ),
        forecasts=_Forecasts(
            start_utc=start.astimezone(UTC),
            cells={cell: _series_out(f) for cell, f in sorted(scenario.forecasts.items())},
        ),
    )
    return document.model_dump_json() + "\n"


def scenario_from_json(text: str | bytes) -> Scenario:
    """Parse and validate file contents into domain objects."""
    document = _ScenarioFile.model_validate_json(text)
    trip = document.trip
    start = document.forecasts.start_utc.astimezone(UTC)
    return Scenario(
        info=ScenarioInfo(
            slug=document.slug,
            title=document.title,
            description=document.description,
            forecast_source=document.forecast_source,
            forecast_date=document.forecast_date,
            trip=ScenarioTrip(
                origin=_place_in(trip.origin),
                destination=_place_in(trip.destination),
                departure_time=datetime.strptime(trip.departure_time, _LOCAL_MINUTE),
                origin_time_zone=trip.origin_time_zone,
                load_weight_lb=trip.load_weight_lb,
                tare_weight_lb=trip.tare_weight_lb,
            ),
        ),
        routes=tuple(
            Route(
                id=r.id,
                label=r.label,
                is_detour=r.is_detour,
                polyline=decode_polyline(r.polyline),
                drive_profile=tuple(
                    ProfilePoint(mi, s, vertex) for mi, s, vertex in r.drive_profile
                ),
            )
            for r in document.routes
        ),
        forecasts={cell: _series_in(s, start) for cell, s in document.forecasts.cells.items()},
    )
