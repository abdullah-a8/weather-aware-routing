"""Answers Django and Ninja produce outside the views, reshaped into the API's error shape."""

from collections.abc import Awaitable, Callable
from inspect import iscoroutinefunction, markcoroutinefunction
from typing import cast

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
