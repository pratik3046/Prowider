# Prowider

Prowider is a full-stack Lead Generation and Automatic Distribution System built with Next.js (App Router), TypeScript, Tailwind CSS, Prisma ORM, and Neon Cloud PostgreSQL.

## Roadmap & Progress

- **Phase 1 — Project Foundation & Database Architecture** (`Complete`)
  - Next.js App Router, TypeScript, Tailwind CSS, and ESLint configured under `src/`.
  - Server-only environment validation (`src/lib/env.ts`) and `.env.example`.
  - Normalized PostgreSQL schema (`prisma/schema.prisma`) with initial migration `20261222062332_init`.
  - Hot-reload-safe Prisma singleton (`src/lib/prisma.ts`) and safe server-side DB health check (`src/lib/db-health.ts`).
  - Idempotent seed script (`prisma/seed.ts`) initializing 3 services, 8 providers (quota `10` each), 16 provider-service mappings, 3 allocation state records, and current-month usage records.
  - Landing page (`/`) showing live server-side database status.
- **Phase 2 — Customer Enquiry System** (`Complete`)
  - Public, unauthenticated customer enquiry page at `/request-service` populated dynamically from PostgreSQL.
  - `GET /api/services` returning active services with public fields only.
  - `POST /api/enquiries` with strict Zod validation, canonical Indian mobile normalization (`+91XXXXXXXXXX`), bounded JSON parsing, dual-layer duplicate prevention, and rate limiting.
  - Security headers configured in `next.config.ts`.
- **Phase 3 — Automatic Lead Distribution Engine** (`Complete`)
  - Migration `20261222065154_add_lead_allocation_failure_fields` adding `AllocationFailureReason`, `Lead.allocationFailureReason`, `Lead.allocationAttemptedAt`, and index `(status, allocation_failure_reason)`.
  - Service-specific allocation rules (`src/services/distribution-rules.ts`) enforcing mandatory providers, deterministic optional pools, UTC calendar-month windows, and persistent round-robin selection.
  - Transactional allocator (`src/services/distribution.service.ts`) using strict acyclic `SELECT ... FOR UPDATE` lock ordering, atomic conditional quota updates, bounded retries with jitter, and persistent failure reasons.
  - Integrated into `src/services/enquiry.service.ts` so every created lead automatically triggers distribution without ever losing the enquiry if allocation remains pending.

## Technology Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript 5
- **Styling:** Tailwind CSS 4
- **Database:** PostgreSQL (Neon Cloud)
- **ORM:** Prisma 6 (`prisma` + `@prisma/client` `6.19.3`)
- **Validation:** Zod 4
- **Package Manager:** npm
- **Linting:** ESLint 9 (`eslint-config-next`)

## Prerequisites

- Node.js `20+`
- npm `10+`
- A Neon Cloud PostgreSQL project with both pooled and direct connection strings

## Installation & Setup

```bash
npm install
```

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the environment variables in `.env` (do not commit `.env` or credentials):

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon pooled connection string used at runtime (includes `-pooler`, `sslmode=require`, and `pgbouncer=true`). |
| `DIRECT_URL` | Yes | Neon direct (unpooled) connection string used for Prisma migrations and seeding (`sslmode=require`). |
| `NODE_ENV` | No | `development`, `test`, or `production` (defaults to `development`). |
| `UPSTASH_REDIS_REST_URL` | Optional | Shared Upstash Redis REST URL for multi-instance rate limiting on `POST /api/enquiries`. |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Bearer token paired with `UPSTASH_REDIS_REST_URL`. |

## Database Commands

```bash
npm run db:validate        # Validate Prisma schema
npm run db:generate        # Generate Prisma Client
npm run db:migrate         # Create and apply migrations (development)
npm run db:migrate:deploy  # Apply existing migrations (CI / production)
npm run db:migrate:status  # Check migration status
npm run db:seed            # Run idempotent seed script
npm run db:studio          # Open Prisma Studio
```

## Development & Verification Commands

```bash
npm run dev        # Start development server
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript checks
npm run build      # Build production bundle
```

## Automatic Lead Distribution Architecture

