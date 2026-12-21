from collections.abc import AsyncIterator

import pytest
from asgiref.sync import sync_to_async
from django.db import connections


@pytest.fixture(autouse=True)
async def _close_async_db_connections() -> AsyncIterator[None]:
    """Async ORM calls run on asgiref's worker thread, whose connection outlives the test and
    would keep the test database from being dropped."""
    yield
    await sync_to_async(connections.close_all)()
