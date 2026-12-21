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

## Design records

- [GLOSSARY.md](GLOSSARY.md): the domain language (Checkpoint, Coverage, Risk Miles, Recommendation...)
- [docs/adr/](docs/adr/): why the app reads the spec the way it does, and the main technology choices
