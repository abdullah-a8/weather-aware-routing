import httpx
import pytest
import respx

from domain.geo import LatLng
from providers.errors import ProviderAuthError
from providers.here.places import HERE_REVGEOCODE_URL, HerePlaceSearch
from providers.tests.conftest import load_fixture


def _places(client: httpx.AsyncClient) -> HerePlaceSearch:
    return HerePlaceSearch(client, api_key="test-key", retry_backoff_s=0.0)


@respx.mock
async def test_town_near_names_the_closest_town_with_its_state(
    client: httpx.AsyncClient,
) -> None:
    route = respx.get(HERE_REVGEOCODE_URL).respond(
        json=load_fixture("here_revgeocode_medicine_bow.json")
    )

    town = await _places(client).town_near(LatLng(41.86186, -106.06138))

    assert town == "Medicine Bow, WY"
    params = route.calls.last.request.url.params
    assert params["in"] == "circle:41.86186,-106.06138;r=40000"
    assert params["types"] == "city"


@respx.mock
async def test_town_near_is_none_when_no_town_is_close(client: httpx.AsyncClient) -> None:
    respx.get(HERE_REVGEOCODE_URL).respond(json=load_fixture("here_revgeocode_empty.json"))

    assert await _places(client).town_near(LatLng(35.0, -140.0)) is None


@respx.mock
async def test_town_near_reports_rejected_credentials(client: httpx.AsyncClient) -> None:
    respx.get(HERE_REVGEOCODE_URL).respond(401, json=load_fixture("here_unauthorized.json"))

    with pytest.raises(ProviderAuthError):
        await _places(client).town_near(LatLng(41.86, -106.06))
