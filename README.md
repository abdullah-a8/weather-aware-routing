# Weather-Aware Truck Routing

**Live app: https://weather-aware-routing-psi.vercel.app**. To see severe weather at once, open **Recorded storms** in the planner and pick one.

A React + Django app that helps a truck driver choose between three routes for a trip. For each route it forecasts the weather the truck will meet at every Checkpoint, at the moment the truck gets there. It classifies that weather into Risk Levels adjusted for the load, and recommends one route with a one-sentence reason.

Enter an Origin, a Destination, a Departure Time and a Load Weight. You get:

- three Routes from HERE truck routing, drawn on the map and coloured by Risk Level;
- Checkpoints every 10, 25 or 50 road miles, each with its ETA (including Hours of Service breaks and rests), wind, gust, rain, snow, Risk Level and Governing Factor;
- a Route Summary per Route: distance, Drive Time, Trip Time, arrival, Risk Miles per level and Average Risk;
- a Recommendation that explains itself, e.g. *"Avoids 75 mi of No Travel on I‑80 W · +40 min"*;
- a weather heatmap over the trip Corridor with a 0–48 hour Forecast Hour slider and playback;
- a permanent link per Plan (`/plan/<id>`), and recorded storm Scenarios that replay offline.

Domain words in this README (Checkpoint, Coverage, Risk Miles...) are defined in [GLOSSARY.md](GLOSSARY.md). The reasons behind the main decisions are in [docs/adr/](docs/adr/).

## Screenshots

The `wyoming-high-wind` Scenario: Denver to Salt Lake City with 45,000 lb during a March wind storm.

![Plan view, dark theme: I-80 W selected, its Checkpoints coloured by Risk Level, with the Risk heatmap six hours after departure](docs/screenshots/plan-dark-risk.webp)
*I-80 W selected: Severe and No Travel Checkpoints across southern Wyoming under the Risk heatmap at +6 h; none is High, because with 45,000 lb the Load Rules raise High wind to Severe. The panel says why it ranks below the Recommendation, I-70 W: 75 No Travel miles, against none.*

![Plan view, light theme: the recommended I-70 W with the Wind heatmap six hours after departure](docs/screenshots/plan-light-wind.webp)
*The recommended I-70 W in the light theme, with the Wind heatmap at +6 h and the Checkpoint timeline below its Route Summary.*

![Trip planner, dark theme: Denver to Salt Lake City in the bar along the top of the map, the Departure Time calendar open under its field](docs/screenshots/planner-dark.webp)
*The planner: the Trip on one bar over the map, with the recorded Scenarios and the Trip settings behind the two buttons at its end. On a tablet it is a card, on a phone a bottom sheet.*

<img src="docs/screenshots/plan-phone.webp" width="300" alt="Plan view on a phone: the map with the Forecast Hour controls above a bottom sheet with the Plan">

*On a phone the Plan sits in a bottom sheet under the map and its Forecast Hour controls.*

## Quick start

### Docker Compose

```bash
cp backend/.env.example backend/.env   # add a HERE_API_KEY for live Plans
docker compose up --build
```

- App: http://localhost:3000
- API: http://localhost:3000/api/health (Vite proxies `/api` to Django on :8000); interactive docs at http://localhost:3000/api/docs
- Postgres: localhost:5433 (5433 so a native Postgres on 5432 keeps working)

Without a HERE key the app still runs: the two Scenarios replay fully offline, while live Plans and place search answer 503.

### Native

