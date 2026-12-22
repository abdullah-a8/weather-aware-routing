import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the real Django API and the production build.
 * Every Plan comes from a recorded Scenario, so no test needs HERE or
 * Open-Meteo (the tests fail if the browser even tries to reach them).
 *
 * Both servers get their own ports so a dev server on 3000/8000 is never
 * mistaken for them; locally an already running pair is reused. The API runs
 * on its own database (created if missing), so the tests never use up the
 * development database's rate limits or leave their Plans in it.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 8100);
const DATABASE_URL =
	process.env.E2E_DATABASE_URL ??
	"postgres://postgres:postgres@localhost:5433/weather_routing_e2e";
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3100);
const CI = !!process.env.CI;

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: CI,
	retries: CI ? 1 : 0,
	workers: CI ? 2 : undefined,
	reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
	timeout: 30_000,
	expect: { timeout: 10_000 },
	use: {
		baseURL: `http://127.0.0.1:${WEB_PORT}`,
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
		// The app follows the system's theme: run as a driver whose system is
		// dark unless a test says otherwise.
		colorScheme: "dark",
	},
	projects: [
		{
			name: "chromium",
			use: {
				...devices["Desktop Chrome"],
				viewport: { width: 1440, height: 900 },
			},
			testIgnore: /mobile\.spec\.ts/,
		},
		{
			name: "mobile",
			use: { ...devices["Pixel 7"] },
			testMatch: /mobile\.spec\.ts/,
		},
	],
	webServer: [
		{
			name: "api",
			cwd: "../backend",
			command: `uv run python manage.py ensure_database && uv run python manage.py migrate --noinput && uv run uvicorn config.asgi:application --host 127.0.0.1 --port ${API_PORT} --lifespan off`,
			url: `http://127.0.0.1:${API_PORT}/api/health`,
			reuseExistingServer: !CI,
			timeout: 120_000,
			env: {
				DATABASE_URL,
				// Throwaway, for this local server only.
				DJANGO_SECRET_KEY:
					process.env.DJANGO_SECRET_KEY ?? "e2e-only-not-secret",
				// No HERE key: a test can only ever replay a Scenario.
				HERE_API_KEY: "",
				// Every test creates Plans from one address.
				PLAN_RATE_LIMIT_PER_MINUTE: "10000",
				PLAN_RATE_LIMIT_PER_DAY: "100000",
				PLACE_RATE_LIMIT_PER_MINUTE: "10000",
				PLACE_RATE_LIMIT_PER_DAY: "100000",
				LOG_LEVEL: "WARNING",
			},
		},
		{
			name: "web",
			command: `pnpm build && pnpm exec vite preview --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
			url: `http://127.0.0.1:${WEB_PORT}`,
			reuseExistingServer: !CI,
			timeout: 120_000,
			// `vite preview` proxies /api like the dev server (server.proxy).
			env: { API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
		},
	],
});
