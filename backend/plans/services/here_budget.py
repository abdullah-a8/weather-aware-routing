"""App-wide caps on what the HERE key may spend per day and per calendar month.

HERE only warns by email when usage grows, it never stops serving a key, so the stop is here.
Per-client limits (``rate_limit``) keep one visitor fair; these hold whatever the number of
visitors. Every request sent to HERE counts, retries included. Days and months are UTC.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from functools import partial

from asgiref.sync import sync_to_async
from django.conf import settings

from plans.services.rate_limit import count_hit
from providers.errors import ProviderBudgetSpentError
from providers.here import places, routing
from providers.http import Gate

_EVERYONE = "everyone"


@dataclass(frozen=True, slots=True)
class Budget:
    """At most ``per_day`` and ``per_month`` requests to one HERE ``service``."""

    name: str
    service: str
    per_day: int
    per_month: int


def routing_budget() -> Budget:
    """Truck routes: one to five requests a Plan (settings ``HERE_ROUTING_BUDGET_*``)."""
    return Budget(
        "here-routing",
        service=routing.SERVICE,
        per_day=settings.HERE_ROUTING_BUDGET_PER_DAY,
        per_month=settings.HERE_ROUTING_BUDGET_PER_MONTH,
    )


def search_budget() -> Budget:
    """Place suggestions and Detour Route town names (settings ``HERE_SEARCH_BUDGET_*``)."""
    return Budget(
        "here-search",
        service=places.SERVICE,
        per_day=settings.HERE_SEARCH_BUDGET_PER_DAY,
        per_month=settings.HERE_SEARCH_BUDGET_PER_MONTH,
    )


async def spend(budget: Budget, *, now: datetime | None = None) -> None:
    """Count one request about to be sent; raises ``ProviderBudgetSpentError`` when over a cap.

    The day is checked first, so requests refused for the day never use up the month.
    """
    day = (now or datetime.now(UTC)).replace(hour=0, minute=0, second=0, microsecond=0)
    windows = (
        ("day", day, budget.per_day, "tomorrow"),
        ("month", day.replace(day=1), budget.per_month, "next month"),
    )
    for window, start, cap, resets in windows:
        hits = await sync_to_async(count_hit)(f"{budget.name}-{window}", _EVERYONE, start)
        if hits > cap:
            raise ProviderBudgetSpentError(budget.service, f"{window} budget spent", resets=resets)


def spending(budget: Budget) -> Gate:
    """The check a provider runs before each request it sends."""
    return partial(spend, budget)
