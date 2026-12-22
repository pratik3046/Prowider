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
- **Phase 4 — Secure Provider & Lead Dashboard** (`Code Complete — Pending Neon Migration & Live DB Verification`)
  - Schema updates for `UserRole`, `AdminUser`, `AdminSession`, and index `leads(created_at)` ready for migration once Neon is reachable.
  - Environment-provisioned admin authentication (`scrypt` password hashing, opaque SHA-256-hashed PostgreSQL sessions, `HttpOnly` / `SameSite=Lax` / production `Secure` cookies, 8-hour expiration, logout revocation, and login brute-force rate limiting).
  - Server-side authorization protecting all `/admin/*` pages (`redirect` / `403`) and `/api/admin/*` routes (`401` / `403`).
  - Responsive dashboard with sidebar navigation covering Overview (`/admin`), Providers & Monthly Quotas (`/admin/providers`), Leads search/filter/pagination (`/admin/leads`), and Lead Detail (`/admin/leads/[id]`).
- **Phase 5 — Real-Time Dashboard Updates (Socket.IO)** (`Complete — Live Socket Suite Verified`)
  - Dedicated standalone Socket.IO server (`realtime/server.ts`, `realtime/create-server.ts`) decoupled from Next.js API routes for reliable persistent WebSocket hosting.
  - Server-side session authentication, explicit `ALLOWED_ORIGINS` CORS enforcement, per-IP connection limits, handshake rate limits, server-only room assignment (`admin:dashboard`), and automatic disconnect on session expiry/revocation.
  - Minimal Zod `.strict()` event contract (`src/lib/realtime-events.ts`) and non-blocking post-commit emitter (`src/services/realtime-emitter.ts`) wired strictly outside database transactions.
  - Frontend `RealtimeProvider` with single-socket lifecycle, connection status badge, debounced refresh synchronization on Overview/Providers/Leads/Detail, reconnect resync, and clean logout disconnect.
