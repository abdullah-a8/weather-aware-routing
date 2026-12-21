# Weather-Aware Truck Routing

A React + Django app that helps a truck driver pick the safest route. It compares three route options by the forecast weather the truck will meet at each checkpoint's ETA, adjusted for load weight, and recommends one.

> Work in progress. The full README, with architecture, the spec-rule-to-code map and the Loom walkthrough, lands with the features.

## Run it locally

```bash
cp backend/.env.example backend/.env
docker compose up --build
```

- App: http://localhost:3000
- API health: http://localhost:3000/api/health (proxied to Django on :8000)
- Postgres: localhost:5433

### Without Docker for the apps

```bash
docker compose up -d db
cd backend && uv sync && uv run python manage.py migrate && uv run uvicorn config.asgi:application --reload
cd frontend && pnpm install && pnpm dev
```

## Checks

| | Backend (`backend/`) | Frontend (`frontend/`) |
|---|---|---|
| Lint / format | `uv run ruff check . && uv run ruff format --check .` | `pnpm check` |
| Types | `uv run pyright` | `pnpm typecheck` |
| Tests | `uv run pytest --cov` | `pnpm test`, `pnpm test:e2e` |
| API contract | `uv run python manage.py export_openapi_schema --api config.api.api --indent 2 --sorted --output openapi.json` | `pnpm gen:api` |

## API

JSON under `/api` (Django Ninja, async). The contract is [`backend/openapi.json`](backend/openapi.json); interactive docs at `/api/docs`.

| Endpoint | Success | Errors |
|---|---|---|
| `GET /health` | 200 | 503 |
| `GET /places/suggest?q=` | 200 `{suggestions}` (empty under 3 chars) | 422, 429, 503 `place_search_unavailable` |
| `POST /plans` | 201 Plan | 400, 422 `validation_error` / `no_route_found`, 429, 503 `routing_unavailable` / `forecast_busy` |
| `GET /plans/{id}` | 200 Plan (cached for good: Plans never change) | 404 |
| `GET /plans/{id}/corridor` | 200 Corridor, one column per variable for Forecast Hours 0–48 | 404 |
| `POST /plans/{id}/rerun` | 201 new Plan, the same Trip unchanged (also once its Departure Time has passed), forecasts fetched anew | 404, 409 `scenario_plan_rerun`, plus the `POST /plans` errors |
| `GET /scenarios` | 200 list | |
| `POST /scenarios/{slug}/plans` | 201 Plan replayed offline from the recording | 404, 422, 429 |

`departure_time` is wall-clock time at the Origin (`YYYY-MM-DDTHH:MM`). A time the clocks skip when they spring forward is rejected with a 422 on `departure_time`; a time repeated when they fall back means its first occurrence.

Every error has the same body, `{"code", "message", "field"}`. `field` is the dotted request path (`origin.lat`) for validation errors and `null` otherwise. Request bodies accept only their documented fields: anything else (e.g. a `scenario` on `POST /plans`; Scenarios are replayed through `POST /scenarios/{slug}/plans`) is a 422 naming the field. A 429 carries `Retry-After`. Limits are per client IP (first `X-Forwarded-For` hop), counted in Postgres: by default Plans 10 a minute and 100 a day, place search 60 a minute (`PLAN_RATE_LIMIT_PER_MINUTE`, `PLAN_RATE_LIMIT_PER_DAY` and `PLACE_RATE_LIMIT_PER_MINUTE` change them, e.g. for end-to-end runs).

If the forecast service is down, the Plan is still built: affected Checkpoints are Unknown. `forecast_status` is `complete` when no Checkpoint is Unknown, `unavailable` when all are, and `partial` otherwise. Forecasts are cached in Postgres per 0.25° cell for an hour (ADR 0006). Place suggestions are cached for a day in Django's per-process memory cache.

## Design records

- [GLOSSARY.md](GLOSSARY.md): the domain language (Checkpoint, Coverage, Risk Miles, Recommendation...)
- [docs/adr/](docs/adr/): why the app reads the spec the way it does, and the main technology choices
