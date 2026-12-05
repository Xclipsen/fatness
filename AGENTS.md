# AGENTS.md

## Workspace Role

This is the testing workspace for Fatness. Use this folder for normal implementation, experiments, debugging, and validation before production release work.

Testing root:

```bash
/root/workspace/fatness-testing
```

Production root:

```bash
/root/workspace/fatness
```

Treat production as release-only. Modify, push, merge, deploy, or restart production only when the user explicitly asks for that.

## Project Map

- API source: `api/src`
- API generated output: `api/dist`
- Web source: `web/src`
- Web generated output: `web/dist`
- Prisma schema: `api/prisma/schema.prisma`
- Docker stack: `docker-compose.yml`
- Testing startup: `./start-testing.sh`
- Testing shutdown: `./stop-testing.sh`

Edit source files, not generated `dist` files, unless the user specifically asks about build artifacts.

## Expandable Agent Notes

Read these files when the task touches the matching area:

- `AGENTS.d/commands.md`: exact testing commands, URLs, database commands, and validation checklist.
- `AGENTS.d/features.md`: feature map for auth, onboarding, training plans, gyms, workouts, admin, progression, cache, and UI conventions.

Add new feature-specific notes under `AGENTS.d/` when a workflow becomes important enough to reuse. Keep the root `AGENTS.md` short and put details in focused files.

## Testing Commands

Install dependencies:

```bash
cd api && npm install
cd ../web && npm install
```

Start the testing stack:

```bash
./start-testing.sh
```

Stop the testing stack:

```bash
./stop-testing.sh
```

Run API tests:

```bash
cd api && npm test
```

Run API tests against the host-exposed testing database:

```bash
cd api && FATNESS_HOST_TESTS=1 npm test
```

Build API:

```bash
cd api && npm run build
```

Build web:

```bash
cd web && npm run build
```

Restart the affected Docker service after changes that should be tested through the running app:

```bash
docker compose up -d --build web
docker compose up -d --build api
```

For changes touching both sides, use:

```bash
docker compose up -d --build
```

Run Prisma migration in testing from the host:

```bash
cd api && DATABASE_URL=postgresql://fatness_testing:fatness_testing@localhost:55432/fatness_testing npm run prisma:migrate
```

Generate Prisma client:

```bash
cd api && npm run prisma:generate
```

Seed testing data:

```bash
cd api && DATABASE_URL=postgresql://fatness_testing:fatness_testing@localhost:55432/fatness_testing npm run prisma:seed
```

## Testing URLs

- Web: `http://localhost:8081`
- API: `http://localhost:3024/api/v1`
- API health: `http://localhost:3024/health`
- Postgres host port: `localhost:55432`

## Production Release Rule

When the user asks to push, release, deploy, finish a feature, merge to main, or restart production:

1. Validate the change here first.
2. Port only the relevant source, schema, migration, package, or config files to `/root/workspace/fatness`.
3. Follow the production `AGENTS.md` instructions from that folder.
4. Do not copy generated `api/dist` or `web/dist` by default.

## Coding Conventions

- API is TypeScript ESM with Fastify and Prisma.
- API routes mount under `/api/v1` from `api/src/server.ts`.
- Frontend is React, Vite, TypeScript, React Router, React Query, and `lucide-react`.
- Add frontend API calls in `web/src/core/api/client.ts`.
- Keep shared frontend types in `web/src/core/models/types.ts`.
- Preserve German user-facing labels and errors unless asked to change them.
- Use `rg` for searches.
- After source changes that affect phone/Tailscale testing, rebuild and restart the affected Docker container before reporting the URL as ready.
