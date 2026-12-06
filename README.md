# CloudSentinel three-tier test app (TaskBoard)

A small task board used to test CloudSentinel's three-tier detection and deployment.

| Tier | Folder | Tech | Port | Health |
|---|---|---|---|---|
| Frontend | `frontend/` | nginx (unprivileged) serving a static HTML/CSS/JS UI; proxies `/api/` to the API | 8080 | `/health` |
| API | `backend/` | Node.js 20, Express, `pg` | 3000 | `/health`, `/api/health` |
| Database | (external) | PostgreSQL | 5432 | `/api/db-status` |

- The frontend reaches the API through `BACKEND_HOST` / `BACKEND_PORT` (default `backend:3000`).
- The API reads `DATABASE_URL`, or `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`. Without a database it stays healthy and reports `not configured`.
- All SQL is fixed; user input is passed only as bound parameters. The UI builds the DOM with `textContent`, never `innerHTML`.
- Both images run as non-root users.
hj
## Run locally

```
docker compose up --build
```

Open http://localhost:8080.
test1
