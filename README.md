# Prowider — Lead Generation & Automatic Distribution System

Prowider is a full-stack Lead Generation and Automatic Distribution System built with **Next.js (App Router)**, **TypeScript**, **PostgreSQL (Neon)**, **Prisma ORM**, and **Tailwind CSS**, structured as a single **Vercel-ready** application.

Customers submit unauthenticated service enquiries, which are atomically distributed to **exactly 3 distinct eligible service providers** using service-specific mandatory rules, fair persistent round-robin rotation, and UTC monthly quota enforcement — paired with a secure admin dashboard, simulated payment webhooks, and a Vercel Cron-driven transactional outbox.

## Key Features

- **Customer Enquiry System (`/request-service`):** DB-driven service selector, canonical Indian mobile normalization (`+91XXXXXXXXXX`), strict Zod validation, dual-layer duplicate prevention (`409`), rate limiting, and double-submit protection.
- **Concurrency-Safe Distribution Engine:** PostgreSQL `FOR UPDATE` locking in a strictly acyclic hierarchy, batched `UNNEST` atomic quota reservation, persistent per-service round-robin cursor, structured pending failure reasons, and bounded retries with jitter.
- **Secure Admin Dashboard (`/admin`):** `scrypt` password hashing, SHA-256-hashed PostgreSQL sessions (`HttpOnly`, `SameSite=Lax`, production `Secure`), brute-force rate limiting, overview metrics, provider quota overview (`MonthlyProviderUsage`), searchable/filterable/paginated leads table, lead detail pages, and outbox recovery (`/admin/recovery`).
- **Simulated Subscription & Payment Webhooks:** Server-priced plans, `POST /api/subscribe`, raw-body HMAC-SHA256 webhook verification (`timingSafeEqual`), dual-layer database idempotency (`webhook_events` + row locks), and payment history APIs.
- **Transactional Outbox & Vercel Cron:** Atomic `outbox_events` persistence inside domain transactions, processed via authenticated `GET /api/cron/process-outbox` (configured in `vercel.json`), with simulated idempotent notifications (`SIMULATED_LOG`), typed `AppError` handling, and immutable `AuditLog`.

## Technology Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript 5, Tailwind CSS 4
- **Database / ORM:** PostgreSQL (Neon Cloud), Prisma 6 (`6.19.3`)
- **Validation & Security:** Zod 4, Node `crypto` (`scrypt`, `timingSafeEqual`, HMAC-SHA256, `SHA-256`)
- **Rate Limiting:** Upstash Redis REST (optional, recommended for Vercel multi-instance production) with bounded in-memory fallback
- **Deployment:** Vercel (Next.js + Vercel Cron) + Neon Cloud PostgreSQL

## Architecture

```mermaid
flowchart LR
    Customer["Customer (/request-service)"] --> Next["Next.js on Vercel (SSR + API Routes)"]
    Admin["Admin (/admin)"] --> Next
    Cron["Vercel Cron (/api/cron/process-outbox)"] --> Next
    Gateway["Webhook Caller"] -->|"HMAC-SHA256 POST"| Next
    Next -->|"Pooled DATABASE_URL"| DB["Neon Managed PostgreSQL"]
```

## Provider-Service Mapping & Allocation Rules

Every allocated lead receives **exactly 3 distinct eligible providers** (monthly quota: `10` leads per provider per UTC calendar month):

| Service | Mandatory | Optional Pool (Ordered) | Optional Picked | Total |
| --- | --- | --- | --- | --- |
| `Service 1` | Provider 1 | Provider 2, Provider 3, Provider 4 | 2 | 3 |
| `Service 2` | Provider 5 | Provider 6, Provider 7, Provider 8 | 2 | 3 |
| `Service 3` | Provider 1, Provider 4 | Provider 2, Provider 3, Provider 5, Provider 6, Provider 7, Provider 8 | 1 | 3 |

## Local Development

```bash
npm install
cp .env.example .env    # Configure Neon URLs and secrets
npm run db:generate
npm run db:migrate:deploy
npm run db:seed         # Creates 3 services, 8 providers, mappings, and admin user
npm run dev             # http://localhost:3000
```

## Deploying to Vercel

1. Push this repository to GitHub (`https://github.com/pratik3046/Prowider.git`).
2. Import the project in **Vercel** (Framework Preset: **Next.js** — `build` automatically runs `prisma generate && next build`).
3. Add these Environment Variables in **Vercel Project Settings → Environment Variables**:
   - `DATABASE_URL` — Neon pooled connection string (`?sslmode=require&pgbouncer=true&connect_timeout=15&pool_timeout=20`)
   - `DIRECT_URL` — Neon direct connection string (`?sslmode=require&connect_timeout=15`)
   - `PAYMENT_WEBHOOK_SECRET` — random string (`32+` chars)
   - `CRON_SECRET` — random string (`24+` chars) used automatically by Vercel Cron to authenticate `/api/cron/process-outbox`
   - `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` *(recommended for multi-instance rate limiting on Vercel)*
4. Ensure all migrations are applied to your production Neon database:
   ```bash
   npm run db:migrate:deploy
   ```
5. Deploy! `vercel.json` schedules the outbox processor cron (`0 0 * * *`, compatible with both Hobby and Pro plans).

## API Overview

| Group | Endpoints | Auth |
| --- | --- | --- |
| Public | `GET /api/services`, `POST /api/enquiries` | Public (rate limited) |
| Auth | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Public / Session |
| Admin Dashboard | `GET /api/admin/dashboard`, `GET /api/admin/providers`, `GET /api/admin/leads`, `GET /api/admin/leads/[id]` | `ADMIN` |
| Payments & Subscriptions | `POST /api/subscribe`, `GET /api/admin/payments`, `GET /api/admin/payments/[id]` | `ADMIN` |
| Webhooks | `POST /api/webhook/payment-success` | HMAC-SHA256 |
| Recovery | `GET /api/admin/recovery/jobs`, `GET /api/admin/recovery/jobs/[id]`, `POST /api/admin/recovery/jobs/[id]/retry` | `ADMIN` |
| Cron | `GET /api/cron/process-outbox` | `Bearer CRON_SECRET` |

## Checks & Production Build

```bash
npm run typecheck
npm run lint
npm run build
```

## Known Limitations

- **Simulated payments & notifications:** Payment webhooks (`SIMULATED_WEBHOOK`) and notifications (`SIMULATED_LOG`) are simulated; integrate real gateways/providers before charging money or sending email/SMS.
- **Rate limiting fallback:** Without `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, rate limiting falls back to a bounded in-memory window (configure Upstash for multi-instance Vercel serverless production).
- **Dependency audit:** `npm audit --omit=dev` reports 4 high-severity transitive advisories in `@prisma/config` (`deepmerge-ts`, `effect`), resolved only by a breaking major upgrade to Prisma 7.
- **Unused `test_runs` table in Neon:** Testing UI and APIs were removed from the codebase; the existing `test_runs` table remains in PostgreSQL to avoid running a destructive `DROP TABLE` migration automatically.
