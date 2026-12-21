import createClient from "openapi-fetch";
import type { paths } from "./schema.gen";

/**
 * Typed client for the Django Ninja API. Paths already include the `/api`
 * prefix, which Vite (dev) and Vercel (prod) route to the backend.
 */
export const api = createClient<paths>({ baseUrl: "" });
