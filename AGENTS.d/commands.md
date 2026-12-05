# Testing Commands

Use these commands from `/root/workspace/fatness-testing` unless a command changes directory explicitly.

## Install

```bash
cd api && npm install
cd ../web && npm install
```

## Docker Stack

Start testing:

```bash
./start-testing.sh
```

Stop testing:

```bash
./stop-testing.sh
```

After source changes that should be visible in the running app, rebuild and restart the affected service before phone/Tailscale testing:

```bash
docker compose up -d --build web
docker compose up -d --build api
```

For cross-service changes:

```bash
docker compose up -d --build
```

URLs:

- Web: `http://localhost:8081`
- API: `http://localhost:3024/api/v1`
- Health: `http://localhost:3024/health`
- Postgres: `localhost:55432`

## API

```bash
cd api && npm test
cd api && FATNESS_HOST_TESTS=1 npm test
cd api && npm run build
```

## Web

```bash
cd web && npm test
cd web && npm run build
```

## Prisma

Run host-side Prisma commands against the testing database with the host URL:

```bash
cd api && DATABASE_URL=postgresql://fatness_testing:fatness_testing@localhost:55432/fatness_testing npm run prisma:migrate
cd api && npm run prisma:generate
cd api && DATABASE_URL=postgresql://fatness_testing:fatness_testing@localhost:55432/fatness_testing npm run prisma:seed
```

## Validation Checklist

- API route or domain logic change: run `cd api && npm test` and `cd api && npm run build`.
- Frontend change: run `cd web && npm run build`, then `docker compose up -d --build web` if the running Docker app should reflect it.
- Prisma schema change: run migration, generate Prisma client, then API build/tests.
- Full app check: run `./start-testing.sh`, verify web and health URL, then stop if the user does not want it left running.
