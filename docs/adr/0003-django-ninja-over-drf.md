# Django Ninja instead of Django REST Framework

Evaluating a Trip fans out to the routing API and then batched weather calls for every route. Doing those calls concurrently with async views keeps a Plan under a few seconds. DRF is sync-first and needs adapters (adrf, `sync_to_async`) to get there. Django Ninja runs async natively, validates with Pydantic, and produces an OpenAPI schema that we generate the frontend's TypeScript client from. So we chose Ninja even though DRF is the more familiar Django default.
