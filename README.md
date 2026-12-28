# Fatness

Fatness is a mobile-first web workout tracker for a 6-day PPL training plan.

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

Build and run the full stack:

```bash
docker compose up -d --build
```

Web runs on `http://localhost:8080`.
API runs on `http://localhost:3023/api/v1` (`API_PUBLIC_PORT`).

