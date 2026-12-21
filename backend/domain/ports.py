"""Interfaces the providers implement: routing, forecasts and place search (ADR 0009)."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.route import Route


@dataclass(frozen=True, slots=True)
class Place:
    """A place search suggestion."""

    id: str
    label: str
    location: LatLng


class RouteProvider(Protocol):
    async def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        gross_weight_lb: int,
        departure_utc: datetime,
    ) -> Sequence[Route]:
        """Candidate truck Routes, best first."""
        ...


class ForecastProvider(Protocol):
    async def hourly_forecasts(
        self, locations: Sequence[LatLng], *, start_utc: datetime, end_utc: datetime
    ) -> Sequence[HourlyForecast | None]:
        """One hourly series per location, in order, covering at least ``start_utc`` to
        ``end_utc`` where the forecast reaches; ``None`` for a location that failed.
        """
        ...


class PlaceSearch(Protocol):
    async def suggest(self, query: str) -> Sequence[Place]:
        """Places matching ``query``, best first."""
        ...