Every submitted enquiry is persisted first with status `PENDING_ALLOCATION`, after which `allocateLead(leadId)` (`src/services/distribution.service.ts`) attempts atomic distribution inside a Prisma interactive transaction. No public allocation endpoint is exposed.

### Service-Specific Allocation Rules

Defined deterministically in `src/services/distribution-rules.ts` using stable service slugs and provider emails. Every allocated lead receives **exactly 3 distinct eligible providers**.

| Service | Mandatory Providers | Optional Pool (Ordered) | Optional Picked | Total |
| --- | --- | --- | --- | --- |
| `Service 1` (`service-1`) | Provider 1 | Provider 2, Provider 3, Provider 4 | 2 | 3 |
| `Service 2` (`service-2`) | Provider 5 | Provider 6, Provider 7, Provider 8 | 2 | 3 |
| `Service 3` (`service-3`) | Provider 1, Provider 4 | Provider 2, Provider 3, Provider 5, Provider 6, Provider 7, Provider 8 | 1 | 3 |

A provider is eligible only when active (`isActive = true`), mapped to the requested service (`ProviderService`), not already assigned to the lead, and below its monthly lead quota (`allocatedLeadCount < monthlyLeadQuota`, default `10`). Mandatory providers must satisfy the exact same eligibility rules.

### Fair Persistent Round-Robin Rotation

- Rotation state is persisted per service in `allocation_states.last_assigned_provider_id`.
- Searching starts immediately after `last_assigned_provider_id` in the service's deterministic optional pool and wraps around once (index `0` when cursor is `null`).
- Inactive, unmapped, already-assigned, and quota-exhausted providers are skipped.
- **Cursor rule:** on successful commit, `last_assigned_provider_id` is updated to the **last selected optional provider** in selection order.
  - Example for `Service 1` (`[P2, P3, P4]`, pick 2): Lead 1 picks `[P2, P3]` (cursor `P3`) → Lead 2 picks `[P4, P2]` (cursor `P2`) → Lead 3 picks `[P3, P4]` (cursor `P4`) → repeats evenly.
  - Example for `Service 3` (`[P2, P3, P5, P6, P7, P8]`, pick 1): cycles `P2 → P3 → P5 → P6 → P7 → P8 → P2`.
- Failed or pending allocations **never** advance the rotation cursor.

### Monthly Quota Management

- Quota periods are UTC calendar months (`periodStart` = 1st of month `DATE`, `periodEnd` = last day of month `DATE`), formatted as `YYYY-MM-DD::date` in parameterized SQL to avoid session timezone drift.
- Missing usage rows are inserted safely inside the transaction in a single batched `UNNEST` statement (`INSERT ... ON CONFLICT (provider_id, period_start) DO NOTHING`).
- Each allocated lead consumes exactly `1` quota unit per assigned provider via a single batched conditional `UNNEST` update returning the updated provider IDs:
  ```sql
  UPDATE monthly_provider_usages AS u
  SET allocated_lead_count = u.allocated_lead_count + 1, updated_at = NOW()
  FROM UNNEST($1::text[], $2::int[]) AS v(provider_id, quota)
  WHERE u.provider_id = v.provider_id
    AND u.period_start = $3::date
    AND u.allocated_lead_count < v.quota
  RETURNING u.provider_id
  ```
- If the number of updated rows is not exactly `3`, the entire transaction rolls back — no partial assignments or partial quota consumption can commit.

### Transaction, Locking & Concurrency Strategy

Every allocation runs inside `prisma.$transaction` using PostgreSQL row-level locks (`SELECT ... FOR UPDATE`) acquired in a **strict global acyclic hierarchy** across all services:

1. `allocation_states` (for `service_id`) — serializes rotation per service.
2. `leads` (for `lead_id`) — prevents double allocation of the same lead.
3. `monthly_provider_usages` (all candidate providers sorted ascending by `provider_id`) — prevents lost quota updates and eliminates cross-service deadlock cycles (e.g., Service 1 and Service 3 sharing Providers 1–4).

