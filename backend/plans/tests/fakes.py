"""Stand-in providers for building Plans without a network."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.route import ProfilePoint, Route
from plans.services.trip import NamedPlace, Trip
from providers.errors import ProviderError

DENVER = NamedPlace("Denver, CO", LatLng(39.7392, -104.9903))
SALINA = NamedPlace("Salina, KS", LatLng(38.8403, -97.6114))
# 21 Dec 2026, 12:00 UTC = 05:00 MST in Denver.
NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
# Denver 08:00 MST on 22 Dec = 15:00 UTC.
DEPARTURE_UTC = datetime(2026, 12, 22, 15, 0, tzinfo=UTC)

LIVE_TRIP = Trip(
    origin=DENVER,
    destination=SALINA,
    departure_time=datetime(2026, 12, 22, 8, 0),
    load_weight_lb=42_000,
    tare_weight_lb=35_000,
    sampling_interval_mi=50,
    hours_of_service=True,
)

type RouteCall = tuple[LatLng, LatLng, int, datetime]
type ForecastCall = tuple[list[LatLng], datetime, datetime]

# A straight 400 mi drive east on I-70 in six hours, crossing from Mountain into Central time.
I70 = Route(
    id="route-1",
    label="via I-70 E",
    is_detour=False,
    polyline=(DENVER.location, SALINA.location),
    drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(400.0, 6 * 3600.0)),
)


@dataclass
class FakeRoutes:
    answer: Sequence[Route] = (I70,)
    error: ProviderError | None = None
    calls: list[RouteCall] = field(default_factory=list[RouteCall])

    async def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> Sequence[Route]:
        self.calls.append((origin, destination, gross_weight_lb, departure_utc))
        if self.error is not None:
            raise self.error
        return self.answer


def calm_series(start: datetime = DEPARTURE_UTC, hours: int = 72) -> HourlyForecast:
    """Calm, dry weather (Low everywhere) hourly from an hour before ``start``."""
    first = start - timedelta(hours=1)
    return HourlyForecast(
        hours_utc=tuple(first + timedelta(hours=h) for h in range(hours)),
        wind_mph=(12.0,) * hours,
        gust_mph=(20.0,) * hours,
        rain_in_per_h=(0.0,) * hours,
        snow_in_per_h=(0.0,) * hours,
        temperature_f=(30.0,) * hours,
        weather_code=(1,) * hours,
    )


@dataclass
class FakeForecasts:
    """Calm weather everywhere (``hours`` long from an hour before departure), except
    locations ``missing`` picks out, or a raised error."""

    error: Exception | None = None
    missing: Callable[[LatLng], bool] | None = None
    hours: int = 72
    series: HourlyForecast | None = None
    """The weather everywhere instead of calm."""
    calls: list[ForecastCall] = field(default_factory=list[ForecastCall])

    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> list[HourlyForecast | None]:
        self.calls.append((list(locations), start_utc, end_utc))
        if self.error is not None:
            raise self.error
        missing = self.missing
        series = self.series or calm_series(hours=self.hours)
        return [None if missing is not None and missing(p) else series for p in locations]
