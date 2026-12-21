"""The ports are structural: these fakes type-check against them under pyright strict."""

from collections.abc import Sequence
from datetime import UTC, datetime

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.ports import ForecastProvider, Place, PlaceSearch, RouteProvider
from domain.route import ProfilePoint, Route

ROUTE = Route(
    id="r1",
    label="Main",
    is_detour=False,
    polyline=(LatLng(40.0, -100.0), LatLng(41.0, -100.0)),
    drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(69.0, 3600.0)),
)


class _OneRoute:
    async def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> Sequence[Route]:
        return [ROUTE]


class _NoForecasts:
    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> Sequence[HourlyForecast | None]:
        return [None for _ in locations]


class _Echo:
    async def suggest(self, query: str) -> Sequence[Place]:
        return [Place(id="p1", label=query, location=LatLng(40.0, -100.0))]


async def test_fakes_satisfy_the_ports() -> None:
    routing: RouteProvider = _OneRoute()
    forecasts: ForecastProvider = _NoForecasts()
    places: PlaceSearch = _Echo()
    when = datetime(2026, 1, 10, tzinfo=UTC)

    found = await routing.routes(
        LatLng(40.0, -100.0), LatLng(41.0, -100.0), gross_weight_lb=80_000, departure_utc=when
    )
    series = await forecasts.hourly_forecasts([LatLng(40.0, -100.0)], start_utc=when, end_utc=when)
    suggestions = await places.suggest("Denver")

    assert found == [ROUTE]
    assert series == [None]
    assert [s.label for s in suggestions] == ["Denver"]
