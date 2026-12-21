from collections.abc import AsyncIterator, Iterator

import pytest
import respx
from asgiref.sync import sync_to_async
from django.core.cache import cache
from django.db import connections
from django.test import override_settings

TEST_HERE_KEY = "test-here-key-not-real"


@pytest.fixture(autouse=True)
async def _close_async_db_connections() -> AsyncIterator[None]:
    """Async ORM calls run on asgiref's worker thread, whose connection outlives the test and
    would keep the test database from being dropped."""
    yield
    await sync_to_async(connections.close_all)()


@pytest.fixture(autouse=True)
def offline() -> Iterator[respx.MockRouter]:
    """No test reaches a real service: every HTTP request must match a mocked route, and the
    HERE key (a real one may sit in ``.env``) is replaced by a fake."""
    cache.clear()
    with (
        override_settings(HERE_API_KEY=TEST_HERE_KEY),
        respx.mock(assert_all_called=False) as router,
    ):
        yield router
