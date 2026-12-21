"""Requests outside the Ninja routes still answer in the API's error shape."""

import pytest
from django.test import AsyncClient, Client


@pytest.mark.parametrize("path", ["/api/nope", "/admin/", "/"])
def test_an_unknown_url_is_a_json_not_found(client: Client, path: str) -> None:
    response = client.get(path)

    assert response.status_code == 404
    assert response.json() == {"code": "not_found", "message": "Not found.", "field": None}


def test_api_responses_forbid_framing_and_sniffing(client: Client) -> None:
    response = client.get("/api/nope")

    assert response["X-Frame-Options"] == "DENY"
    assert response["X-Content-Type-Options"] == "nosniff"


@pytest.mark.parametrize(
    ("method", "path", "allowed"),
    [
        ("get", "/api/plans", {"POST"}),
        ("delete", "/api/plans/abc123", {"GET"}),
        ("put", "/api/scenarios", {"GET"}),
    ],
)
def test_a_wrong_method_is_a_json_405_that_keeps_the_allow_header(
    client: Client, method: str, path: str, allowed: set[str]
) -> None:
    response = getattr(client, method)(path)

    assert response.status_code == 405
    assert response.json() == {
        "code": "method_not_allowed",
        "message": f"This URL does not accept {method.upper()}.",
        "field": None,
    }
    assert {m.strip() for m in response["Allow"].split(",")} == allowed


async def test_a_wrong_method_over_asgi_is_a_json_405_too(async_client: AsyncClient) -> None:
    response = await async_client.get("/api/plans")

    assert response.status_code == 405
    assert response.json()["code"] == "method_not_allowed"
    assert response["Allow"] == "POST"
