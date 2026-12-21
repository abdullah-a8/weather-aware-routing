"""HERE Geocoding & Search: US place suggestions and the town nearest a point (ADR 0007)."""

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from domain.geo import LatLng
from providers.errors import ProviderUnavailableError
from providers.http import get_json

HERE_REVGEOCODE_URL = "https://revgeocode.search.hereapi.com/v1/revgeocode"
SERVICE = "HERE search"
TOWN_RADIUS_M = 40_000


class _Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class _Address(_Model):
    label: str = ""
    city: str | None = None
    state_code: str | None = Field(default=None, alias="stateCode")


class _Item(_Model):
    address: _Address


class _Items(_Model):
    items: tuple[_Item, ...] = ()


def _coordinates(point: LatLng) -> str:
    return f"{point.lat:.5f},{point.lng:.5f}"


class HerePlaceSearch:
    """``PlaceSearch`` and town lookup backed by HERE Geocoding & Search v7."""

    def __init__(
        self, client: httpx.AsyncClient, api_key: str, *, retry_backoff_s: float = 0.5
    ) -> None:
        self._client = client
        self._api_key = api_key
        self._retry_backoff_s = retry_backoff_s

    async def _items(self, url: str, params: dict[str, str]) -> tuple[_Item, ...]:
        body = await get_json(
            self._client,
            url,
            {**params, "apiKey": self._api_key},
            service=SERVICE,
            retry_backoff_s=self._retry_backoff_s,
        )
        try:
            return _Items.model_validate(body).items
        except ValidationError:
            raise ProviderUnavailableError(SERVICE, "unreadable search response") from None

    async def town_near(self, point: LatLng) -> str | None:
        """The closest town within 40 km of ``point`` as "Town, ST", or ``None``."""
        items = await self._items(
            HERE_REVGEOCODE_URL,
            {
                "in": f"circle:{_coordinates(point)};r={TOWN_RADIUS_M}",
                "types": "city",
                "limit": "1",
                "lang": "en-US",
            },
        )
        address = items[0].address if items else None
        if address is None or not address.city:
            return None
        return f"{address.city}, {address.state_code}" if address.state_code else address.city