- **Phase 6 — Subscription Management & Secure Payment Webhooks** (`Complete — Simulated Payment Flow`)
  - Migration `20261222091941_add_subscriptions_payments_and_webhook_events` adding `Subscription`, `Payment`, `WebhookEvent`, and supporting enums.
  - Centralized server-authoritative plan catalog (`src/lib/subscription-plans.ts`) storing amounts in minor units (`INR` paise).
  - Protected `POST /api/subscribe` creating `PENDING` subscriptions and `INITIATED` payments without trusting client pricing.
  - `POST /api/webhook/payment-success` verifying raw-body HMAC-SHA256 signatures in constant time with database-backed dual-layer idempotency (`webhook_events.event_id` unique claim + `SELECT ... FOR UPDATE` on `payments` and `subscriptions`).
  - Protected payment history APIs (`GET /api/admin/payments`, `GET /api/admin/payments/[id]`) and simulation UI at `/test-tools`.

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
| `NEXT_PUBLIC_SOCKET_URL` | Optional | Public URL of the standalone Socket.IO server used by the admin dashboard (e.g., `http://localhost:4000`). |
| `REALTIME_PORT` | Optional | Listening port for `realtime/server.ts` (defaults to `4000`). |
| `REALTIME_INTERNAL_URL` | Optional | Internal base URL used by Next.js server code to publish post-commit events (e.g., `http://127.0.0.1:4000`). |
| `REALTIME_INTERNAL_SECRET` | Optional | Shared secret (`>= 24` random chars) authenticating `POST /internal/events`. |
| `ALLOWED_ORIGINS` | Optional | Comma-separated origin allowlist for Socket.IO CORS and handshake validation (e.g., `https://app.example.com`). |
| `PAYMENT_WEBHOOK_SECRET` | Yes (for webhooks) | Separate HMAC-SHA256 secret (`>= 24` chars) used to sign and verify `POST /api/webhook/payment-success`. |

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
npm run dev        # Start Next.js development server
npm run realtime   # Start standalone Socket.IO server (port 4000)
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript checks
npm run build      # Build production bundle
```

## Real-Time Dashboard Architecture (Socket.IO)

Standard Next.js App Router API routes and serverless platforms do not support persistent stateful WebSocket servers. To avoid brittle workarounds, real-time notifications run in a dedicated lightweight Node.js process (`realtime/server.ts`) alongside the Next.js application.

### Principles & Deployment

- **PostgreSQL is the source of truth:** Socket.IO acts solely as a notification/invalidation channel. Dashboard pages always fetch fresh records through authenticated RSC/APIs.
- **Standalone WebSocket deployment:** deploy `realtime/server.ts` on a host supporting persistent WebSockets (e.g., Railway, Render, Fly.io, or a container/VPS) and expose `NEXT_PUBLIC_SOCKET_URL` to the Next.js build. Keep `REALTIME_INTERNAL_URL` and `REALTIME_INTERNAL_SECRET` server-only (private network when available).
- **CORS & origin restrictions:** `ALLOWED_ORIGINS` is enforced in both Socket.IO CORS configuration and `allowRequest` handshake validation. Wildcard origins (`*`) are never used.
- **Health check:** `GET /health` returns `{ status: "ok", uptimeSeconds, connectedAdmins }` with no sensitive data.
- **Reconnection:** `RealtimeProvider` uses exponential backoff (`1s` → `10s`) and automatically triggers a full authenticated refresh upon reconnecting after a disconnect so missed events do not leave stale UI.

### Socket Authentication & Authorization

- Handshake middleware verifies the `prowider_admin_session` `HttpOnly` cookie directly against PostgreSQL `admin_sessions` (SHA-256 `tokenHash`), checking `expiresAt > now`, `isActive === true`, and `role === "ADMIN"`. Client-supplied user IDs or roles are never trusted.
- Verified administrators are joined exclusively to the server-controlled `admin:dashboard` room; client `join`/`subscribe` attempts are rejected.
- Per-IP active connection caps (`10`), handshake rate limits (`30` / `60s`), expiry timers, and periodic session revalidation (`60s`) disconnect expired or revoked sessions automatically with `session:expired`.

### Event Contract (`src/lib/realtime-events.ts`)

Every event is validated with Zod `.strict()` schemas on both emitter and receiver ingress, structurally preventing customer mobile numbers, descriptions, emails, password hashes, or session tokens from being broadcast:

| Event | Trigger (Post-Commit Only) | Payload |
| --- | --- | --- |
| `lead:created` | After `prisma.lead.create` commits | `{ type, leadId, serviceId, timestamp }` |
| `lead:allocated` | After allocation transaction commits (`!alreadyAllocated`) | `{ type, leadId, serviceId, providerIds, timestamp }` |
| `lead:pending` | After pending status & reason persist | `{ type, leadId, serviceId, reason, timestamp }` |
| `provider:quota_updated` | After allocation transaction commits | `{ type, providerIds, periodStart, timestamp }` |
| `dashboard:refresh` | After allocation or pending commit | `{ type, scope, timestamp }` |

### Transaction Timing & Known Limitation

- Events are scheduled via `publishRealtimeEventsAsync()` strictly **outside** Prisma transactions and only after commit completes. Rolled-back transactions never emit `lead:allocated` or `provider:quota_updated`.
- A Socket.IO outage or timeout (`1500ms`) never blocks customer enquiry responses or rolls back persisted leads.
- **Trade-off (no outbox yet):** direct post-commit emission is at-most-once — if the realtime server is briefly unreachable or the Next.js process crashes between DB commit and HTTP publish, that notification is missed (though reloading or reconnecting always restores exact state from PostgreSQL). A transactional outbox table can be added if guaranteed at-least-once delivery becomes required.
- **Cross-origin cookie note:** when Next.js and the Socket.IO server are deployed on separate domains (rather than same-site subdomains), `SameSite=Lax` cookies will not be attached to cross-origin WebSocket handshakes; deploy them under the same parent site (e.g., `app.example.com` and `ws.example.com`) or proxy `/socket.io/` behind the same origin.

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

## Subscription Management & Simulated Payment Webhooks

Phase 6 implements a **payment simulation only** — no real payment gateway, cards, or bank credentials are processed or stored.

### Plans (`src/lib/subscription-plans.ts`)

Pricing is defined centrally on the server in minor units (`INR` paise):

| Plan Code | Name | Amount | Interval | Duration |
| --- | --- | --- | --- | --- |
| `starter_monthly` | Starter Monthly | `99900` (₹999.00) | `MONTHLY` | 30 days |
| `growth_monthly` | Growth Monthly | `249900` (₹2,499.00) | `MONTHLY` | 30 days |
| `pro_yearly` | Pro Yearly | `2499900` (₹24,999.00) | `YEARLY` | 365 days |

### State Transitions

| Current Payment | Incoming Event | Result | Subscription Effect |
| --- | --- | --- | --- |
| `INITIATED` | `SUCCESS` | `200 ACTIVATED` | `PENDING → ACTIVE`, sets `startDate` & `expiryDate` |
| `INITIATED` | `FAILED` | `200 MARKED_FAILED` | `PENDING → FAILED`, keeps dates `null` |
| `SUCCESS` | `SUCCESS` (new event ID) | `200 ALREADY_SUCCEEDED` | No change (never extends `expiryDate`) |
| `SUCCESS` | `FAILED` | `200 ALREADY_SUCCEEDED` | Ignored (never downgrades verified success) |
| `FAILED` | `FAILED` (new event ID) | `200 ALREADY_FAILED` | No change |
| `FAILED` | `SUCCESS` | `409 INVALID_TRANSITION` | Rejected (preserves failed history) |
| Any | Duplicate `eventId` | `200 DUPLICATE_EVENT` | No change |

### Webhook Verification & Idempotency

- `POST /api/webhook/payment-success` reads the raw body text **before** parsing JSON and verifies header `x-prowider-signature: sha256=<hmac>` using `crypto.createHmac("sha256", PAYMENT_WEBHOOK_SECRET)` and `crypto.timingSafeEqual`.
- Missing, malformed, or invalid signatures return `401`. Amount or currency mismatches against the stored `Payment` record return `400`. Unknown references return `404`.
- Database-backed idempotency uses two layers inside a single PostgreSQL transaction:
  1. Unique event claim on `webhook_events.event_id` (`INSERT ... ON CONFLICT DO NOTHING RETURNING id`).
  2. Row-level locking on `payments` and `subscriptions` (`SELECT ... FOR UPDATE`) to block different event IDs racing on the same payment.

### Endpoints & Test Tools

- `POST /api/subscribe` (admin auth required) — validates `{ providerId, planCode }` (`.strict()`, rejects client amounts), creates `PENDING` subscription and `INITIATED` payment with `pay_sim_<32 hex>` internal reference (`201`).
- `POST /api/webhook/payment-success` (HMAC signature required) — processes simulated payment outcomes atomically.
- `GET /api/admin/payments` (admin auth required) — supports `search`, `providerId`, `status`, `dateFrom`, `dateTo`, `page`, and `pageSize` (max `50`).
- `GET /api/admin/payments/[id]` (admin auth required) — returns safe payment, subscription, provider, and webhook audit events (`404` if missing).
- `POST /api/test-tools/simulate-webhook` & `/test-tools` (admin auth required) — dispatches signed (or intentionally invalid) webhooks through the real `POST /api/webhook/payment-success` endpoint without exposing `PAYMENT_WEBHOOK_SECRET` or bypassing verification.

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
├── realtime/
│   ├── create-server.ts
│   └── server.ts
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
│   │   │   ├── DashboardRealtimeSync.tsx
│   │   │   ├── LeadsTableClient.tsx
│   │   │   ├── RealtimeProvider.tsx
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
│   │   ├── rate-limit.ts
│   │   └── realtime-events.ts
│   ├── services/
│   │   ├── admin.service.ts
│   │   ├── distribution-rules.ts
│   │   ├── distribution.service.ts
│   │   ├── enquiry.service.ts
│   │   └── realtime-emitter.ts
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
