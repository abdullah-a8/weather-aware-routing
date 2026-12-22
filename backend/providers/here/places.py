"""HERE Geocoding & Search: US place suggestions and the town nearest a point (ADR 0007)."""

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from domain.geo import LatLng
from domain.ports import Place
from providers.errors import ProviderUnavailableError
from providers.http import DEFAULT_POLICY, RequestPolicy, get_json

HERE_AUTOSUGGEST_URL = "https://autosuggest.search.hereapi.com/v1/autosuggest"
HERE_REVGEOCODE_URL = "https://revgeocode.search.hereapi.com/v1/revgeocode"
SERVICE = "HERE search"
TOWN_RADIUS_M = 40_000
SUGGESTIONS = 6
# Towns and addresses; points of interest (hotels, museums...) and query refinements are not.
_SUGGESTED_TYPES = frozenset({"locality", "street", "houseNumber", "intersection"})
_US_CENTRE = "39.8283,-98.5795"  # Autosuggest needs a focus point; bias to no region
_COUNTRY_SUFFIX = ", United States"


class _Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class _Address(_Model):
    label: str = ""
    city: str | None = None
    state_code: str | None = Field(default=None, alias="stateCode")


class _Position(_Model):
    lat: float
    lng: float


class _Item(_Model):
    id: str = ""
    result_type: str = Field(default="", alias="resultType")
    address: _Address = _Address()
    position: _Position | None = None


class _Items(_Model):
    items: tuple[_Item, ...] = ()


def _coordinates(point: LatLng) -> str:
    return f"{point.lat:.5f},{point.lng:.5f}"


class HerePlaceSearch:
    """``PlaceSearch`` and town lookup backed by HERE Geocoding & Search v7."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        api_key: str,
        *,
        policy: RequestPolicy = DEFAULT_POLICY,
    ) -> None:
        self._client = client
        self._api_key = api_key
        self._policy = policy

    async def _items(self, url: str, params: dict[str, str]) -> tuple[_Item, ...]:
        body = await get_json(
            self._client,
            url,
            {**params, "apiKey": self._api_key},
            service=SERVICE,
            policy=self._policy,
        )
        try:
            return _Items.model_validate(body).items
        except ValidationError:
            raise ProviderUnavailableError(SERVICE, "unreadable search response") from None

    async def suggest(self, query: str) -> list[Place]:
        """Up to six US towns and addresses matching ``query``, best first, in one request."""
        if not query.strip():
            return []
        items = await self._items(
            HERE_AUTOSUGGEST_URL,
            {
                "q": query.strip(),
                "in": "countryCode:USA",
                "at": _US_CENTRE,
                "limit": "20",
                "lang": "en-US",
            },
        )
        return [
            Place(
                id=item.id,
                label=item.address.label.removesuffix(_COUNTRY_SUFFIX),
                location=LatLng(item.position.lat, item.position.lng),
            )
            for item in items
            if item.result_type in _SUGGESTED_TYPES and item.position is not None
        ][:SUGGESTIONS]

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
