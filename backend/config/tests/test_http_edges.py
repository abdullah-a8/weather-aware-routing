"""Requests outside the Ninja routes still answer in the API's error shape."""

import pytest
from django.test import Client


@pytest.mark.parametrize("path", ["/api/nope", "/admin/", "/"])
def test_an_unknown_url_is_a_json_not_found(client: Client, path: str) -> None:
    response = client.get(path)

    assert response.status_code == 404
    assert response.json() == {"code": "not_found", "message": "Not found.", "field": None}


def test_api_responses_forbid_framing_and_sniffing(client: Client) -> None:
    response = client.get("/api/nope")

    assert response["X-Frame-Options"] == "DENY"
    assert response["X-Content-Type-Options"] == "nosniff"
