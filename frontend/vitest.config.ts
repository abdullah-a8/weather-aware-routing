import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
	viteConfig,
	defineConfig({
		test: {
			environment: "jsdom",
			// The defaults, chosen on purpose (which also quiets Vitest's hints to
			// share workers): a fresh process and jsdom per test file, because
			// tests change process.env.TZ, the clock and globals such as fetch.
			pool: "forks",
			isolate: true,
			setupFiles: ["./src/test/setup.ts"],
			include: ["src/**/*.test.{ts,tsx}"],
			coverage: {
				provider: "v8",
				include: ["src/**/*.{ts,tsx}"],
				exclude: ["src/components/ui/**", "src/**/*.gen.ts", "src/test/**"],
				thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
			},
		},
	}),
);
