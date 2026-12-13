# Development infrastructure

The Vite development server forwards `/health/` to the loopback API. In a production build these requests use the page origin. CI definitions live in `.github/workflows/`. The database provisioning and deployment gates are still open.
