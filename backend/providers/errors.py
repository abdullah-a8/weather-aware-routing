"""Typed provider failures the API layer turns into user-facing errors.

Messages name the service and what went wrong, never the request URL (it may carry a key).
"""


class ProviderError(Exception):
    """An upstream service could not give a usable answer."""

    def __init__(self, service: str, message: str) -> None:
        super().__init__(f"{service}: {message}")
        self.service = service


class RouteNotFoundError(ProviderError):
    """The routing service found no route between the two places."""


class ProviderAuthError(ProviderError):
    """The service rejected our credentials (HTTP 401/403)."""


class ProviderRateLimitedError(ProviderError):
    """The service is throttling us (HTTP 429); ``retry_after_s`` if it said when to retry."""

    def __init__(self, service: str, message: str, *, retry_after_s: float | None) -> None:
        super().__init__(service, message)
        self.retry_after_s = retry_after_s


class ProviderUnavailableError(ProviderError):
    """Timeout, connection failure, server error or an unreadable response."""


class ProviderBudgetSpentError(ProviderError):
    """We stopped asking: our own cap on what the service may cost is reached until
    ``resets`` ("tomorrow")."""

    def __init__(self, service: str, message: str, *, resets: str) -> None:
        super().__init__(service, message)
        self.resets = resets
