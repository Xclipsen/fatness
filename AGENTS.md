# AGENTS.md

## Project

Fatness is a mobile-first workout tracker.

Stack:

* `web/`: React 19, Vite, TypeScript, React Router, TanStack Query, PWA
* `api/`: Node.js, Fastify, TypeScript, Zod, Prisma
* `scraper/`: Python, FastAPI, Playwright; reads gym occupancy from MySports (internal only, port `8000`)
* `occupancy-sampler`: job from the `api` image (`api/src/jobs/occupancySampler.ts`), stores occupancy samples
* Database: PostgreSQL
* Deployment: Docker Compose (`web`, `api`, `scraper`, `occupancy-sampler`, `postgres`) behind host Nginx

Prefer small, targeted changes. Follow existing patterns before introducing new abstractions or dependencies.

Do not reset databases or run destructive Git operations without asking la first.

---

## Workflow

Global rules: `/root/workspace/agent-rules/AGENTS.md` (sections "Working In Repos" and "Pull Requests And Merging").

* Development, builds and tests run on `netcup` in `/root/workspace/fatness`; worktrees go to `/root/workspace/.worktrees/fatness/<branch>`. `ionos` only holds the live checkout.
* One task = one branch (`feat|fix|chore|exp/<topic>`) = one PR against `main`. Commit and push always, open a draft PR early.
* Merge on green, no okay needed: branch up to date with `main`, the checks under "Validation" pass on `netcup` and are named in the PR (there is no GitHub CI), self-review without open findings. Squash merge, branch deleted.
* Wait for la's "merge" only for the global exceptions: auth, secrets, permissions, Nginx, Docker/compose or cron configs, new services or domains.
* Deploy right after the merge (see "Production deployment").

---

## Repository

```text
api/
  prisma/
    schema.prisma
    migrations/
    seed.ts
  src/
    modules/
    middleware/
    config/
    db/

web/
  src/
    core/
      api/
      auth/
      cache/
      models/
    features/
  vite.config.ts
  nginx.conf
```

Important files:

* `api/src/server.ts` — Fastify setup and `/api/v1` registration
* `api/prisma/schema.prisma` — database source of truth
* `web/src/core/api/client.ts` — central frontend API client
* `web/src/App.tsx` — routing, navigation and app shell
* `web/nginx.conf` — SPA/API proxy and PWA cache rules

---

## Commands

The API and web app are separate npm projects.

### API

```bash
cd api
npm install
npm run dev
npm test
npm run build
```

Prisma:

```bash
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
```

### Web

```bash
cd web
npm install
npm run dev
npm test
npm run build
```

There is currently **no lint script**. Do not invent `npm run lint`.

### Docker

```bash
docker compose up -d --build
```

### Production deployment

Production (`gym.xclipsen.de`) runs on `ionos` in `/root/workspace/fatness`, a git checkout on `main` (compose project `fatness`). Deploy only the merged `main`; from `netcup` hand the deploy to `ionos` via `delegate_task`. Never rsync a working tree there.

1. `git status -sb` must be clean and on `main`. If not, stop and report; never overwrite live-only changes.
2. New environment variables: add them to the live `.env` without replacing existing values.
3. If the merge brings a new Prisma migration, dump the database first: `docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > backups/pre-deploy-$(date +%Y%m%d-%H%M%S).sql.gz`. Ask la before deploying a migration that cannot be rolled back.
4. `git pull --ff-only`, then `docker compose up -d --build`. The API container runs `prisma migrate deploy` before starting.
5. Check `docker compose ps` (all five services up, healthchecks healthy), `curl -fsS http://127.0.0.1:3023/health`, `curl -fsS -o /dev/null http://127.0.0.1:8088/`, and `docker compose logs --tail=100 api scraper occupancy-sampler`.
6. If checks fail: `git checkout --detach <previous commit>`, `docker compose up -d --build` again, and report. The next deploy starts with `git checkout main`.

Never remove volumes or reset the production database.

Ports (production values from the live `.env`):

* Web: `8088` (`WEB_PORT`; compose default `8080`)
* API host port: `3023` (`API_PUBLIC_PORT`), container port `3000`
* PostgreSQL: `127.0.0.1:5432`
* Scraper: `8000`, internal only

### Secrets and test instance

* Production secrets (`JWT_SECRET`, `SCRAPER_INTERNAL_TOKEN`, VAPID keys, database password) live only in the live `.env` on `ionos`. Never commit, print or copy them to `netcup`; `.env` is gitignored, `.env.example` lists the keys.
* Local runs on `netcup`: `cp .env.example .env` and use your own dev values. If a port is taken, change `WEB_PORT`, `API_PUBLIC_PORT` or `POSTGRES_PORT` there.
* Test instance: none on `netcup` yet. The old `/root/workspace/fatness-testing` on `ionos` (not a git checkout, not running) is to move to `netcup` as `fatness.test.xclipsen.de`; no action until la asks.

