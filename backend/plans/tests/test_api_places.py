"""GET /api/places/suggest: proxied HERE place search, cached and rate-limited."""

from datetime import UTC, datetime

import pytest
import respx
from django.test import AsyncClient, override_settings

from plans.api import http
from plans.tests.upstream import fixture, mock_here_suggest
from providers.here.places import HERE_AUTOSUGGEST_URL

pytestmark = pytest.mark.django_db(transaction=True)

SUGGEST = "/api/places/suggest"


async def test_suggestions_are_us_places_with_ids_labels_and_positions(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    here = mock_here_suggest(offline, "here_autosuggest_salt_lake.json")

    response = await async_client.get(SUGGEST, {"q": "  Salt Lake "})

    assert response.status_code == 200
    suggestions = response.json()["suggestions"]
    assert suggestions[0] == {
        "id": "here:cm:namedplace:21035628",
        "label": "Salt Lake City, UT",
        "lat": 40.76031,
        "lng": -111.88822,
    }
    assert [s["label"] for s in suggestions] == ["Salt Lake City, UT", "North Salt Lake, UT"]
    assert here.calls.last.request.url.params["q"] == "Salt Lake"


async def test_fewer_than_three_characters_answer_nothing_without_asking_here(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    here = mock_here_suggest(offline)

    response = await async_client.get(SUGGEST, {"q": "  De  "})

    assert response.status_code == 200
    assert response.json() == {"suggestions": []}
    assert not here.called


async def test_repeated_queries_are_served_from_the_cache(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    here = mock_here_suggest(offline)

    first = await async_client.get(SUGGEST, {"q": "Denv"})
    second = await async_client.get(SUGGEST, {"q": " denv "})

    assert first.json() == second.json()
    assert first.json()["suggestions"]
    assert here.call_count == 1


async def test_a_missing_query_names_the_field(async_client: AsyncClient) -> None:
    response = await async_client.get(SUGGEST)

    assert response.status_code == 422
    assert (response.json()["code"], response.json()["field"]) == ("validation_error", "q")


async def test_an_overlong_query_is_rejected(async_client: AsyncClient) -> None:
    response = await async_client.get(SUGGEST, {"q": "x" * 101})

    assert response.status_code == 422
    assert response.json()["field"] == "q"


async def test_here_failing_is_place_search_unavailable(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    offline.get(HERE_AUTOSUGGEST_URL).respond(401, json=fixture("here_unauthorized.json"))

    response = await async_client.get(SUGGEST, {"q": "Denv"})

    assert response.status_code == 503
    assert response.json() == {
        "code": "place_search_unavailable",
        "message": "Place search is unavailable right now. Please try again shortly.",
        "field": None,
    }


async def test_a_missing_here_key_is_place_search_unavailable(async_client: AsyncClient) -> None:
    with override_settings(HERE_API_KEY=""):
        response = await async_client.get(SUGGEST, {"q": "Denv"})

    assert response.status_code == 503
    assert response.json()["code"] == "place_search_unavailable"


async def test_the_61st_search_in_a_minute_is_rate_limited(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(http, "utc_now", lambda: datetime(2026, 12, 21, 12, 0, 50, tzinfo=UTC))
    for _ in range(60):
        assert (await async_client.get(SUGGEST, {"q": "ab"})).status_code == 200

    response = await async_client.get(SUGGEST, {"q": "ab"})

    assert response.status_code == 429
    assert response["Retry-After"] == "10"
