"""Place search for the Trip form: HERE Autosuggest, proxied, cached and rate-limited (ADR 0007).

Answers are cached in Django's cache (per-process memory by default) for a day, keyed by the
normalised query: the simplest cache that absorbs repeated keystrokes and popular towns
without a shared service. Each worker warms its own copy, which is fine for place names.
"""

import hashlib
from typing import Annotated

from django.core.cache import cache
from django.http import HttpRequest
from ninja import Query, Router, Schema
from pydantic import Field

from domain.ports import Place
from plans.api.errors import ErrorOut
from plans.api.http import enforce, suggest_limits
from plans.wiring import live_place_search

router = Router(tags=["places"])

MIN_QUERY_CHARS = 3
MAX_QUERY_CHARS = 100
CACHE_FOR_S = 24 * 3600


class SuggestionOut(Schema):
    id: str
    label: str
    lat: float
    lng: float


class SuggestionsOut(Schema):
    suggestions: list[SuggestionOut]


class SuggestQuery(Schema):
    q: Annotated[str, Field(max_length=MAX_QUERY_CHARS)]


def _cache_key(query: str) -> str:
    normalised = " ".join(query.lower().split())
    return "places:suggest:" + hashlib.sha256(normalised.encode()).hexdigest()


def _suggestion(place: Place) -> SuggestionOut:
    return SuggestionOut(
        id=place.id, label=place.label, lat=place.location.lat, lng=place.location.lng
    )


@router.get("/suggest", response={200: SuggestionsOut, 422: ErrorOut, 429: ErrorOut, 503: ErrorOut})
async def suggest(request: HttpRequest, query: Query[SuggestQuery]) -> SuggestionsOut:
    """US towns and addresses matching `q`. Under three characters (after trimming) the
    answer is empty and nothing is looked up. By default a client gets 60 searches a minute
    and 300 a day."""
    await enforce(request, suggest_limits())
    text = query.q.strip()
    if len(text) < MIN_QUERY_CHARS:
        return SuggestionsOut(suggestions=[])
    key = _cache_key(text)
    cached: SuggestionsOut | None = await cache.aget(key)
    if cached is not None:
        return cached
    places = await live_place_search().suggest(text)
    answer = SuggestionsOut(suggestions=[_suggestion(p) for p in places])
    await cache.aset(key, answer, CACHE_FOR_S)
    return answer
