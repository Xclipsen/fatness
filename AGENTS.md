# AGENTS.md

## Project

Fatness is a mobile-first workout tracker.

Stack:

* `web/`: React 19, Vite, TypeScript, React Router, TanStack Query, PWA
* `api/`: Node.js, Fastify, TypeScript, Zod, Prisma
* Database: PostgreSQL
* Deployment: Docker Compose + Nginx

Prefer small, targeted changes. Follow existing patterns before introducing new abstractions or dependencies.

Do not commit, push, deploy, reset databases, or perform destructive Git operations unless explicitly requested.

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

Production is hosted on the SSH target `ionos` in `~/workspace/fatness`.

When the user asks to push to GitHub or push to production, treat that as an explicit request to do both: commit and push the current scoped changes to GitHub, then deploy the same workspace state to production. Only perform one of the two when the user explicitly says GitHub-only or production-only.

Only deploy when the user explicitly requests it. First inspect the remote Git status and running containers. The production worktree may be dirty; never overwrite remote-only changes without explicit approval.

Deploy the current workspace with rsync while preserving the remote Git metadata, secrets, dependencies, build output, backups and database volume:

```bash
rsync -a --delete \
  --exclude='.git/' \
  --exclude='.env' \
  --exclude='backups/' \
  --exclude='node_modules/' \
  --exclude='dist/' \
  --exclude='**/__pycache__/' \
  ./ ionos:workspace/fatness/
```

Ensure new required environment variables are added to the remote `.env` without replacing existing production values. Then rebuild from the remote project directory:

```bash
ssh ionos 'docker compose -f "$HOME/workspace/fatness/docker-compose.yml" --project-directory "$HOME/workspace/fatness" up -d --build'
```

The API container runs `prisma migrate deploy` before starting. After deployment, verify `docker compose ps`, API health on port `3023`, the web response on port `8088`, and relevant container logs. Do not remove volumes or reset the production database.

Default ports:

* Web: `8080`
* API host port: `3023`
* API container port: `3000`
* PostgreSQL: `5432`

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
