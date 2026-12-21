"""``manage.py ensure_database`` creates the database ``DATABASE_URL`` names, once."""

from collections.abc import Iterator
from typing import Any

import psycopg
import pytest
from django.conf import settings
from django.core.management import call_command
from psycopg import sql

NAME = "weather_routing_ensure_database_test"


def _server() -> dict[str, Any]:
    db = settings.DATABASES["default"]
    return {
        "host": db["HOST"],
        "port": db["PORT"],
        "user": db["USER"],
        "password": db["PASSWORD"],
        "dbname": "postgres",
        "autocommit": True,
    }


def _exists() -> bool:
    with psycopg.connect(**_server()) as connection:
        found = connection.execute("SELECT 1 FROM pg_database WHERE datname = %s", (NAME,))
        return found.fetchone() is not None


@pytest.fixture
def named_database(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """``DATABASE_URL`` naming a database that does not exist (dropped again afterwards)."""

    def drop() -> None:
        with psycopg.connect(**_server()) as connection:
            connection.execute(sql.SQL("DROP DATABASE IF EXISTS {}").format(sql.Identifier(NAME)))

    drop()
    monkeypatch.setitem(settings.DATABASES["default"], "NAME", NAME)
    yield
    drop()


@pytest.mark.usefixtures("named_database")
def test_a_missing_database_is_created_and_an_existing_one_kept() -> None:
    assert not _exists()

    call_command("ensure_database")
    assert _exists()
    call_command("ensure_database")  # already there: nothing to do

    assert _exists()
