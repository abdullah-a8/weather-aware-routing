"""The live providers: HERE routing and search, and Open-Meteo behind the Postgres cache."""

import logging

from django.conf import settings

from domain.ports import PlaceSearch
from plans.http_client import shared_client
from plans.services.building import PlanProviders
from plans.services.forecast_cache import CachingForecastProvider
from providers.errors import ProviderAuthError
from providers.here import places, routing
from providers.here.places import HerePlaceSearch
from providers.here.routing import HereRouteProvider
from providers.open_meteo import OpenMeteoForecastProvider

logger = logging.getLogger(__name__)


def _here_api_key(service: str) -> str:
    key: str = settings.HERE_API_KEY
    if not key:
        logger.error("HERE_API_KEY is not set; %s cannot be reached", service)
        raise ProviderAuthError(service, "no API key configured")
    return key


def live_plan_providers(*, refresh_forecasts: bool = False) -> PlanProviders:
    """HERE truck routes (with town-labelled Detour Routes) and cached Open-Meteo forecasts;
    ``refresh_forecasts`` fetches every forecast anew instead of reading fresh cache entries."""
    client = shared_client()
    key = _here_api_key(routing.SERVICE)
    open_meteo = OpenMeteoForecastProvider(client)
    return PlanProviders(
        routes=HereRouteProvider(client, key, towns=HerePlaceSearch(client, key)),
        forecasts=CachingForecastProvider(
            open_meteo, servable=open_meteo.servable_window, refresh=refresh_forecasts
        ),
    )


def live_place_search() -> PlaceSearch:
    return HerePlaceSearch(shared_client(), _here_api_key(places.SERVICE))
