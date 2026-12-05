# Fatness Testing

This is a separate testing workspace for Fatness. Use it to try new changes
without touching the main `/root/workspace/fatness` workspace.

## Stack

- Web: React, Vite, TypeScript
- API: Node.js, Fastify, TypeScript
- Database: PostgreSQL with Prisma
- Deployment: Docker Compose for web, API, and Postgres

## Local Development

Copy environment defaults:

```bash
cp .env.example .env
```

Install dependencies:

```bash
cd api && npm install
cd ../web && npm install
```

Start Postgres:

```bash
docker compose up -d postgres
```

Run migrations and seed data:

```bash
cd api
npm run prisma:migrate
npm run prisma:seed
```

Run the API:

```bash
cd api
npm run dev
```

Run the web app:

```bash
cd web
npm run dev
```

## Docker

Build and run the testing stack:

```bash
./start-testing.sh
```

Web runs on `http://localhost:8081`.
API runs on `http://localhost:3024/api/v1`.
Postgres is exposed on `localhost:55432`.

Stop testing:

```bash
./stop-testing.sh
```
