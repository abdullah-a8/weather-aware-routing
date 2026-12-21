"""Unexpected failures answer 500 in the standard shape, log server-side and leak nothing."""

import logging

import pytest
from django.test import AsyncClient

from plans.api import scenarios

pytestmark = pytest.mark.django_db(transaction=True)


async def test_an_unexpected_error_is_a_bare_500_and_logged(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    async def explode(*args: object, **kwargs: object) -> None:
        raise RuntimeError("password=hunter2 at db.internal")

    monkeypatch.setattr(scenarios, "create_scenario_plan", explode)

    with caplog.at_level(logging.ERROR):
        response = await async_client.post(
            "/api/scenarios/wyoming-high-wind/plans", {}, content_type="application/json"
        )

    assert response.status_code == 500
    assert response.json() == {
        "code": "internal_error",
        "message": "Something went wrong on our side.",
        "field": None,
    }
    assert "hunter2" not in response.content.decode()
    assert "hunter2" in caplog.text