Needs Python 3.14 with [uv](https://docs.astral.sh/uv/), Node 26 with pnpm 11, and Docker for Postgres. Run each block from the root of the checkout, the API and the frontend in separate terminals.

```bash
docker compose up -d db
```

```bash
# Terminal 1: the API on :8000
cd backend
cp .env.example .env   # add a HERE_API_KEY for live Plans
uv sync
uv run python manage.py migrate
uv run uvicorn config.asgi:application --reload
```

```bash
# Terminal 2: the app on http://localhost:3000
cd frontend
pnpm install
pnpm dev
```

## Environment variables

Backend settings come from the environment, or from `backend/.env` for local development (never committed).

| Variable | Default | Purpose |
|---|---|---|
| `DJANGO_SECRET_KEY` | none, required | Django signing key |
| `DJANGO_DEBUG` | `false` | Debug mode |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Host header allow-list |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | empty | Trusted origins behind a proxy |
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5433/weather_routing` | Postgres connection |
| `HERE_API_KEY` | empty | HERE Routing v8 and Autosuggest; without it live Plans and place search answer 503 |
| `PLAN_RATE_LIMIT_PER_MINUTE` | `10` | Plans per client IP per minute |
| `PLAN_RATE_LIMIT_PER_DAY` | `100` | Plans per client IP per day |
| `PLACE_RATE_LIMIT_PER_MINUTE` | `60` | Place searches per client IP per minute |
| `PLACE_RATE_LIMIT_PER_DAY` | `300` | Place searches per client IP per day |
| `HERE_ROUTING_BUDGET_PER_DAY`, `HERE_ROUTING_BUDGET_PER_MONTH` | `500`, `4500` | Most routing requests sent to HERE for everyone together; past them live Plans answer 503 until the next UTC day or month |
| `HERE_SEARCH_BUDGET_PER_DAY`, `HERE_SEARCH_BUDGET_PER_MONTH` | `1000`, `4500` | The same for HERE place search |
| `ORIGIN_SECRET` | empty | When set, every request but the health check must carry it in `X-Origin-Secret`, as the frontend's proxy does; others answer 403 |
| `PLAN_FORECAST_LOCATION_BUDGET` | `500` | Most distinct forecast locations one Plan asks Open-Meteo for (its free tier allows 600 a minute) |
| `DJANGO_HSTS_SECONDS` | `0` with debug, else one year | HSTS max-age |
| `LOG_LEVEL` | `INFO` | Root log level |
| `PORT`, `WEB_CONCURRENCY` | `8000`, `2` | Port and uvicorn workers in the Docker image |

Frontend:

| Variable | Default | Purpose |
|---|---|---|
| `API_PROXY_TARGET` | `http://localhost:8000` | Where `pnpm dev` and `vite preview` proxy `/api` |
| `API_ORIGIN`, `ORIGIN_SECRET` | none | On Vercel only: the API's address, and the secret `vercel.json` adds to each request it forwards there |
| `E2E_API_PORT`, `E2E_WEB_PORT` | `8100`, `3100` | Ports of the servers Playwright starts |
| `E2E_DATABASE_URL` | `postgres://postgres:postgres@localhost:5433/weather_routing_e2e` | The end-to-end API's own database, created if missing |

## How it works

A Plan is built in one `POST /api/plans` request:

1. **Routes.** HERE Routing v8 with `transportMode=truck` and the Gross Weight (Load + Tare, default Tare 35,000 lb, limited to 80,000 lb) asks for two alternatives. If fewer than three distinct Routes come back, the app routes through points offset to either side of the main Route's midpoint and labels the results as Detour Routes via the town they pass ([ADR 0005](docs/adr/0005-detour-routes-guarantee-three-options.md)). Near-duplicates (80% shared road) and detours more than 60% slower than the fastest Route are dropped.
2. **Checkpoints.** One at the Origin (mile 0), one every Sampling Interval of HERE's road miles, and one at the Destination (not duplicated when the last interval point is within 0.01 mi of it). Road miles are pinned to the polyline span by span, so mile 250 is where HERE says mile 250 is. Each Checkpoint's Coverage is half the gap back plus half the gap forward; Coverages add up to the Route's length exactly.
3. **ETAs.** Each Checkpoint's Drive Time comes from HERE's per-span durations, not a constant speed. With Hours of Service on (the default, [ADR 0004](docs/adr/0004-hours-of-service-shape-etas.md)), a 30-minute break comes after 8 h of driving, and a 10-hour rest after 11 h of driving or when the 14-hour duty window ends. Each Rest Stop sits exactly where its limit is reached. The driver starts rested; the 70-hour cycle is ignored. Worked example: 20 h of driving takes 8 + 0.5 + 3 + 10 + 8 + 0.5 + 1 = 31 h of Trip Time. A Checkpoint exactly at a Rest Stop gets the moment the truck arrives, before the rest.
4. **Forecast lookup.** Open-Meteo hourly forecasts (`wind_speed_10m`, `wind_gusts_10m`, `rain`, `showers`, `snowfall`, plus temperature and weather code for display), in mph and inches. Rain rate is `rain + showers`; snow rate is `snowfall` in inches of snow. Both are sums over the preceding hour, so an ETA reads the hour stamped at or after it. Sustained wind is instantaneous, so it is interpolated linearly between the two hours around the ETA. Gusts read the containing hour.
5. **Risk.** Each Risk Factor is classified on its own (tables below), wind after the Load Rules. The Checkpoint's Risk Level is the worst of the three, and the factor that set it is the Governing Factor (ties go to wind, then snow, then rain).
6. **Route Summary.** Risk Miles per level are the summed Coverage of the Checkpoints at that level, and Unknown Miles the Coverage of Unknown ones. Average Risk is the Coverage-weighted mean of Low 0, Moderate 1, High 2, Severe 3 and No Travel 4, leaving Unknown out (none if every Checkpoint is Unknown).
7. **Recommendation.** Routes are ranked by the tie-break order below. The response carries the deciding criterion and a comparison with every other Route, so the UI can say why in one sentence. If the fastest Route lost, the sentence explains why not that one and what the safer Route costs in time.

### Risk thresholds

Bands are continuous: each lower edge is inclusive and each upper edge exclusive, except where the spec says "more than".

| Level | Wind, sustained mph | Rain, in/hr | Snow, in/hr |
|---|---|---|---|
| Low | < 25 | < 0.10 | < 0.5 |
| Moderate | 25 – < 35 | 0.10 – < 0.25 | 0.5 – < 1.0 |
| High | 35 – < 45 | 0.25 – < 0.50 | 1.0 – < 2.0 |
| Severe | 45 – < 55 | 0.50 – 1.00 | 2.0 – 3.0 |
| No Travel | ≥ 55 | > 1.00 | > 3.0 |

So 35 mph is High, exactly 1.00 in/hr of rain is Severe, and 1.01 is No Travel.

**Load Rules** (wind only, on Load Weight, never Gross Weight; they only ever raise a level):

| Sustained wind | Load Weight | Wind level |
|---|---|---|
| ≥ 55 mph | any | No Travel |
| 45 – < 55 mph | over 30,000 lb | No Travel (instead of Severe) |
| 35 – < 45 mph | over 40,000 lb | Severe (instead of High) |

Exactly 30,000 or 40,000 lb does not trigger a rule.

### Recommendation tie-break order

Routes are ranked ascending by:

1. No Travel miles
2. Severe miles
3. High miles
4. Average Risk
5. Trip Time

Miles are compared rounded to 0.1 mi and Average Risk to 0.01, so float noise never decides, except that any miles at a level, however few, rank behind none: a sliver of No Travel at a Destination never ties with an open road. An Average Risk of none (every Checkpoint Unknown) ranks last on that key. The spec's order starts at Severe miles; No Travel goes first so a closed road never beats a hazardous one ([ADR 0001](docs/adr/0001-no-travel-ranks-before-severe.md)). If every Route has No Travel miles, the Plan still recommends the best one but is marked **No Safe Route**.

### Assumptions and decisions

- **Sustained wind, not gusts.** Wind is classified on the 10 m sustained speed, as NWS and state DOT high-wind truck advisories are. Gusts are shown but never change a level ([ADR 0002](docs/adr/0002-classify-on-sustained-wind.md)).
- **Band edges.** As in the table: lower edges inclusive, and the spec's "more than" wins at the top of rain and snow. Shown values never contradict their level: 34.96 mph (Moderate) is shown as 34.9, not rounded up to a High-looking 35.
- **Unknown.** A Checkpoint whose forecast could not be fetched, or whose ETA lies beyond the forecast, is Unknown. It is never treated as Low: it counts as Unknown Miles, is drawn grey on the map (a hollow ring at the Checkpoint) and striped in the Route Summary bar, and is left out of Average Risk. The Plan's `forecast_status` is `complete` when no Checkpoint is Unknown, `unavailable` when all are, and `partial` otherwise. A forecast outage still produces a Plan.
- **Road miles.** Distances and Checkpoint spacing use HERE's road miles, not the polyline's straight-line length.
- **Time zones.** The Departure Time is wall-clock time at the Origin and is stored in UTC. Each ETA is shown in its Checkpoint's own zone with the zone's abbreviation (e.g. MDT), using an offline zone lookup. A time the clocks skip in spring is rejected; a repeated autumn time means its first occurrence.
- **Forecast horizon.** Departures can be at most an hour in the past and at most 14 days ahead. Open-Meteo forecasts reach 16 days; ETAs past that are Unknown.
- **Forecast grid and cache.** Forecasts are fetched per fixed 0.25° grid cell (about 17 miles) and cached in Postgres per cell for an hour. Checkpoints in one cell share a forecast. The Corridor heatmap uses the same 0.25° grid within about 30 miles of the Routes, so Checkpoint cells double as Corridor points. One Plan asks for at most 500 distinct locations: Checkpoint cells always come first, and a Corridor that would go over is thinned to the finest coarser grid (0.5°, 1°, 1.5° or 2°) that fits, keeping the node nearest every point of the Routes; the Corridor payload's `step_deg` says which grid was used. If even the 2° Corridor needs more locations than are left, it gets only those left, spread along the Routes. "Re-run with latest weather" always fetches anew ([ADR 0006](docs/adr/0006-snap-forecasts-to-a-fixed-grid.md)).
- **Plans are immutable.** A Plan is a snapshot of the forecasts at one moment, labelled "Forecast from <time>": when the oldest forecast that gave it weather was fetched, which for cached weather can be earlier than the Plan itself. A Plan built with no forecast at all says so instead. Re-running creates a new Plan from the same Trip, even after its Departure Time has passed.

## API

JSON under `/api` (Django Ninja, async). The contract is [`backend/openapi.json`](backend/openapi.json), from which the frontend's TypeScript types are generated; interactive docs at `/api/docs`.

| Endpoint | Success | Errors |
|---|---|---|
| `GET /health` | 200 | 503 |
| `GET /places/suggest?q=` | 200 `{suggestions}` (empty under 3 characters) | 422, 429, 503 `place_search_unavailable` |
| `POST /plans` | 201 Plan | 400, 422 `validation_error` / `no_route_found`, 429, 503 `routing_unavailable` / `forecast_busy` |
| `GET /plans/{id}` | 200 Plan (cacheable for good: Plans never change) | 404 |
| `GET /plans/{id}/corridor` | 200 Corridor: per grid point, wind, gust, rain, snow and Risk Level for Forecast Hours 0–48 | 404 |
| `POST /plans/{id}/rerun` | 201 new Plan for the same Trip, forecasts fetched anew | 404, 409 `scenario_plan_rerun`, plus the `POST /plans` errors |
| `GET /scenarios` | 200 list | |
| `POST /scenarios/{slug}/plans` | 201 Plan replayed offline from the recording | 404, 422, 429 |

`POST /plans` takes `{origin: {label, lat, lng}, destination, departure_time: "YYYY-MM-DDTHH:MM", load_weight_lb, tare_weight_lb = 35000, sampling_interval_mi: 10 | 25 | 50 = 25, hours_of_service = true}`. Scenario replays take `{sampling_interval_mi, hours_of_service}`.

A Plan's `created_at` is when it was built; `forecast_fetched_at` (UTC) is when the oldest forecast that gave its Checkpoints or Corridor weather was fetched, so two Plans built from the same cached weather share it. It is `null` for a Scenario Plan (its recording date is `scenario.forecast_date`), when no forecast was available, and for Plans saved before it was recorded. The Corridor's `step_deg` is 0.25 unless a long Plan's Corridor was thinned to stay within its location budget.

Every error has the same body:

```json
{ "code": "validation_error", "message": "Gross Weight (Load Weight + Tare Weight) is 85,000 lb; the limit is 80,000 lb.", "field": "load_weight_lb" }
```

`field` is the dotted request path (`origin.lat`) for validation errors and `null` otherwise. Request bodies accept only their documented fields: anything else is a 422 naming the field. A wrong method is a 405 `method_not_allowed`. A 429 `rate_limited` carries `Retry-After`. Limits are per client IP (`X-Vercel-Forwarded-For`, else the first `X-Forwarded-For` hop; for IPv6, its /64 network) and counted in Postgres. A 403 `forbidden` means the request did not come through the frontend's proxy. Place suggestions are cached for a day in each server process's memory.

## Scenarios

Scenarios are real HERE routes and real archived forecasts of a storm, recorded once and replayed through the same provider interfaces as live data. They serve three purposes: a reviewer can see severe weather without waiting for it, the backend tests use them as realistic fixtures, and the end-to-end tests run on them with no network. A Plan from a Scenario is always labelled "Recorded storm" and cannot be re-run.

| Scenario | Trip | What happens |
|---|---|---|
| `wyoming-high-wind` | Denver → Salt Lake City, 45,000 lb, 12 Mar 2026 08:00 MDT | Sustained 45–51 mph winds on I-80 in southern Wyoming. With the Load Rules, I-80 has 75 No Travel and 100 Severe miles. The Recommendation is I-70 W, 40 minutes slower than I-80. |
| `hurricane-francine-rain` | Houston → New Orleans, 45,000 lb, 11 Sep 2024 07:00 CDT | Hurricane Francine's rain bands. US-90 has 50 No Travel miles and the Detour Route via Lecompte 47.9. The Recommendation is I-10 E, which has none. |

Forecasts come from Open-Meteo's Historical Forecast API (archived best-match forecasts). To re-record (one HERE routing request per Scenario, plus detours if needed):

```bash
cd backend && set -a && . ./.env && set +a && uv run python -m providers.scenarios.record wyoming-high-wind
```

## Testing

| | Backend (`backend/`) | Frontend (`frontend/`) |
|---|---|---|
| Lint and format | `uv run ruff check . && uv run ruff format --check .` | `pnpm exec biome ci .` |
| Types | `uv run pyright` (strict) | `pnpm typecheck` |
| Unit and integration | `uv run pytest` (`--cov` for coverage) | `pnpm test` (`pnpm test:coverage`, 80% gate) |
| End to end | | `pnpm test:e2e` |
| API contract | `uv run python manage.py export_openapi_schema --api config.api.api --indent 2 --sorted --output openapi.json` | `pnpm gen:api` |

- **Domain unit tests** pin every threshold edge, the Load Rules, Hours of Service (including the 20-hour worked example), sampling and the Recommendation with literal expected values from the spec.
- **Property tests** (Hypothesis) check invariants: Coverages sum to the Route's length, more load or worse weather never lowers a level, and the Recommendation does not depend on the order the Routes are listed in, except complete ties, which keep the given order.
- **Provider tests** run against recorded real HERE and Open-Meteo responses with respx. **Plan and API tests** run against Postgres.
- **Frontend tests** (Vitest + Testing Library) render the Plan view from the Scenario Plans recorded from the API, and drive the map layers against a recording fake map.
- **End-to-end tests** (Playwright, Chromium, desktop and a Pixel 7 viewport) start Django on port 8100, on its own `weather_routing_e2e` database (created if missing, so test Plans and rate-limit counts never land in the development database), and the production build on 3100, then exercise the planner, form validation, a Scenario replay, Route selection and its link, the Checkpoint timeline, the heatmap layer, slider and playback, reload, moving between pages, an unknown Plan, an unknown address, a crashed page and the theme. Every Plan is a Scenario replay. Every external host is blocked: a request to anything other than the local servers fails the test, except the OpenFreeMap basemap, which is allowed to fail (the map then falls back to a plain local style); one test serves a small stand-in for it with a label layer, to cover what only runs on a basemap with labels. One test asserts that the Routes and the heatmap are really drawn, before and after a theme switch. Locally, running servers on those ports are reused. Before the first run: `pnpm exec playwright install chromium`.

CI (`.github/workflows/ci.yml`) runs all of the above, checks that `openapi.json` and the generated types are up to date, and uploads the Playwright report when the end-to-end job fails.

## Architecture

```
backend/
  domain/        framework-free Python: risk, Load Rules, sampling and Coverage, ETAs with
                 Hours of Service, Route Summary, Recommendation, forecast grid, Corridor;
                 ports (Protocols) for the providers (ADR 0009)
  providers/     HERE routing, detours and place search; Open-Meteo; Scenario recording and
                 replay; offline time-zone lookup (httpx, async)
  plans/         the one Django app: models, Plan building (domain + providers), forecast
                 cache, rate limits, Ninja routers and schemas
  config/        settings, API wiring, JSON error handling, ASGI
frontend/src/
  routes/        TanStack Router file routes: / (planner) and /plan/$planId
  features/trip/     Trip form, place search, Scenario list
  features/plan/     Plan view: Recommendation, Route Summaries, Checkpoint timeline, map layers
  features/heatmap/  Corridor heatmap raster, scales, Forecast Hour controls
  api/           generated OpenAPI types, typed client, TanStack Query options
  lib/           formatting, Risk Levels and thresholds, time zones
frontend/e2e/    Playwright tests
```

Stack: Django 6.1 + Django Ninja on uvicorn ([ADR 0003](docs/adr/0003-django-ninja-over-drf.md)), Postgres 18, React 19, TanStack Router and Query, Tailwind 4 with shadcn (Base UI), MapLibre on OpenFreeMap styles. HERE serves both routing and place search ([ADR 0007](docs/adr/0007-here-for-routing-and-search.md)). Plans are built in worker threads, so the event loop stays free.

## Deployment

The app runs at https://weather-aware-routing-psi.vercel.app: the frontend on Vercel, Django with Postgres on Railway in US East ([ADR 0008](docs/adr/0008-vercel-frontend-railway-backend.md)). The API has no address of its own to visit; it is served under `/api` there. Vercel deploys every push to `main` at once; Railway waits for CI to pass first. To deploy it again from scratch:

**Railway (API and Postgres).** A Postgres service, and a service from this repository with root directory `/backend`, built from its `Dockerfile`. The container runs migrations on start and listens on Railway's `PORT`. Health check path: `/api/health` (200 once the database answers). Set:

| Variable | Value |
|---|---|
| `DJANGO_SECRET_KEY` | a long random string |
| `DJANGO_ALLOWED_HOSTS` | the service's Railway domain and `healthcheck.railway.app` (Railway's health checker sends that Host) |
| `DATABASE_URL` | a reference to the Postgres service's `DATABASE_URL` |
| `HERE_API_KEY` | the HERE key |
| `ORIGIN_SECRET` | another long random string, the same as on Vercel |
| optional | the rate limits and HERE budgets above, `PLAN_FORECAST_LOCATION_BUDGET`, `WEB_CONCURRENCY`, `LOG_LEVEL` |

