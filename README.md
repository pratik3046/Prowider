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
  - Transactional allocator (`src/services/distribution.service.ts`) using strict acyclic `SELECT ... FOR UPDATE` lock ordering, batched `UNNEST` usage initialization and atomic conditional quota updates, bounded retries with jitter, and persistent failure reasons.
  - Integrated into `src/services/enquiry.service.ts` so every created lead automatically triggers distribution without ever losing the enquiry if allocation remains pending.
- **Phase 4 — Secure Provider & Lead Dashboard** (`Complete`)
  - Migration adding `UserRole`, `AdminUser`, `AdminSession`, and index `leads(created_at)`.
  - Environment-provisioned admin authentication (`scrypt` password hashing, opaque SHA-256-hashed PostgreSQL sessions, `HttpOnly` / `SameSite=Lax` / production `Secure` cookies, 8-hour expiration, logout revocation, and login brute-force rate limiting).
  - Server-side authorization protecting all `/admin/*` pages (`redirect` / `403`) and `/api/admin/*` routes (`401` / `403`).
  - Responsive dashboard with sidebar navigation covering Overview (`/admin`), Providers & Monthly Quotas (`/admin/providers`), Leads search/filter/pagination (`/admin/leads`), and Lead Detail (`/admin/leads/[id]`).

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
| `UPSTASH_REDIS_REST_URL` | Optional | Shared Upstash Redis REST URL for multi-instance rate limiting. |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Bearer token paired with `UPSTASH_REDIS_REST_URL`. |
| `ADMIN_EMAIL` | Optional | Admin email provisioned by `npm run db:seed` (no public signup exists). |
| `ADMIN_NAME` | Optional | Display name for the seeded admin account. |
| `ADMIN_PASSWORD` | Optional | Admin password (`>= 12` characters) hashed with `scrypt` during `npm run db:seed`. |

## Provisioning an Admin Account

There is no public registration endpoint and no hardcoded default password. To create or rotate an administrator account:

```bash
# Set ADMIN_EMAIL, ADMIN_NAME (optional), and ADMIN_PASSWORD (12+ chars) in .env
npm run db:seed
```

The seed script hashes `ADMIN_PASSWORD` using Node's `crypto.scrypt` with a 16-byte random salt and stores only the derived hash in `admin_users.password_hash`.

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

## Authentication & Authorization

