"""Root Django Ninja API. Feature routers are mounted here."""

from typing import Literal

from asgiref.sync import sync_to_async
from django.db import DatabaseError, connection
from django.http import HttpRequest
from ninja import NinjaAPI, Schema, Status
from ninja.openapi.docs import Swagger

from plans.api import places, plans, scenarios
from plans.api.errors import install_error_handlers


class CdnSwagger(Swagger):
    """Swagger UI from jsDelivr. Ninja picks its ``/static/`` template whenever ``ninja``
    is installed (it is, for ``export_openapi_schema``), and nothing serves ``/static/``:
    uvicorn serves no files and the frontend proxies only ``/api``."""

    template = "ninja/swagger_cdn.html"


api = NinjaAPI(
    title="Weather-Aware Truck Routing API",
    version="0.1.0",
    description="Plans truck routes ranked by forecast weather risk at each checkpoint's ETA.",
    docs=CdnSwagger(),
)
install_error_handlers(api)
api.add_router("/places", places.router)
api.add_router("/plans", plans.router)
api.add_router("/scenarios", scenarios.router)


class HealthOut(Schema):
    status: Literal["ok", "degraded"]
    database: bool


def _database_reachable() -> bool:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        return False
    return True


@api.get("/health", response={200: HealthOut, 503: HealthOut}, tags=["meta"])
async def health(request: HttpRequest) -> Status[HealthOut]:
    """Readiness probe: 200 when the database answers, 503 otherwise."""
    database = await sync_to_async(_database_reachable)()
    if database:
        return Status(200, HealthOut(status="ok", database=True))
    return Status(503, HealthOut(status="degraded", database=False))