**Vercel (frontend).** Root directory `frontend/`; [`frontend/vercel.json`](frontend/vercel.json) holds the rest: the `/api` proxy, and the SPA fallback, so a reload of `/plan/<id>` serves the app instead of a 404. Set `API_ORIGIN` (`https://` and the Railway domain, no trailing slash) and `ORIGIN_SECRET`.

### Protecting the HERE key

- The key stays on the API server. The browser only calls `/api`, and the key is never logged.
- Each client IP has its own limits on Plans and place searches.
- Everyone together has a daily and a monthly budget of HERE requests. HERE itself only sends usage alerts and never stops, so this is the hard cap. The defaults stay under its free monthly allowance (about 5,000 truck routes and 5,000 searches). Once spent, recorded Scenarios still work.
- Rate limits count by `X-Vercel-Forwarded-For`, which Vercel sets to the visitor's address (Railway replaces the usual `X-Forwarded-For` with the address of Vercel's proxy). A client calling the Railway domain directly could make one up, so the API refuses requests without `ORIGIN_SECRET`.

## Known limitations

- **Weather is per grid cell.** A Checkpoint's weather is its 0.25° cell's forecast, which can be up to about 10 miles from the Checkpoint. The heatmap interpolates between the same 0.25° points (about 17 miles apart), so it shows weather systems, not local gusts in a canyon.
- **Hourly resolution.** Rain and snow are hourly totals and can hide short downpours; wind between hours is a straight-line interpolation.
- **Simplified Hours of Service.** No 70-hour cycle, no split sleeper berth, and the driver always starts rested. Rest Stops sit where the clock runs out, not at a real truck stop.
- **Detour Routes are heuristic.** Offsetting the midpoint finds plausible alternatives, not optimal ones. A corridor-locked trip can still end up with fewer than three Routes; the Plan then shows the ones it found.
- **Location budget.** One Plan asks Open-Meteo for at most 500 locations. Three very long Routes at a 10 mi Sampling Interval can have more Checkpoint cells than that: the 500 are then spread evenly along each Route, the other Checkpoints are Unknown (the Plan says its forecast is partial and counts their Unknown Miles), and the heatmap gets no locations of its own. A wider Sampling Interval avoids it.
- **Forecast reach.** Beyond Open-Meteo's 16-day forecast, ETAs are Unknown. A Plan is a snapshot: it does not update itself as forecasts change.
- **Scenario forecasts are archived best-match model output**, not exactly the forecast that was published that morning.
- **Abuse protection is per IP, plus the HERE budgets.** There are no accounts, so someone with many addresses can use up a day's HERE budget for everyone. The place-search cache is per process.

## Data and licences

- **Weather:** [Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The free API is for non-commercial use only, within its limits (600 calls a minute, 5,000 an hour, 10,000 a day, each location counting as one call). Commercial use needs an Open-Meteo subscription.
- **Routes and places:** [HERE](https://www.here.com/) Routing v8 and Autosuggest, under HERE's terms of service for your API key.
- **Map:** [OpenFreeMap](https://openfreemap.org/) styles and tiles, data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL).

The app credits all three in the map's ⓘ button.