- **Password hashing (`src/lib/password.ts`):** `crypto.scrypt` with a random 16-byte salt and 64-byte key, compared with `crypto.timingSafeEqual`. Unknown-email logins execute a dummy hash check to reduce timing leaks and always return `"Invalid email or password."`.
- **Sessions (`src/lib/auth.ts`):** opaque 32-byte random tokens stored in cookie `prowider_admin_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production, 8-hour TTL). PostgreSQL `admin_sessions` stores only the `SHA-256` hash of the token.
- **Revocation & expiry:** `POST /api/auth/logout` deletes the session row and clears the cookie; expired sessions are rejected and pruned.
- **Server-side enforcement:**
  - Every route under `src/app/admin/(protected)/` validates the session inside its Server Component layout (unauthenticated → redirect `/admin/login`; non-admin → `403` screen).
  - Every `/api/admin/*` route calls `requireAdminApi(request)` (`401` when unauthenticated, `403` when `role !== ADMIN`).
  - `Cache-Control: no-store` is set on all auth and admin API responses.
- **Brute-force protection:** `POST /api/auth/login` enforces `5` attempts per `15` minutes per hashed IP and per hashed email+IP via `checkAuthRateLimit` (`src/lib/rate-limit.ts`).

## Admin Dashboard & API Reference

### Pages

- `/admin/login` — Administrator sign-in form.
- `/admin` — Live PostgreSQL summary metrics (providers, services, leads, allocated, pending, assignments, current UTC month quota utilization).
- `/admin/providers` — All providers with active status, supported services, `MonthlyProviderUsage` count, quota, remaining slots, utilization bar, and allocation eligibility.
- `/admin/leads` — Searchable, filterable, sortable, server-paginated lead table (search by name/mobile, filter by service, status, provider, UTC date range, configurable page size `10`/`20`/`50`).
- `/admin/leads/[id]` — Full lead details, persisted failure reason (if pending), and assigned provider history.

### Auth Endpoints

- `POST /api/auth/login` — authenticates admin credentials and sets session cookie (`200`, `400`, `401`, `429`, `500`).
- `POST /api/auth/logout` — revokes DB session and clears cookie (`200`).
- `GET /api/auth/me` — returns `{ success: true, data: { user } }` without sensitive fields (`200`, `401`).

### Protected Admin Endpoints

All endpoints require an active `ADMIN` session (`401` unauthenticated, `403` non-admin).

- `GET /api/admin/dashboard` — returns summary metrics and current UTC month quota utilization read from `MonthlyProviderUsage`.
- `GET /api/admin/providers` — returns all providers, mapped services, current UTC month usage, remaining quota, utilization %, and allocation eligibility.
- `GET /api/admin/leads` — supports `search`, `serviceId`, `status`, `providerId`, `dateFrom`, `dateTo`, `sort` (`newest`|`oldest`), `page` (`>= 1`), and `pageSize` (`1`–`50`). Returns:
  ```json
  {
    "success": true,
    "data": [],
    "currentPage": 1,
    "pageSize": 10,
    "totalRecords": 0,
    "totalPages": 0
  }
  ```
- `GET /api/admin/leads/[id]` — returns complete lead record with persisted assignments or `404` when not found.

## Automatic Lead Distribution Architecture

Every submitted enquiry is persisted first with status `PENDING_ALLOCATION`, after which `allocateLead(leadId)` (`src/services/distribution.service.ts`) attempts atomic distribution inside a Prisma interactive transaction. No public allocation endpoint is exposed.

| Service | Mandatory Providers | Optional Pool (Ordered) | Optional Picked | Total |
| --- | --- | --- | --- | --- |
| `Service 1` (`service-1`) | Provider 1 | Provider 2, Provider 3, Provider 4 | 2 | 3 |
| `Service 2` (`service-2`) | Provider 5 | Provider 6, Provider 7, Provider 8 | 2 | 3 |
| `Service 3` (`service-3`) | Provider 1, Provider 4 | Provider 2, Provider 3, Provider 5, Provider 6, Provider 7, Provider 8 | 1 | 3 |

- **Round-robin cursor:** persisted per service in `allocation_states.last_assigned_provider_id`, updated to the last selected optional provider only on commit.
- **Monthly quota:** UTC calendar-month windows (`DATE`, cast as `YYYY-MM-DD::date`), initialized in a single batched `UNNEST` `INSERT ... ON CONFLICT DO NOTHING` and reserved via a single batched conditional `UPDATE ... FROM UNNEST(...) WHERE u.allocated_lead_count < v.quota RETURNING u.provider_id`.
- **Lock hierarchy:** `allocation_states` (`service_id`) → `leads` (`lead_id`) → `monthly_provider_usages` (sorted ascending by `provider_id`), with up to `4` jittered retries on transient contention (`P2034`, `P2028`, `40001`, `40P01`).
- **Pending reasons:** `MANDATORY_PROVIDER_INACTIVE`, `MANDATORY_PROVIDER_QUOTA_EXHAUSTED`, `INSUFFICIENT_OPTIONAL_PROVIDERS`, `PROVIDER_SERVICE_MISMATCH`, `ALLOCATION_CONCURRENCY_FAILURE`, `UNKNOWN_ALLOCATION_ERROR`.

## Public Customer API

- `GET /api/services` — returns active services (`id`, `name`, `slug`, `description`).
- `POST /api/enquiries` — strict Zod validation (`.strict()`), Indian mobile normalization to `+91XXXXXXXXXX`, 16 KB body limit, dual-layer duplicate prevention (`@@unique([mobileNumber, serviceId])` → `409`), rate limit `10` req / `60s` per hashed IP, returns `201` (`ALLOCATED` or `PENDING_ALLOCATION`).

## Rate Limiting & Security Notes

- **Shared rate limiting limitation:** when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are not set, both `checkEnquiryRateLimit` and `checkAuthRateLimit` fall back to a bounded single-instance in-memory window (`10,000` bucket cap). Configure Upstash Redis (or an edge/WAF limiter) before multi-instance production deployment.
- **SQL & data hygiene:** all queries use Prisma parameterized APIs or tagged SQL templates; no raw string concatenation. `server-only` guards prevent importing DB/auth modules into client bundles.
- **Security headers (`next.config.ts`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `poweredByHeader: false`.
- **Cookie `Secure` flag:** enabled when `NODE_ENV === "production"`; local `next start` tests over plain HTTP require HTTPS in real production deployments so browsers transmit `Secure` cookies.

## Database Architecture

| Model | Table | Key Constraints & Purpose |
| --- | --- | --- |
| `Service` | `services` | Unique `slug`. Active service catalog (`Service 1`–`Service 3`). |
| `Provider` | `providers` | Unique `email`. Providers (`Provider 1`–`Provider 8`), default `monthlyLeadQuota = 10`. |
| `ProviderService` | `provider_services` | Many-to-many join with `@@unique([providerId, serviceId])`. |
| `Lead` | `leads` | Enquiries with `LeadStatus`, `AllocationFailureReason`, `allocationAttemptedAt`, `@@unique([mobileNumber, serviceId])`, and `created_at` index. |
| `LeadAssignment` | `lead_assignments` | Lead-to-provider assignments with `LeadAssignmentStatus` and `@@unique([leadId, providerId])`. |
| `AllocationState` | `allocation_states` | Unique `serviceId` holding one persistent round-robin cursor per service. |
| `MonthlyProviderUsage` | `monthly_provider_usages` | UTC calendar-month consumption (`DATE` window) with `@@unique([providerId, periodStart])`. |
| `AdminUser` | `admin_users` | Unique `email`, `scrypt` `passwordHash`, `UserRole` (`ADMIN`/`USER`), `isActive`. |
| `AdminSession` | `admin_sessions` | Unique `SHA-256` `tokenHash`, `userId` (`onDelete: Cascade`), `expiresAt`. |

## Folder Structure

```text
prowider/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── admin/
│   │   │   ├── login/page.tsx
│   │   │   └── (protected)/
│   │   │       ├── layout.tsx
│   │   │       ├── loading.tsx
│   │   │       ├── error.tsx
│   │   │       ├── page.tsx
│   │   │       ├── providers/page.tsx
│   │   │       └── leads/
│   │   │           ├── page.tsx
│   │   │           └── [id]/page.tsx
│   │   ├── api/
│   │   │   ├── admin/
│   │   │   │   ├── dashboard/route.ts
│   │   │   │   ├── providers/route.ts
│   │   │   │   └── leads/
│   │   │   │       ├── route.ts
│   │   │   │       └── [id]/route.ts
│   │   │   ├── auth/
│   │   │   │   ├── login/route.ts
│   │   │   │   ├── logout/route.ts
│   │   │   │   └── me/route.ts
│   │   │   ├── enquiries/route.ts
│   │   │   └── services/route.ts
│   │   ├── request-service/page.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── admin/
│   │   │   ├── AdminLoginForm.tsx
│   │   │   ├── AdminShell.tsx
│   │   │   ├── LeadsTableClient.tsx
│   │   │   └── StatusBadge.tsx
│   │   ├── database-status-card.tsx
│   │   └── enquiry/EnquiryForm.tsx
│   ├── lib/
│   │   ├── auth.ts
│   │   ├── db-health.ts
│   │   ├── env.ts
│   │   ├── http.ts
│   │   ├── labels.ts
│   │   ├── password.ts
│   │   ├── prisma.ts
│   │   └── rate-limit.ts
│   ├── services/
│   │   ├── admin.service.ts
│   │   ├── distribution-rules.ts
│   │   ├── distribution.service.ts
│   │   └── enquiry.service.ts
│   ├── types/
│   │   ├── admin.ts
│   │   ├── database.ts
│   │   └── enquiry.ts
│   └── validators/
│       ├── admin.schema.ts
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
