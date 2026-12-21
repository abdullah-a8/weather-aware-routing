"""Create the Postgres database ``DATABASE_URL`` names if it does not exist yet.

The end-to-end server runs on its own database (``weather_routing_e2e``), made by this before
``migrate`` so the tests never share the development database or its rate-limit counters.
"""

from typing import Any

import psycopg
from django.conf import settings
from django.core.management.base import BaseCommand
from psycopg import sql


class Command(BaseCommand):
    help = "Create the database DATABASE_URL names if it does not exist yet."
    requires_system_checks = ()  # the database may not exist yet

    def handle(self, *args: object, **options: object) -> None:
        db: dict[str, Any] = settings.DATABASES["default"]
        name = str(db["NAME"])
        with psycopg.connect(
            host=db["HOST"],
            port=db["PORT"],
            user=db["USER"],
            password=db["PASSWORD"],
            dbname="postgres",
            autocommit=True,
        ) as connection:
            found = connection.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,))
            if found.fetchone() is not None:
                return
            connection.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
        self.stdout.write(f"Created database {name}")
