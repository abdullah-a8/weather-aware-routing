from unittest.mock import patch

import pytest
from django.test import Client


@pytest.mark.django_db
def test_health_reports_ok_when_database_answers(client: Client) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": True}


@pytest.mark.django_db
def test_health_returns_503_when_database_is_unreachable(client: Client) -> None:
    with patch("config.api._database_reachable", return_value=False):
        response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": False}