Transient serialization (`40001`), deadlock (`40P01`), Prisma write conflict (`P2034`), and conditional quota conflicts are retried up to 4 times with exponential backoff and jitter. Permanent business-rule failures are never retried.

### Pending Allocation & Failure Reasons

If allocation cannot complete, the lead remains `PENDING_ALLOCATION` with no partial assignments, no quota consumption, and no cursor advancement. One of the following `AllocationFailureReason` values is persisted alongside `allocation_attempted_at`:

| Reason | Cause |
| --- | --- |
| `MANDATORY_PROVIDER_INACTIVE` | A required mandatory provider has `isActive = false`. |
| `MANDATORY_PROVIDER_QUOTA_EXHAUSTED` | A required mandatory provider has reached its monthly quota. |
| `INSUFFICIENT_OPTIONAL_PROVIDERS` | Fewer eligible optional providers remain than required by the service rule. |
| `PROVIDER_SERVICE_MISMATCH` | A configured rule or mandatory provider mapping does not match the service. |
| `ALLOCATION_CONCURRENCY_FAILURE` | Allocation exhausted retry attempts due to contention. |
| `UNKNOWN_ALLOCATION_ERROR` | Unexpected failure during allocation (internal details are never exposed to customers). |

Enquiry submissions remain `201 Created` when allocation leaves a lead `PENDING_ALLOCATION`, returning a safe customer-facing message so enquiries are never lost and internal reasons are not leaked.

## API Reference

### `GET /api/services`

Returns active services with public fields only (`id`, `name`, `slug`, `description`).

### `POST /api/enquiries`

Validates and persists the enquiry, then triggers automatic distribution.

**Request Body**

```json
{
  "customerName": "Aarav Sharma",
  "mobileNumber": "+91 98765 43210",
  "city": "Pune",
  "serviceId": "service-cuid",
  "description": "Need assistance with an upcoming Service 1 requirement."
}
```

**Success Response — Allocated (`201 Created`)**

```json
{
  "success": true,
  "message": "Your enquiry has been submitted and assigned to eligible service providers.",
  "data": {
    "id": "lead-cuid",
    "status": "ALLOCATED"
  }
}
```

**Success Response — Pending Allocation (`201 Created`)**

```json
{
  "success": true,
  "message": "Your enquiry has been submitted and is pending provider allocation.",
  "data": {
    "id": "lead-cuid",
    "status": "PENDING_ALLOCATION"
  }
}
```

**Status Codes**

| Status | Meaning |
| --- | --- |
| `200` | Active services retrieved |
| `201` | Enquiry created (`ALLOCATED` or `PENDING_ALLOCATION`) |
| `400` | Malformed JSON, non-object JSON, unexpected fields, or validation failure |
| `404` | Selected service does not exist or is inactive |
| `409` | Duplicate enquiry for the same normalized mobile number and service |
| `413` | Request body exceeds 16 KB |
| `415` | Request `Content-Type` is not `application/json` |
| `429` | Rate limit exceeded (`Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`) |
| `500` | Unexpected server error |

## Validation & Duplicate Prevention

Defined in `src/validators/enquiry.schema.ts` with `.strict()` (rejects unexpected fields):

- **Customer Name:** required, trimmed, 2–100 chars, no control characters.
- **Mobile Number:** required, valid Indian format (`[6-9]` + 9 digits; optional `+91`/`91`/`0`), normalized to `+91XXXXXXXXXX`.
- **City:** required, trimmed, 2–80 chars, no control characters.
- **Service ID:** required, trimmed, 1–64 chars, verified active in PostgreSQL.
- **Description:** required, trimmed, 10–1000 chars, rejects disallowed control chars (`\n`, `\r`, `\t` allowed).

Duplicate prevention operates at both the application layer (pre-check) and the database layer (`@@unique([mobileNumber, serviceId])` mapping `P2002` → `409`).

## Rate Limiting & Security

- **Rate limiting (`src/lib/rate-limit.ts`):** `POST /api/enquiries` is limited to **10 requests per 60 seconds** per hashed client IP (`SHA-256`). Uses Upstash Redis REST when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set.
  - **Known limitation:** without Upstash configured, the limiter falls back to a bounded single-instance in-memory window (`10,000` bucket cap), which does not protect multi-instance deployments.
