"""The shared GET helper never lets an upstream answer or request URL reach the logs."""

import logging

import httpx
import pytest
import respx

from providers.errors import ProviderUnavailableError
from providers.http import RequestPolicy, get_json

URL = "https://api.example.test/v1/thing"
FAKE_KEY = "fake-secret-key-1234"


@respx.mock
@pytest.mark.parametrize("status", [400, 404, 422])
async def test_a_rejected_request_logs_the_service_and_status_but_never_the_body_or_url(
    client: httpx.AsyncClient, caplog: pytest.LogCaptureFixture, status: int
) -> None:
    echo = {"error": "bad request", "request": f"{URL}?apiKey={FAKE_KEY}", "apiKey": FAKE_KEY}
    respx.get(URL).respond(status, json=echo)

    with caplog.at_level(logging.DEBUG), pytest.raises(ProviderUnavailableError):
        await get_json(
            client,
            URL,
            {"apiKey": FAKE_KEY},
            service="Example",
            policy=RequestPolicy(retry_backoff_s=0.0),
        )

    assert "Example" in caplog.text
    assert str(status) in caplog.text
    assert FAKE_KEY not in caplog.text
    assert "api.example.test" not in caplog.text
