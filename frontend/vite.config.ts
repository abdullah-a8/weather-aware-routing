import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackRouter } from "@tanstack/router-plugin/vite";

import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const config = defineConfig({
	resolve: { tsconfigPaths: true },
	plugins: [
		devtools(),
		tailwindcss(),
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		viteReact(),
	],
	server: {
		port: 3000,
		proxy: {
			// Same-origin /api in dev, mirroring the Vercel rewrite in production.
			"/api": {
				target: process.env.API_PROXY_TARGET ?? "http://localhost:8000",
				changeOrigin: true,
			},
		},
	},
});

export default config;