- **SQL & DB integrity:** all `SELECT ... FOR UPDATE`, `INSERT ... ON CONFLICT`, and conditional quota `UPDATE` statements use parameterized Prisma tagged templates (no string concatenation). Note that PostgreSQL's `@@unique([leadId, providerId])` prevents duplicate assignments, while the exact count of `3` assignments per allocated lead is enforced by the application transaction (not a database trigger).
- **Secrets & headers:** `server-only` guards protect server modules; security headers are configured in `next.config.ts`.

## Database Architecture

| Model | Table | Key Constraints & Purpose |
| --- | --- | --- |
| `Service` | `services` | Unique `slug`. Active service catalog (`Service 1`–`Service 3`). |
| `Provider` | `providers` | Unique `email`. Providers (`Provider 1`–`Provider 8`), default `monthlyLeadQuota = 10`. |
| `ProviderService` | `provider_services` | Many-to-many join with `@@unique([providerId, serviceId])`. |
| `Lead` | `leads` | Enquiries with `LeadStatus`, `AllocationFailureReason`, `allocationAttemptedAt`, and `@@unique([mobileNumber, serviceId])`. |
| `LeadAssignment` | `lead_assignments` | Lead-to-provider assignments with `LeadAssignmentStatus` and `@@unique([leadId, providerId])`. |
| `AllocationState` | `allocation_states` | Unique `serviceId` holding one persistent round-robin cursor per service. |
| `MonthlyProviderUsage` | `monthly_provider_usages` | UTC calendar-month consumption (`DATE` window) with `@@unique([providerId, periodStart])`. |

## Folder Structure

```text
prowider/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   │   ├── migration_lock.toml
│   │   ├── 20261222062332_init/
│   │   │   └── migration.sql
│   │   └── 20261222065154_add_lead_allocation_failure_fields/
│   │       └── migration.sql
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── enquiries/
│   │   │   │   └── route.ts
│   │   │   └── services/
│   │   │       └── route.ts
│   │   ├── request-service/
│   │   │   └── page.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── database-status-card.tsx
│   │   └── enquiry/
│   │       └── EnquiryForm.tsx
│   ├── lib/
│   │   ├── db-health.ts
│   │   ├── env.ts
│   │   ├── http.ts
│   │   ├── prisma.ts
│   │   └── rate-limit.ts
│   ├── services/
│   │   ├── distribution-rules.ts
│   │   ├── distribution.service.ts
│   │   └── enquiry.service.ts
│   ├── types/
│   │   ├── database.ts
│   │   └── enquiry.ts
│   └── validators/
│       └── enquiry.schema.ts
├── .env.example
├── .gitignore
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── README.md
└── tsconfig.json
```

## Verification Notes

Automated verification should be run against an isolated test database or using temporary test records cleaned up after completion:

1. **Rule verification:** confirm Service 1 (`P1` + 2 of `P2,P3,P4`), Service 2 (`P5` + 2 of `P6,P7,P8`), and Service 3 (`P1,P4` + 1 of `P2,P3,P5,P6,P7,P8`).
2. **Rotation & persistence:** submit multiple leads sequentially per service, confirm fair wrap-around order, and verify cursor persistence across fresh PrismaClient instances.
3. **Skip & failure handling:** deactivate an optional provider (skipped), deactivate a mandatory provider (`MANDATORY_PROVIDER_INACTIVE`), exhaust a mandatory provider's quota (`MANDATORY_PROVIDER_QUOTA_EXHAUSTED`), leave insufficient eligible optional providers (`INSUFFICIENT_OPTIONAL_PROVIDERS`), and confirm `PENDING_ALLOCATION` with zero partial assignments, zero quota consumption, and unchanged cursor.
4. **Quota & period rollover:** verify each provider caps at `10` per UTC month and allocates again when evaluated in the next UTC calendar month.
5. **Concurrency:** submit simultaneous leads across Services 1, 2, and 3 and assert every `ALLOCATED` lead has exactly `3` distinct assignments, no duplicate assignments exist, and no provider exceeds its monthly quota.
