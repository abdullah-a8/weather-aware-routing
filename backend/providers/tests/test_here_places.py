import httpx
import pytest
import respx

from domain.geo import LatLng
from providers.errors import ProviderAuthError
from providers.here.places import HERE_AUTOSUGGEST_URL, HERE_REVGEOCODE_URL, HerePlaceSearch
from providers.http import RequestPolicy
from providers.tests.conftest import load_fixture


def _places(client: httpx.AsyncClient) -> HerePlaceSearch:
    return HerePlaceSearch(client, api_key="test-key", policy=RequestPolicy(retry_backoff_s=0.0))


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


@respx.mock
async def test_suggest_returns_us_towns_with_short_labels_and_positions(
    client: httpx.AsyncClient,
) -> None:
    route = respx.get(HERE_AUTOSUGGEST_URL).respond(
        json=load_fixture("here_autosuggest_salt_lake.json")
    )

    suggestions = await _places(client).suggest("Salt Lake")

    # Hotels and parks are dropped; only towns and addresses are offered.
    assert [s.label for s in suggestions] == ["Salt Lake City, UT", "North Salt Lake, UT"]
    assert suggestions[0].id == "here:cm:namedplace:21035628"
    assert suggestions[0].location == LatLng(40.76031, -111.88822)
    params = route.calls.last.request.url.params
    assert params["q"] == "Salt Lake"
    assert params["in"] == "countryCode:USA"
    assert params["apiKey"] == "test-key"


@respx.mock
async def test_suggest_offers_at_most_six_street_addresses(client: httpx.AsyncClient) -> None:
    respx.get(HERE_AUTOSUGGEST_URL).respond(
        json=load_fixture("here_autosuggest_1600_pennsylvania_ave.json")
    )

    suggestions = await _places(client).suggest("1600 Pennsylvania Ave")

    assert len(suggestions) == 6
    assert suggestions[0].label == "1600 Pennsylvania Ave, Charleston, WV 25302-3932"


@respx.mock
async def test_a_blank_query_needs_no_request(client: httpx.AsyncClient) -> None:
    route = respx.get(HERE_AUTOSUGGEST_URL)

    assert await _places(client).suggest("   ") == []
    assert not route.called
