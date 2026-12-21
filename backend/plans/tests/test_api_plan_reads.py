"""GET /api/plans/{id} and /api/plans/{id}/corridor: immutable, cacheable, compact."""

import gzip
import json

import pytest
from django.test import AsyncClient

pytestmark = pytest.mark.django_db(transaction=True)

IMMUTABLE = "public, max-age=31536000, immutable"


async def _scenario_plan(client: AsyncClient, slug: str = "wyoming-high-wind") -> dict[str, object]:
    response = await client.post(
        f"/api/scenarios/{slug}/plans", {}, content_type="application/json"
    )
    assert response.status_code == 201
    return response.json()


async def test_a_plan_reads_back_exactly_as_created_with_long_lived_caching(
    async_client: AsyncClient,
) -> None:
    created = await _scenario_plan(async_client)

    response = await async_client.get(f"/api/plans/{created['id']}")

    assert response.status_code == 200
    assert response.json() == created
    assert response["Cache-Control"] == IMMUTABLE
    assert response["Content-Type"] == "application/json; charset=utf-8"


async def test_an_unknown_plan_is_not_found_and_not_cached(async_client: AsyncClient) -> None:
    response = await async_client.get("/api/plans/does-not-exist00")

    assert response.status_code == 404
    assert response.json() == {
        "code": "not_found",
        "message": "There is no Plan 'does-not-exist00'.",
        "field": None,
    }
    assert "immutable" not in response.get("Cache-Control", "")


async def test_the_corridor_is_column_oriented_rounded_and_cacheable(
    async_client: AsyncClient,
) -> None:
    created = await _scenario_plan(async_client)

    response = await async_client.get(f"/api/plans/{created['id']}/corridor")

    assert response.status_code == 200
    assert response["Cache-Control"] == IMMUTABLE
    corridor = response.json()
    assert corridor["plan_id"] == created["id"]
    assert corridor["departure_utc"] == "2026-03-12T14:00:00Z"
    assert corridor["forecast_hours"] == list(range(49))
    cell = corridor["cells"][0]
    assert set(cell) == {
        "lat",
        "lng",
        "wind_mph",
        "gust_mph",
        "rain_in_per_h",
        "snow_in_per_h",
        "level",
    }
    assert all(len(cell[key]) == 49 for key in set(cell) - {"lat", "lng"})
    assert set(cell["level"]) <= {0, 1, 2, 3, 4}
    for value in cell["wind_mph"]:
        assert round(value, 1) == value
    for value in cell["rain_in_per_h"]:
        assert round(value, 2) == value


async def test_the_corridor_of_an_unknown_plan_is_not_found(async_client: AsyncClient) -> None:
    response = await async_client.get("/api/plans/does-not-exist00/corridor")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


async def test_plan_and_corridor_payloads_stay_small(async_client: AsyncClient) -> None:
    created = await _scenario_plan(async_client)
    plan = (await async_client.get(f"/api/plans/{created['id']}")).content
    corridor = (await async_client.get(f"/api/plans/{created['id']}/corridor")).content

    # Wyoming: three ~490-540 mi routes, 25 mi Checkpoints, ~310 Corridor points at 0.25°.
    assert len(plan) < 100_000
    assert len(gzip.compress(plan)) < 20_000
    assert len(corridor) < 400_000
    assert len(gzip.compress(corridor)) < 64_000
    geometry_points = sum(len(r["geometry"]) for r in json.loads(plan)["routes"])
    assert geometry_points < 3_000


async def test_clients_accepting_gzip_get_compressed_payloads(async_client: AsyncClient) -> None:
    created = await _scenario_plan(async_client)

    for path in (f"/api/plans/{created['id']}", f"/api/plans/{created['id']}/corridor"):
        response = await async_client.get(path, headers={"Accept-Encoding": "gzip"})

        assert response["Content-Encoding"] == "gzip"
        assert len(response.content) < 64_000
        assert json.loads(gzip.decompress(response.content))
