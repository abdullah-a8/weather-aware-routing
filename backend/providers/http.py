"""GET-and-decode JSON with one retry and typed errors, shared by every provider."""

import asyncio
import logging
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass

import httpx

from providers.errors import (
    ProviderAuthError,
    ProviderRateLimitedError,
    ProviderUnavailableError,
)

logger = logging.getLogger(__name__)


type Gate = Callable[[], Awaitable[None]]
"""Runs before each request is sent; raises a ``ProviderError`` to stop it."""


async def _always_open() -> None:
    """The gate of a service whose use is not capped."""


@dataclass(frozen=True, slots=True)
class RequestPolicy:
    """How long to wait for an answer, how long to pause before the one retry, and what to
    check before each of them is sent."""

    timeout_s: float = 10.0
    retry_backoff_s: float = 0.5
    gate: Gate = _always_open

    @property
    def timeout(self) -> httpx.Timeout:
        return httpx.Timeout(self.timeout_s, connect=min(5.0, self.timeout_s))


DEFAULT_POLICY = RequestPolicy()

type Params = Mapping[str, str]


def _retry_after_s(response: httpx.Response) -> float | None:
    try:
        return float(response.headers["retry-after"])
    except KeyError, ValueError:
        return None


def _raise_for_client_error(service: str, response: httpx.Response) -> None:
    status = response.status_code
    if status in {401, 403}:
        raise ProviderAuthError(service, f"credentials rejected (HTTP {status})")
    if status == 429:
        raise ProviderRateLimitedError(
            service, "rate limit reached (HTTP 429)", retry_after_s=_retry_after_s(response)
        )
    if status >= 400:
        # Service and status only: an upstream body may echo the request, key included.
        logger.warning("%s rejected a request (HTTP %s)", service, status)
        raise ProviderUnavailableError(service, f"request rejected (HTTP {status})")


async def get_json(
    client: httpx.AsyncClient,
    url: str,
    params: Params,
    *,
    service: str,
    policy: RequestPolicy,
) -> object:
    """The decoded JSON body of a GET; retried once after a timeout, transport error or 5xx.

    Raises ``ProviderAuthError`` on 401/403, ``ProviderRateLimitedError`` on 429 and
    ``ProviderUnavailableError`` when the service stays down or answers with something else.
    Errors deliberately drop the httpx cause: its request URL may hold an API key.
    """
    for attempt in (1, 2):
        await policy.gate()
        try:
            response = await client.get(url, params=params, timeout=policy.timeout)
        except httpx.TransportError as error:  # includes timeouts
            failure = f"{type(error).__name__} on attempt {attempt}"
        else:
            if response.status_code < 500:
                break
            failure = f"HTTP {response.status_code} on attempt {attempt}"
        logger.warning("%s request failed: %s", service, failure)
        if attempt == 1:
            await asyncio.sleep(policy.retry_backoff_s)
    else:
        raise ProviderUnavailableError(service, "service unavailable after a retry") from None

    _raise_for_client_error(service, response)
    try:
        return response.json()
    except ValueError:
        raise ProviderUnavailableError(service, "response was not JSON") from None
