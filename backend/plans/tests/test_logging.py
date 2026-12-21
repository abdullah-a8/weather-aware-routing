"""HERE request URLs carry the API key: httpx's request log must never record them."""

import logging

import pytest
import respx
from django.test import AsyncClient

from plans.tests.conftest import TEST_HERE_KEY
from plans.tests.upstream import mock_here_suggest

pytestmark = pytest.mark.django_db(transaction=True)


def test_httpx_and_httpcore_are_set_to_log_only_warnings_and_worse() -> None:
    # Set on the loggers themselves, so a chattier root level cannot let request URLs through.
    assert logging.getLogger("httpx").level == logging.WARNING
    assert logging.getLogger("httpcore").level == logging.WARNING


async def test_the_here_key_never_reaches_the_logs(
    async_client: AsyncClient, offline: respx.MockRouter, caplog: pytest.LogCaptureFixture
) -> None:
    mock_here_suggest(offline)

    with caplog.at_level(logging.DEBUG):
        response = await async_client.get("/api/places/suggest", {"q": "Denv"})

    assert response.status_code == 200
    assert TEST_HERE_KEY not in caplog.text
    assert "apiKey" not in caplog.text
