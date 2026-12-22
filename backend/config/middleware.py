"""Checks and answers outside the views, in the API's error shape."""

import secrets
from collections.abc import Awaitable, Callable
from inspect import iscoroutinefunction, markcoroutinefunction
from typing import cast

from django.conf import settings
from django.http import HttpRequest, HttpResponseBase, HttpResponseNotAllowed, JsonResponse
from django.utils.decorators import sync_and_async_middleware

from plans.api.errors import ErrorCode, ErrorOut

type _Handler = Callable[[HttpRequest], HttpResponseBase | Awaitable[HttpResponseBase]]


def _reshaped(request: HttpRequest, response: HttpResponseBase) -> HttpResponseBase:
    """A plain 405 (Ninja's for a path without that method) as JSON, keeping ``Allow``."""
    if not isinstance(response, HttpResponseNotAllowed):
        return response
    body = ErrorOut(
        code=ErrorCode.METHOD_NOT_ALLOWED,
        message=f"This URL does not accept {request.method}.",
    )
    json = JsonResponse(body.model_dump(), status=405)
    json["Allow"] = response["Allow"]
    return json


@sync_and_async_middleware
def json_method_not_allowed(get_response: _Handler) -> _Handler:
    if iscoroutinefunction(get_response):

        async def async_middleware(request: HttpRequest) -> HttpResponseBase:
            response = await cast(Awaitable[HttpResponseBase], get_response(request))
            return _reshaped(request, response)

        return markcoroutinefunction(async_middleware)

    def middleware(request: HttpRequest) -> HttpResponseBase:
        return _reshaped(request, cast(HttpResponseBase, get_response(request)))

    return middleware


_HEALTH_PATH = "/api/health"  # asked by the platform itself, from inside


def _refusal(request: HttpRequest) -> HttpResponseBase | None:
    """A 403 for a request that did not come through the proxy (``ORIGIN_SECRET``)."""
    expected: str = settings.ORIGIN_SECRET
    if not expected or request.path == _HEALTH_PATH:
        return None
    given = request.headers.get("X-Origin-Secret", "")
    if secrets.compare_digest(given.encode(), expected.encode()):
        return None
    body = ErrorOut(
        code=ErrorCode.FORBIDDEN,
        message="This API is served through the app's own address only.",
    )
    return JsonResponse(body.model_dump(), status=403)


@sync_and_async_middleware
def only_through_the_proxy(get_response: _Handler) -> _Handler:
    if iscoroutinefunction(get_response):

        async def async_middleware(request: HttpRequest) -> HttpResponseBase:
            refusal = _refusal(request)
            return refusal or await cast(Awaitable[HttpResponseBase], get_response(request))

        return markcoroutinefunction(async_middleware)

    def middleware(request: HttpRequest) -> HttpResponseBase:
        return _refusal(request) or cast(HttpResponseBase, get_response(request))

    return middleware
