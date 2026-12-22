"""Shared view helpers: per-IP rate limits and serving stored JSON snapshots."""

from datetime import UTC, datetime

from django.conf import settings
from django.http import HttpRequest, HttpResponse

from plans.api.client_ip import client_ip
from plans.services.rate_limit import Limit, hit


def plan_limits() -> tuple[Limit, ...]:
    """Plan creation per client (settings ``PLAN_RATE_LIMIT_PER_MINUTE`` / ``_PER_DAY``)."""
    return (
        Limit("plans-minute", max_hits=settings.PLAN_RATE_LIMIT_PER_MINUTE, window_s=60),
        Limit("plans-day", max_hits=settings.PLAN_RATE_LIMIT_PER_DAY, window_s=86_400),
    )


def suggest_limits() -> tuple[Limit, ...]:
    """Place search per client (settings ``PLACE_RATE_LIMIT_PER_MINUTE`` / ``_PER_DAY``)."""
    return (
        Limit("suggest-minute", max_hits=settings.PLACE_RATE_LIMIT_PER_MINUTE, window_s=60),
        Limit("suggest-day", max_hits=settings.PLACE_RATE_LIMIT_PER_DAY, window_s=86_400),
    )


# Plans never change, so their URLs can be cached for good.
IMMUTABLE = "public, max-age=31536000, immutable"


def utc_now() -> datetime:
    return datetime.now(UTC)


async def enforce(request: HttpRequest, limits: tuple[Limit, ...]) -> None:
    """Count this request against ``limits``; raises ``RateLimitedError`` when over one."""
    await hit(client_ip(request), limits, now=utc_now())


def stored_json(body: str, *, status: int = 200, immutable: bool = False) -> HttpResponse:
    """A response carrying an already-serialised payload, unchanged."""
    response = HttpResponse(body, status=status, content_type="application/json; charset=utf-8")
    if immutable:
        response["Cache-Control"] = IMMUTABLE
    return response
