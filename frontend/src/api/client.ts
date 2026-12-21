import createClient from "openapi-fetch";
import type { paths } from "./schema.gen";

/**
 * Typed client for the Django Ninja API. Paths already include the `/api`
 * prefix, which Vite (dev) and Vercel (prod) route to the backend.
 *
 * The base URL is the page's own origin (a `Request` needs an absolute URL
 * outside browsers), and `fetch` is looked up per call rather than captured
 * once, so tests can stub it.
 */
export const api = createClient<paths>({
	baseUrl: globalThis.location?.origin ?? "",
	fetch: (request) => globalThis.fetch(request),
});
