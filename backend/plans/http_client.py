"""One shared ``httpx.AsyncClient`` per event loop, created lazily.

uvicorn runs with ``--lifespan off``, so there is no startup hook to open a client in. An
``AsyncClient`` and its pooled connections belong to the loop they were made on, so the
client is keyed by the running loop: each worker process (one loop) reuses one pool for its
whole life, and a loop that goes away (e.g. per test) takes its client with it.
"""

import asyncio
from weakref import WeakKeyDictionary

import httpx

TIMEOUT = httpx.Timeout(10.0, connect=5.0)  # providers set their own per-request timeouts
LIMITS = httpx.Limits(max_connections=50, max_keepalive_connections=20, keepalive_expiry=30.0)
USER_AGENT = "weather-aware-truck-routing/0.1"

_clients: WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncClient] = WeakKeyDictionary()


def shared_client() -> httpx.AsyncClient:
    """The running loop's client, made on first use."""
    loop = asyncio.get_running_loop()
    client = _clients.get(loop)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(
            timeout=TIMEOUT, limits=LIMITS, headers={"User-Agent": USER_AGENT}
        )
        _clients[loop] = client
    return client
