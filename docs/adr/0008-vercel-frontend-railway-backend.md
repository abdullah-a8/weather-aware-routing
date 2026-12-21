# Frontend on Vercel, Django and Postgres on Railway

The reviewer's first click must never meet a cold start, so the backend runs as an always-on container on Railway Hobby, with Postgres on the same private network. The React app is a static SPA on Vercel, which rewrites `/api/*` to the Railway origin. The browser sees one origin, so there's no CORS. Upstream rewrite caching is turned off so Plans are never served stale. Free tiers that sleep (Render, Railway Free) were rejected for the cold-start reason alone.
