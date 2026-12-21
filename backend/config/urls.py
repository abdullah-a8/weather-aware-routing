"""URL configuration: the JSON API under ``/api/``, and JSON errors for anything else."""

from django.http import HttpRequest, JsonResponse
from django.urls import path

from config.api import api
from plans.api.errors import ErrorCode, ErrorOut

urlpatterns = [
    path("api/", api.urls),
]


def _error(status: int, code: ErrorCode, message: str) -> JsonResponse:
    return JsonResponse(ErrorOut(code=code, message=message).model_dump(), status=status)


def not_found(request: HttpRequest, exception: Exception) -> JsonResponse:
    return _error(404, ErrorCode.NOT_FOUND, "Not found.")


def server_error(request: HttpRequest) -> JsonResponse:
    return _error(500, ErrorCode.INTERNAL_ERROR, "Something went wrong on our side.")


handler404 = not_found
handler500 = server_error
