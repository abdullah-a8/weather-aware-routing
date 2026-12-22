"""With ``ORIGIN_SECRET`` set, only requests the frontend's proxy forwarded are served."""

import pytest
from django.test import AsyncClient, Client, override_settings

SECRET = "only-for-this-test"  # noqa: S105 - not a real secret


@override_settings(ORIGIN_SECRET=SECRET)
@pytest.mark.parametrize("headers", [{}, {"X-Origin-Secret": "guess"}, {"X-Origin-Secret": "é"}])
def test_a_request_around_the_proxy_is_refused(client: Client, headers: dict[str, str]) -> None:
    response = client.get("/api/scenarios", headers=headers)

    assert response.status_code == 403
    assert response.json() == {
        "code": "forbidden",
        "message": "This API is served through the app's own address only.",
        "field": None,
    }


@override_settings(ORIGIN_SECRET=SECRET)
def test_a_request_through_the_proxy_is_served(client: Client) -> None:
    response = client.get("/api/scenarios", headers={"X-Origin-Secret": SECRET})

    assert response.status_code == 200


@override_settings(ORIGIN_SECRET=SECRET)
async def test_it_holds_over_asgi_too(async_client: AsyncClient) -> None:
    refused = await async_client.get("/api/scenarios")
    served = await async_client.get("/api/scenarios", headers={"X-Origin-Secret": SECRET})

    assert (refused.status_code, served.status_code) == (403, 200)


@pytest.mark.django_db
@override_settings(ORIGIN_SECRET=SECRET)
def test_the_platforms_health_check_needs_no_secret(client: Client) -> None:
    assert client.get("/api/health").status_code == 200


@override_settings(ORIGIN_SECRET="")
def test_without_a_secret_configured_every_request_is_served(client: Client) -> None:
    assert client.get("/api/scenarios").status_code == 200
