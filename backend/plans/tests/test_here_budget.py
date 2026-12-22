"""App-wide caps on what the HERE key may spend, whoever is asking."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import respx
from django.test import AsyncClient, override_settings

from plans.services import here_budget
from plans.services.here_budget import Budget, spend
from plans.tests.upstream import mock_here_routes, mock_here_suggest, mock_open_meteo
from providers.errors import ProviderBudgetSpentError

pytestmark = pytest.mark.django_db(transaction=True)

NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)


def _budget(per_day: int, per_month: int) -> Budget:
    return Budget("here-test", service="HERE test", per_day=per_day, per_month=per_month)


async def _spend_until_refused(budget: Budget, *, now: datetime = NOW, tries: int = 20) -> int:
    for spent in range(tries):
        try:
            await spend(budget, now=now)
        except ProviderBudgetSpentError:
            return spent
    return tries


async def test_a_day_ends_at_its_cap_and_the_next_day_starts_again() -> None:
    budget = _budget(per_day=3, per_month=100)

    assert await _spend_until_refused(budget) == 3
    assert await _spend_until_refused(budget, now=NOW + timedelta(days=1)) == 3


async def test_a_month_ends_at_its_cap_whatever_the_days_allow() -> None:
    budget = _budget(per_day=3, per_month=5)

    assert await _spend_until_refused(budget) == 3
    assert await _spend_until_refused(budget, now=NOW + timedelta(days=1)) == 2
    assert await _spend_until_refused(budget, now=NOW + timedelta(days=2)) == 0
    assert await _spend_until_refused(budget, now=datetime(2027, 1, 1, tzinfo=UTC)) == 3


async def test_requests_refused_for_the_day_do_not_use_up_the_month() -> None:
    budget = _budget(per_day=1, per_month=3)
    await _spend_until_refused(budget)
    for _ in range(5):
        with pytest.raises(ProviderBudgetSpentError):
            await spend(budget, now=NOW)

    assert await _spend_until_refused(budget, now=NOW + timedelta(days=1)) == 1


async def test_services_are_counted_apart() -> None:
    routing = Budget("here-routing", service="HERE routing", per_day=1, per_month=9)
    search = Budget("here-search", service="HERE search", per_day=1, per_month=9)

    assert await _spend_until_refused(routing) == 1
    assert await _spend_until_refused(search) == 1


def _trip() -> dict[str, Any]:
    departure = (datetime.now(UTC) + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
    return {
        "origin": {"label": "Denver, CO", "lat": 39.7392, "lng": -104.9903},
        "destination": {"label": "Salt Lake City, UT", "lat": 40.7608, "lng": -111.891},
        "departure_time": departure,
        "load_weight_lb": 40_000,
    }


@override_settings(HERE_ROUTING_BUDGET_PER_DAY=1)
async def test_visitors_together_cannot_plan_past_the_routing_budget(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    here = mock_here_routes(offline)
    mock_open_meteo(offline)

    statuses: list[int] = []
    for visitor in ("203.0.113.7", "198.51.100.4"):
        response = await async_client.post(
            "/api/plans",
            _trip(),
            content_type="application/json",
            headers={"X-Forwarded-For": visitor},
        )
        statuses.append(response.status_code)

    assert statuses == [201, 503]
    assert here.call_count == 1
    assert response.json() == {
        "code": "routing_unavailable",
        "message": "Live planning has reached its limit for now. Please try again tomorrow.",
        "field": None,
    }


@override_settings(HERE_SEARCH_BUDGET_PER_DAY=1)
async def test_visitors_together_cannot_search_past_the_search_budget(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    here = mock_here_suggest(offline)

    first = await async_client.get("/api/places/suggest", {"q": "Denv"})
    cached = await async_client.get("/api/places/suggest", {"q": "denv"})
    refused = await async_client.get(
        "/api/places/suggest", {"q": "Boise"}, headers={"X-Forwarded-For": "198.51.100.4"}
    )

    assert (first.status_code, cached.status_code, refused.status_code) == (200, 200, 503)
    assert here.call_count == 1
    assert refused.json()["code"] == "place_search_unavailable"
    assert "try again tomorrow" in refused.json()["message"]


@override_settings(HERE_SEARCH_BUDGET_PER_MONTH=0)
async def test_a_spent_month_says_when_searching_is_back(
    async_client: AsyncClient, offline: respx.MockRouter
) -> None:
    here = mock_here_suggest(offline)

    response = await async_client.get("/api/places/suggest", {"q": "Denv"})

    assert response.json()["message"] == (
        "Place search has reached its limit for now. Please try again next month."
    )
    assert not here.called


def test_the_default_caps_stay_inside_heres_free_monthly_allowance() -> None:
    for budget in (here_budget.routing_budget(), here_budget.search_budget()):
        assert budget.per_day <= budget.per_month < 5_000
