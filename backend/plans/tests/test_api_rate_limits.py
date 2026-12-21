"""Per-IP rate limits on Plan creation: 429 with Retry-After, keyed by the first proxy hop."""

from datetime import UTC, datetime
from typing import Any

import pytest
from django.test import AsyncClient

from plans.api import http

pytestmark = pytest.mark.django_db(transaction=True)

SCENARIO_PLANS = "/api/scenarios/hurricane-francine-rain/plans"
# 15 s into a minute, so the whole test falls inside one fixed window.
FROZEN = datetime(2026, 12, 21, 12, 0, 15, tzinfo=UTC)


@pytest.fixture(autouse=True)
def _frozen_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(http, "utc_now", lambda: FROZEN)


async def _create(client: AsyncClient, forwarded_for: str | None = None) -> Any:
    headers = {"X-Forwarded-For": forwarded_for} if forwarded_for else {}
    return await client.post(SCENARIO_PLANS, {}, content_type="application/json", headers=headers)


async def test_the_eleventh_plan_in_a_minute_is_refused_with_retry_after(
    async_client: AsyncClient,
) -> None:
    for _ in range(10):
        assert (await _create(async_client)).status_code == 201

    response = await _create(async_client)

    assert response.status_code == 429
    assert response["Retry-After"] == "45"
    assert response.json() == {
        "code": "rate_limited",
        "message": "Too many requests. Please try again in 45 seconds.",
        "field": None,
    }


async def test_clients_behind_the_proxy_are_told_apart_by_their_first_hop(
    async_client: AsyncClient,
) -> None:
    for _ in range(10):
        await _create(async_client, "203.0.113.7, 76.76.21.21")

    refused = await _create(async_client, "203.0.113.7, 76.76.21.98")
    other_visitor = await _create(async_client, "198.51.100.4, 76.76.21.21")

    assert refused.status_code == 429
    assert other_visitor.status_code == 201
