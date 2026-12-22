"""The committed OpenAPI contract (``openapi.json``) matches the API and stays precise."""

import json
from pathlib import Path
from typing import Any

import pytest
from django.conf import settings
from django.core.management import call_command

COMMITTED = Path(settings.BASE_DIR) / "openapi.json"


@pytest.fixture(scope="module")
def exported(tmp_path_factory: pytest.TempPathFactory) -> str:
    output = tmp_path_factory.mktemp("openapi") / "openapi.json"
    call_command(
        "export_openapi_schema",
        api="config.api.api",
        indent=2,
        sorted=True,
        output=str(output),
    )
    return output.read_text()


@pytest.fixture(scope="module")
def schemas(exported: str) -> dict[str, Any]:
    return json.loads(exported)["components"]["schemas"]


def test_the_committed_contract_is_in_sync(exported: str) -> None:
    assert exported == COMMITTED.read_text(), (
        "openapi.json is stale: run `uv run python manage.py export_openapi_schema "
        "--api config.api.api --indent 2 --sorted --output openapi.json`"
    )


def test_risk_levels_are_the_frontends_string_keys(schemas: dict[str, Any]) -> None:
    assert schemas["RiskStatus"]["enum"] == [
        "low",
        "moderate",
        "high",
        "severe",
        "no_travel",
        "unknown",
    ]


def test_every_error_code_is_enumerated(schemas: dict[str, Any]) -> None:
    assert set(schemas["ErrorCode"]["enum"]) == {
        "validation_error",
        "bad_request",
        "forbidden",
        "not_found",
        "method_not_allowed",
        "scenario_plan_rerun",
        "rate_limited",
        "no_route_found",
        "routing_unavailable",
        "place_search_unavailable",
        "forecast_busy",
        "internal_error",
    }
    assert schemas["ErrorOut"]["required"] == ["code", "message"]


def test_plan_fields_are_all_required(schemas: dict[str, Any]) -> None:
    for name in ("PlanOut", "RouteOut", "CheckpointOut", "TripOut", "RecommendationOut"):
        schema = schemas[name]
        assert set(schema["required"]) == set(schema["properties"]), name


def test_no_schema_is_left_untyped(exported: str) -> None:
    empty: list[object] = []

    def collect(node: object) -> object:
        if node == {}:
            empty.append(node)
        return node

    json.loads(exported, object_hook=collect)

    assert empty == []