---

## TypeScript

Both projects use strict TypeScript.

Do not:

* weaken strict mode
* add `@ts-ignore` to hide real errors
* use unnecessary `any`
* mass-format unrelated files

Follow nearby formatting and naming conventions.

### API imports

The API uses NodeNext/ESM.

Relative API imports intentionally use `.js`:

```ts
import { prisma } from "../../db/prisma.js";
```

Preserve this convention.

The Vite frontend normally uses extensionless imports.

---

## API Rules

API routes belong under `api/src/modules/`.

The server already registers modules under:

```text
/api/v1
```

Do not duplicate that prefix inside feature modules.

Validate externally supplied data with Zod.

Use the existing authentication middleware for protected routes.

Use the existing admin middleware for admin routes.

Frontend role checks are **not authorization**.

Always enforce ownership and permissions server-side using the authenticated user.

Prefer existing error handling and status codes:

* `400` invalid input
* `401` unauthenticated
* `403` unauthorized
* `404` missing/inaccessible resource
* `409` state conflict

Preserve structured error codes when the frontend relies on them.

---

## Frontend Rules

Feature-specific code belongs under:

```text
web/src/features/
```

Shared infrastructure belongs under:

```text
web/src/core/
```

Put normal HTTP calls in:

```text
web/src/core/api/client.ts
```

instead of scattering raw `fetch()` calls through components.

Use TanStack Query for server-owned async state where appropriate.

When changing API response shapes, update both:

* API response/mapping
* frontend client/types/consumers

User-facing text should remain German unless explicitly requested otherwise.

Fatness is mobile-first. Always consider narrow screens, touch targets, scrolling, the bottom navigation and mobile keyboard behavior.

---

## Database

Persistent schema changes require:

1. update `api/prisma/schema.prisma`
2. create a migration
3. regenerate Prisma Client
4. update affected API/frontend code
5. run tests and builds

Do not use `prisma db push` as a replacement for repository migrations.

Do not run destructive commands such as:

```bash
prisma migrate reset
docker compose down -v
```

unless explicitly requested.

Preserve existing user/workout history wherever possible.

---

## Important Invariants

### Active workouts

A user can have at most one active workout.

Do not silently create, replace or delete an active workout to resolve a conflict.

Plan switches/deletions that conflict with an active workout should remain explicit conflicts.

### Training plans

Plans may be templates or user-owned.

User plan modifications must enforce ownership server-side.

Plans use soft deletion through `deletedAt`; normally exclude deleted plans rather than physically deleting them.

The standard template plan uses:

```text
00000000-0000-4000-8000-000000000001
```

Do not change this ID casually. Fallback/clone behavior depends on it.

### Workout history

Avoid breaking historical workout data when exercises or plans change.

Review Prisma relation `onDelete` behavior before changing relations or deletion logic.

### Prisma Decimal

Weight values backed by Prisma `Decimal` should be converted to normal JSON numbers at the API boundary when exposed to the frontend.

---

## PWA / Nginx

Be careful when changing PWA, service-worker or cache behavior.

Current Nginx intent:

```text
/index.html           no-cache
/sw.js                no-store
/registerSW.js        no-store
/manifest.webmanifest no-cache
/assets/*             immutable long-term cache
```

Do not give service-worker/application-shell files immutable asset caching.

Nginx also:

* provides SPA fallback to `index.html`
* proxies `/api/` to `api:3000`

The Vite development server currently does **not** provide the same `/api` proxy automatically.

Do not mistake that difference for an API implementation bug.

---

## Dependencies and Refactors

Before adding a dependency, check whether the existing stack already solves the problem.

Prefer existing libraries:

* Zod for validation
* TanStack Query for server state
* React Router for routing
* Lucide for icons

Do not introduce unrelated infrastructure or large refactors during small tasks.

Keep diffs focused and reviewable.

---

## Validation

### API-only change

```bash
cd api
npm test
npm run build
```

### Web-only change

```bash
cd web
npm test
npm run build
```

### API contract / full-stack change

```bash
cd api
npm test
npm run build

cd ../web
npm test
npm run build
```

If Prisma changed, also run the relevant Prisma generation/migration workflow.

If a check cannot be run, state that clearly instead of claiming it passed.

---

## Definition of Done

Before finishing:

* requested behavior works
* changes are scoped to the task
* TypeScript still builds
* relevant tests pass
* auth/ownership was not weakened
* API and frontend types agree
* database changes include migrations when needed
* mobile/PWA behavior was considered where relevant
* no secrets or unrelated dependencies were added

Report:

1. what changed
2. tests/builds run
3. anything not verified
4. any migration/configuration steps required
