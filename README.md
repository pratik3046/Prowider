# Prowider

**Prowider** is a full-stack Lead Generation and Automatic Distribution System built with Next.js (App Router), TypeScript, Tailwind CSS, Prisma ORM, and Neon Cloud PostgreSQL.

> **Documentation policy:** All phase-by-phase progress is tracked exclusively in this `README.md`.

## Phase Progress

- **Phase 1 — Project Foundation & Database Architecture** *(In Progress — awaiting Neon PostgreSQL connection strings for live migration, seeding, and database verification)*
  - [x] Next.js App Router, TypeScript, Tailwind CSS, and ESLint initialized under `src/`
  - [x] Environment validation (`src/lib/env.ts`) and `.env.example` configured
  - [x] Normalized Prisma schema (`prisma/schema.prisma`) with PostgreSQL constraints and enums
  - [x] Hot-reload-safe Prisma singleton (`src/lib/prisma.ts`) and safe DB health check (`src/lib/db-health.ts`)
  - [x] Idempotent seed script (`prisma/seed.ts`)
  - [x] Minimal landing page showing server-side database connectivity status
  - [ ] Prisma migration generated and applied on Neon PostgreSQL
  - [ ] Initial seed executed and idempotency verified
  - [ ] Live database uniqueness constraints verified (without corrupting seeded data)

## Technology Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript 5
- **Styling:** Tailwind CSS 4
- **Database:** PostgreSQL (Neon Cloud)
- **ORM:** Prisma 6 (`prisma` + `@prisma/client` `6.19.3`)
- **Validation:** Zod 4
- **Package Manager:** npm
- **Linting:** ESLint 9 with `eslint-config-next`

## Prerequisites

- Node.js `20+` (verified locally on `v24.1.0`)
- npm `10+` (verified locally on `11.4.1`)
- A **Neon Cloud PostgreSQL** project with both pooled and direct connection strings

## Installation

```bash
npm install
```

## Environment Variable Setup

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the following variables in `.env` (never commit `.env` or share credentials):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon **pooled** PostgreSQL connection string used by the application runtime (typically includes `-pooler` host, `sslmode=require`, and `pgbouncer=true`). |
| `DIRECT_URL` | Neon **direct / unpooled** PostgreSQL connection string used by Prisma CLI for migrations and seeding (includes `sslmode=require`). |
| `NODE_ENV` | Runtime mode: `development`, `test`, or `production`. |

Environment variables are validated on the server by `src/lib/env.ts` using Zod and `server-only`, ensuring credentials are never bundled into client components or printed in logs/error messages.

## Neon PostgreSQL Setup

1. Create or open a project in the Neon console.
2. Copy the **Pooled** connection string into `DATABASE_URL` (append `&pgbouncer=true` if not present).
3. Copy the **Direct** (unpooled) connection string into `DIRECT_URL`.
4. Ensure both strings include `sslmode=require`.

No Docker container is required.

## Prisma Commands

```bash
# Validate schema syntax and relations
npm run db:validate

# Generate Prisma Client
npm run db:generate

# Create and apply migrations (development)
npm run db:migrate

# Apply existing migrations (production / CI)
npm run db:migrate:deploy

# Check migration status
npm run db:migrate:status

# Run the idempotent seed script
npm run db:seed

# Open Prisma Studio to inspect records
npm run db:studio
```

## Development Server & Checks

```bash
# Start Next.js development server
npm run dev

# Run ESLint
npm run lint

# Run TypeScript type checking
npm run typecheck

# Build for production
npm run build
```

## Initial Database Architecture

All tables use PostgreSQL-compatible types, explicit `@@map` snake_case table/column names, indexes on frequently queried fields, and safe deletion rules (`onDelete: Restrict` for business history; `onDelete: SetNull` on `AllocationState.lastAssignedProviderId`).

### Entities & Constraints

| Model | Table | Key Constraints & Purpose |
| --- | --- | --- |
| `Service` | `services` | Unique `slug`. Catalog of offered services (`Service 1`, `Service 2`, `Service 3`). |
| `Provider` | `providers` | Unique `email`. Service providers (`Provider 1`–`Provider 8`), default `monthlyLeadQuota = 10`. |
| `ProviderService` | `provider_services` | Many-to-many join between `Provider` and `Service` with `@@unique([providerId, serviceId])`. |
| `Lead` | `leads` | Customer enquiries with `LeadStatus` enum (`PENDING_ALLOCATION`, `ALLOCATED`, `ALLOCATION_FAILED`) and `@@unique([mobileNumber, serviceId])` to block duplicate enquiries per mobile number and service while allowing different services. |
| `LeadAssignment` | `lead_assignments` | Tracks which provider received each lead with `LeadAssignmentStatus` enum (`ASSIGNED`, `ACCEPTED`, `REJECTED`, `EXPIRED`) and `@@unique([leadId, providerId])`. |
| `AllocationState` | `allocation_states` | Unique `serviceId` guaranteeing one persistent round-robin rotation pointer (`lastAssignedProviderId`, nullable) per service. |
| `MonthlyProviderUsage` | `monthly_provider_usages` | Tracks `allocatedLeadCount` per provider for a UTC calendar month (`periodStart` / `periodEnd` as `DATE`) with `@@unique([providerId, periodStart])`. |

### Model Relationships

- **Provider ↔ Service** (`ProviderService`): Many-to-many. Initial seed maps **Provider 1–4** to `Service 1` and `Service 3`, and **Provider 5–8** to `Service 2` and `Service 3` (16 relationships total).
- **Service → Lead**: One-to-many. Every lead references a single service; deleting a service with leads is restricted.
- **Lead ↔ Provider** (`LeadAssignment`): Many-to-many history of assignments; each `(leadId, providerId)` pair can only exist once. Deleting leads or providers with assignment history is restricted.
- **Service → AllocationState**: One-to-one. Each service has exactly one persistent rotation record referencing the nullable `lastAssignedProviderId`.
- **Provider → MonthlyProviderUsage**: One-to-many. Each provider has one usage record per monthly quota window (`periodStart` = first day of UTC month, `periodEnd` = last day of UTC month).

### Seed Data Guarantees

Running `npm run db:seed`:

1. Upserts 3 services (`service-1`, `service-2`, `service-3`).
2. Upserts 1 `AllocationState` record per service without overwriting an existing `lastAssignedProviderId`.
3. Upserts 8 providers (`provider1@prowider.test` through `provider8@prowider.test`) with `monthlyLeadQuota = 10`.
4. Upserts all 16 `ProviderService` relationships.
5. Upserts the current UTC month's `MonthlyProviderUsage` record per provider without resetting `allocatedLeadCount`.

Re-running the seed script is safe and idempotent; it never deletes or resets existing data.

## Folder Structure

```text
prowider/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/              # Created when first migration runs against Neon
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   └── database-status-card.tsx
│   ├── lib/
│   │   ├── db-health.ts
│   │   ├── env.ts
│   │   └── prisma.ts
│   ├── services/                # Reserved for future business services
│   ├── types/
│   │   └── database.ts
│   └── validators/              # Reserved for future request/domain validators
├── .env.example
├── .gitignore
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── README.md
└── tsconfig.json
```

## Phase 1 Scope Restrictions

This phase intentionally does **not** include customer enquiry forms, submission APIs, automatic round-robin allocation, quota enforcement logic, provider dashboards, authentication, Socket.IO, subscriptions, payment webhooks, notifications, or admin testing panels.
