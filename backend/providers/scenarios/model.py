"""A Scenario: a fixed Trip with recorded real routes and a recorded real storm forecast."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.grid import FORECAST_STEP_DEG, snap
from domain.route import Route


@dataclass(frozen=True, slots=True)
class ScenarioPlace:
    label: str
    location: LatLng


@dataclass(frozen=True, slots=True)
class ScenarioTrip:
    """The Trip a Scenario replays; ``departure_time`` is naive, in the Origin's local time."""

    origin: ScenarioPlace
    destination: ScenarioPlace
    departure_time: datetime
    origin_time_zone: str
    load_weight_lb: int
    tare_weight_lb: int

    @property
    def departure_utc(self) -> datetime:
        local = self.departure_time.replace(tzinfo=ZoneInfo(self.origin_time_zone))
        return local.astimezone(UTC)


@dataclass(frozen=True, slots=True)
class ScenarioInfo:
    """What a Scenario is, for listing: where the recorded forecast comes from and its Trip."""

    slug: str
    title: str
    description: str
    forecast_source: str
    forecast_date: date
    trip: ScenarioTrip


class ReplayRouteProvider:
    """``RouteProvider`` that answers every request with the Scenario's recorded Routes."""

    def __init__(self, routes: Sequence[Route]) -> None:
        self._routes = tuple(routes)

    async def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> Sequence[Route]:
        return self._routes


class ReplayForecastProvider:
    """``ForecastProvider`` serving recorded series by forecast grid cell id.

    Each location is snapped to the 0.25° forecast grid exactly as the live path snaps
    Checkpoints (``domain.grid.snap`` and ``GridCell.id``). Corridor nodes (0.25° or a
    multiple) are 0.25° nodes too, so they resolve to the same ids. Cells that were not
    recorded are ``None``.
    """

    def __init__(self, forecasts: Mapping[str, HourlyForecast]) -> None:
        self._forecasts = dict(forecasts)

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> Sequence[HourlyForecast | None]:
        return [self._forecasts.get(snap(p, FORECAST_STEP_DEG).id) for p in locations]


@dataclass(frozen=True, slots=True)
class Scenario:
    info: ScenarioInfo
    routes: tuple[Route, ...]
    forecasts: Mapping[str, HourlyForecast]
    """Recorded hourly series keyed by 0.25° forecast grid cell id."""

    def route_provider(self) -> ReplayRouteProvider:
        return ReplayRouteProvider(self.routes)

    def forecast_provider(self) -> ReplayForecastProvider:
        return ReplayForecastProvider(self.forecasts)
