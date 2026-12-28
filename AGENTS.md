# AGENTS.md

## Project

Fatness is a mobile-first workout tracker.

Stack:

* `web/`: React 19, Vite, TypeScript, React Router, TanStack Query, PWA
* `api/`: Node.js, Fastify, TypeScript, Zod, Prisma
* `scraper/`: Python, FastAPI, Playwright; reads gym occupancy from MySports (reachable only inside the compose network)
* `occupancy-sampler`: job from the `api` image (`api/src/jobs/occupancySampler.ts`), stores occupancy samples
* Database: PostgreSQL
* Deployment: Docker Compose (`web`, `api`, `scraper`, `occupancy-sampler`, `postgres`) behind host Nginx

Prefer small, targeted changes. Follow existing patterns before introducing new abstractions or dependencies.

Do not reset databases or run destructive Git operations without asking la first.

---

## Workflow

The owner's global agent rules apply ("Working In Repos" and "Pull Requests And Merging"): one task, one branch, one PR against `main`, merged when it has no conflict with `main`, the checks under "Validation" that fit the change pass and are named in the PR (there is no GitHub CI), and the self-review has no open findings.

Domain, server, ports, deploy steps and rollback are in the private server-stacks repo, `docs/fatness.md`. Keep them out of this public repo.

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

For a local run, `cp .env.example .env` and use your own dev values. If a port is taken, change `WEB_PORT`, `API_PUBLIC_PORT` or `POSTGRES_PORT` there.

The `api` container runs three things on **every** start (`api/Dockerfile`): `prisma migrate deploy`, the seed, then the server.

* The seed (`api/prisma/seed.ts`) resets the standard template plan: it deletes and recreates all exercises of its six days with new ids. Manual changes to the template, and set presets attached to its exercises, are gone after the next start. Change the template in `seed.ts`.
* User-owned plans are not touched. Keep it that way: nothing in the seed may delete rows outside the template plan.
* It also gives every account in `ADMIN_EMAILS` the admin role again.
* If the migration or the seed fails, the API does not start.

### Production safety

* Deploy only the merged `main`, from a clean checkout. Never overwrite live-only changes or existing values in the live `.env`.
* Dump the database before a deploy that brings a new Prisma migration. Ask la before deploying a migration that cannot be rolled back.
* Never remove volumes or reset the production database.
* Production secrets (`JWT_SECRET`, `SCRAPER_INTERNAL_TOKEN`, `OCCUPANCY_READ_TOKEN`, VAPID keys, database password) live only in the live `.env`. Never commit, print or copy them; `.env` is gitignored, `.env.example` lists the keys.

---

## TypeScript

Both projects use strict TypeScript. Do not weaken it or hide real errors with `@ts-ignore` or `any`.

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

Use the existing authentication middleware for protected routes. The one exception is `GET /api/v1/occupancy/now` for other services of the owner: read-only, with `OCCUPANCY_READ_TOKEN` as bearer token (not set: closed).

Use the existing admin middleware for admin routes.

Frontend role checks are **not authorization**.

Always enforce ownership and permissions server-side using the authenticated user.

Use `409` for state conflicts, as the existing routes do.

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
/push-handler.js      no-store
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

### Scraper-only change

```bash
cd scraper
uv run --no-project --with-requirements requirements.txt --python 3.12 python -m unittest test_main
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
