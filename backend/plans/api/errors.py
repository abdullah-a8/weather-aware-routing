"""One error shape for every failure: ``{"code", "message", "field"}``.

Domain, service and provider exceptions are mapped here, in one place, so views only raise.
Provider messages never reach the client (they may name upstream details); the server log
keeps them.
"""

import logging
from enum import StrEnum

from django.http import Http404, HttpRequest, HttpResponse
from ninja import NinjaAPI, Schema
from ninja.errors import HttpError, ValidationError

from plans.services.plans import ScenarioRerunError
from plans.services.rate_limit import RateLimitedError
from plans.services.trip import TripInvalidError
from providers import open_meteo
from providers.errors import (
    ProviderBudgetSpentError,
    ProviderError,
    ProviderRateLimitedError,
    RouteNotFoundError,
)
from providers.here import places
from providers.scenarios.registry import UnknownScenarioError

logger = logging.getLogger(__name__)


class ErrorCode(StrEnum):
    VALIDATION_ERROR = "validation_error"
    BAD_REQUEST = "bad_request"
    FORBIDDEN = "forbidden"
    NOT_FOUND = "not_found"
    METHOD_NOT_ALLOWED = "method_not_allowed"
    SCENARIO_PLAN_RERUN = "scenario_plan_rerun"
    RATE_LIMITED = "rate_limited"
    NO_ROUTE_FOUND = "no_route_found"
    ROUTING_UNAVAILABLE = "routing_unavailable"
    PLACE_SEARCH_UNAVAILABLE = "place_search_unavailable"
    FORECAST_BUSY = "forecast_busy"
    INTERNAL_ERROR = "internal_error"


class ErrorOut(Schema):
    code: ErrorCode
    message: str
    field: str | None = None


class ApiError(Exception):
    """An error a view raises to answer with ``status`` and the standard shape."""

    def __init__(
        self,
        status: int,
        code: ErrorCode,
        message: str,
        *,
        field: str | None = None,
        retry_after_s: int | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.field = field
        self.retry_after_s = retry_after_s


def _field_path(loc: object) -> str | None:
    """``("body", "payload", "origin", "lat")`` -> ``"origin.lat"``; ``("query", "q")`` ->
    ``"q"``."""
    if not isinstance(loc, (tuple, list)):
        return None
    parts: list[object] = list(loc)  # pyright: ignore[reportUnknownArgumentType] - untyped error dict
    path = parts[2:] if parts[:1] == ["body"] else parts[1:]
    return ".".join(str(p) for p in path) or None


def _validation_error(error: ValidationError) -> ApiError:
    first = error.errors[0] if error.errors else {}
    field = _field_path(first.get("loc"))
    if first.get("type") == "extra_forbidden" and field:
        message = f"Unknown field '{field.rsplit('.', 1)[-1]}'."
    else:
        message = str(first.get("msg", "The request is not valid.")).removeprefix("Value error, ")
    return ApiError(422, ErrorCode.VALIDATION_ERROR, message, field=field)


def _provider_error(error: ProviderError) -> ApiError:
    logger.warning("provider failure: %s (%s)", error, type(error).__name__)
    if isinstance(error, RouteNotFoundError):
        return ApiError(
            422, ErrorCode.NO_ROUTE_FOUND, "No truck route was found between these places."
        )
    if error.service == open_meteo.SERVICE and isinstance(error, ProviderRateLimitedError):
        return ApiError(
            503,
            ErrorCode.FORECAST_BUSY,
            "The weather service is busy. Please try again in a minute.",
        )
    if isinstance(error, ProviderBudgetSpentError):
        searching = error.service == places.SERVICE
        return ApiError(
            503,
            ErrorCode.PLACE_SEARCH_UNAVAILABLE if searching else ErrorCode.ROUTING_UNAVAILABLE,
            f"{'Place search' if searching else 'Live planning'} has reached its limit for now. "
            f"Please try again {error.resets}.",
        )
    if error.service == places.SERVICE:
        return ApiError(
            503,
            ErrorCode.PLACE_SEARCH_UNAVAILABLE,
            "Place search is unavailable right now. Please try again shortly.",
        )
    return ApiError(
        503,
        ErrorCode.ROUTING_UNAVAILABLE,
        "The truck routing service is unavailable right now. Please try again shortly.",
    )


def _as_api_error(exc: Exception, request: HttpRequest) -> ApiError:  # noqa: PLR0911 - one arm per mapped exception
    match exc:
        case ApiError():
            return exc
        case ValidationError():
            return _validation_error(exc)
        case TripInvalidError():
            return ApiError(422, ErrorCode.VALIDATION_ERROR, exc.message, field=exc.field)
        case RateLimitedError(retry_after_s=wait):
            message = f"Too many requests. Please try again in {wait} seconds."
            return ApiError(429, ErrorCode.RATE_LIMITED, message, retry_after_s=wait)
        case ProviderError():
            return _provider_error(exc)
        case ScenarioRerunError():
            return ApiError(
                409,
                ErrorCode.SCENARIO_PLAN_RERUN,
                "This Plan replays a recorded Scenario forecast, so re-running it cannot "
                "fetch newer weather. Create the Scenario Plan again instead.",
            )
        case UnknownScenarioError():
            return ApiError(404, ErrorCode.NOT_FOUND, f"There is no Scenario '{exc.args[0]}'.")
        case Http404():
            return ApiError(404, ErrorCode.NOT_FOUND, "Not found.")
        case HttpError(status_code=404):
            return ApiError(404, ErrorCode.NOT_FOUND, exc.message)
        case HttpError(status_code=status) if status < 500:
            return ApiError(status, ErrorCode.BAD_REQUEST, exc.message)
        case _:
            logger.exception("unhandled error on %s %s", request.method, request.path)
            return ApiError(500, ErrorCode.INTERNAL_ERROR, "Something went wrong on our side.")


def install_error_handlers(api: NinjaAPI) -> None:
    """Answer every exception raised in a view with the standard error shape."""

    def handle(request: HttpRequest, exc: Exception | type[Exception]) -> HttpResponse:
        error = _as_api_error(exc if isinstance(exc, Exception) else exc(), request)
        body = ErrorOut(code=error.code, message=error.message, field=error.field)
        response = api.create_response(request, body.model_dump(), status=error.status)
        if error.retry_after_s is not None:
            response["Retry-After"] = str(error.retry_after_s)
        return response

    # Ninja ships handlers for these three; everything else falls through to Exception.
    for exception_class in (Exception, Http404, HttpError, ValidationError):
        api.add_exception_handler(exception_class, handle)
