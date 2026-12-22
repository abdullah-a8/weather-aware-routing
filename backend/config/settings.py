# pyright: basic, reportArgumentType=false
# django-environ types every `default=` as NoValue; strict mode applies to app code.
"""Django settings, all from the environment (or ``backend/.env`` in development)."""

from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env()
# A local .env is optional; real deployments inject environment variables.
environ.Env.read_env(BASE_DIR / ".env")

SECRET_KEY = env.str("DJANGO_SECRET_KEY")
DEBUG = env.bool("DJANGO_DEBUG", default=False)

ALLOWED_HOSTS: list[str] = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
CSRF_TRUSTED_ORIGINS: list[str] = env.list("DJANGO_CSRF_TRUSTED_ORIGINS", default=[])


# Application definition

# A JSON API with no users: no admin, auth, sessions, messages or static files (the
# OpenAPI docs page loads Swagger UI from a CDN, see config/api.py).
INSTALLED_APPS = [
    "ninja",
    "plans",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.middleware.only_through_the_proxy",
    # Plans and Corridors are ~30-90 kB of repetitive JSON that gzips about 5:1. The
    # responses carry no secrets, so compression does not open a BREACH-style leak.
    "django.middleware.gzip.GZipMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "config.middleware.json_method_not_allowed",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"


# Database
# https://docs.djangoproject.com/en/6.1/ref/settings/#databases

DATABASES = {
    "default": env.db(
        "DATABASE_URL",
        default="postgres://postgres:postgres@localhost:5433/weather_routing",
    ),
}


# Behind a TLS-terminating proxy (Vercel rewrite -> Railway), which sets X-Forwarded-Proto.
# No SECURE_SSL_REDIRECT: the proxies already serve HTTPS only, and the platform's health
# check reaches the container over plain HTTP. The browser only ever talks to Vercel's
# origin, which proxies /api, so no CORS is needed.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_HSTS_SECONDS = env.int("DJANGO_HSTS_SECONDS", default=0 if DEBUG else 31_536_000)
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
X_FRAME_OPTIONS = "DENY"


# Internationalization
# https://docs.djangoproject.com/en/6.1/topics/i18n/

LANGUAGE_CODE = "en-us"

TIME_ZONE = "UTC"

USE_I18N = True

USE_TZ = True


# Per-client rate limits (raise them for load or end-to-end test runs).
PLAN_RATE_LIMIT_PER_MINUTE: int = env.int("PLAN_RATE_LIMIT_PER_MINUTE", default=10)
PLAN_RATE_LIMIT_PER_DAY: int = env.int("PLAN_RATE_LIMIT_PER_DAY", default=100)
PLACE_RATE_LIMIT_PER_MINUTE: int = env.int("PLACE_RATE_LIMIT_PER_MINUTE", default=60)
PLACE_RATE_LIMIT_PER_DAY: int = env.int("PLACE_RATE_LIMIT_PER_DAY", default=300)

# Shared with the frontend's proxy, which adds it to every request it forwards. When set, a
# request without it is refused, so nobody can reach the API around the proxy and choose the
# client address the limits above count by. Empty (local development) lets every request in.
ORIGIN_SECRET: str = env.str("ORIGIN_SECRET", default="")


# Providers
# The app starts and tests run without a key; live routing and place search then answer 503.
HERE_API_KEY: str = env.str("HERE_API_KEY", default="")
# Requests to HERE by everyone together (plans/services/here_budget.py). HERE has no hard cap
# of its own; its free allowance is about 5,000 truck routes and 5,000 searches a month.
HERE_ROUTING_BUDGET_PER_DAY: int = env.int("HERE_ROUTING_BUDGET_PER_DAY", default=500)
HERE_ROUTING_BUDGET_PER_MONTH: int = env.int("HERE_ROUTING_BUDGET_PER_MONTH", default=4_500)
HERE_SEARCH_BUDGET_PER_DAY: int = env.int("HERE_SEARCH_BUDGET_PER_DAY", default=1_000)
HERE_SEARCH_BUDGET_PER_MONTH: int = env.int("HERE_SEARCH_BUDGET_PER_MONTH", default=4_500)
# Most distinct forecast locations one Plan asks Open-Meteo for, safely under its 600 a minute.
PLAN_FORECAST_LOCATION_BUDGET: int = env.int("PLAN_FORECAST_LOCATION_BUDGET", default=500)


# Logging: one plain console stream (Railway collects stdout).
# httpx logs every request URL at INFO, and HERE's URLs carry the API key, so httpx and
# httpcore are pinned to WARNING on their own loggers, whatever the root level is.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s: %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": env.str("LOG_LEVEL", default="INFO")},
    "loggers": {
        "django": {"handlers": ["console"], "level": "INFO", "propagate": False},
        "httpx": {"level": "WARNING"},
        "httpcore": {"level": "WARNING"},
    },
}
