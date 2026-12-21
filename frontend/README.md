# Frontend

The React SPA of Weather-Aware Truck Routing: the trip planner (`/`) and the Plan view (`/plan/$planId`). See the [root README](../README.md) for what the app does, how to run the whole stack, and the API.

Vite, React 19, TanStack Router (file routes in `src/routes/`) and TanStack Query, Tailwind 4 with shadcn (Base UI), and MapLibre on OpenFreeMap styles. API types are generated from `../backend/openapi.json`.

```bash
pnpm install
pnpm dev             # http://localhost:3000, proxies /api to API_PROXY_TARGET (default http://localhost:8000)
pnpm gen:api         # regenerate src/api/schema.gen.ts after the backend contract changes
pnpm exec biome ci . && pnpm typecheck && pnpm test:coverage && pnpm build
pnpm test:e2e        # Playwright; starts Django on :8100 and the production build on :3100
```
