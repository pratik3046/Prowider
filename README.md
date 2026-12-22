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
  - Dedicated service layer (`src/services/enquiry.service.ts`) keeping database logic isolated from route handlers with a clean extension point for Phase 3 allocation.
  - Security headers configured in `next.config.ts`.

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

Configure the required variables in `.env` (do not commit `.env` or credentials):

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

## Customer Enquiry System

Customers can submit service enquiries at `/request-service` without creating an account.

- Active services are loaded dynamically from PostgreSQL on the server (no hardcoded service list in the client).
- Client-side validation mirrors server-side Zod rules for fast feedback; backend validation is authoritative.
- Rapid double submissions are blocked via both a synchronous ref guard and disabled button state.
- On success (`201`), the form resets and displays the returned lead reference ID.
- On failure (`400`, `404`, `409`, `429`, `500`, or network error), entered form values are preserved and errors are displayed clearly.
- New leads are stored with status `PENDING_ALLOCATION`. Provider selection, quotas, and allocation state are not modified in this phase.

## API Reference

### `GET /api/services`

Returns active services with only the public fields required by the customer form.

**Response (`200 OK`)**

```json
{
  "success": true,
  "data": [
    {
      "id": "service-cuid",
      "name": "Service 1",
      "slug": "service-1",
      "description": "Initial catalog entry for Service 1 enquiries."
    }
  ]
}
```

### `POST /api/enquiries`

Validates and stores a new customer enquiry in PostgreSQL.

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

**Success Response (`201 Created`)**

```json
{
  "success": true,
  "message": "Your enquiry has been submitted successfully.",
  "data": {
    "id": "lead-cuid",
    "status": "PENDING_ALLOCATION"
  }
}
```

**Validation Error (`400 Bad Request`)**

```json
{
  "success": false,
  "message": "Please provide valid enquiry information.",
  "errors": [
    {
      "field": "mobileNumber",
      "message": "Enter a valid 10-digit Indian mobile number (optionally prefixed with +91, 91, or 0)."
    }
  ]
}
```

**Duplicate Enquiry (`409 Conflict`)**

```json
{
  "success": false,
  "message": "You have already submitted an enquiry for this service."
}
```

**Status Codes**

| Status | Meaning |
| --- | --- |
| `200` | Active services retrieved |
| `201` | Enquiry created with status `PENDING_ALLOCATION` |
| `400` | Malformed JSON, non-object JSON, unexpected fields, or validation failure |
| `404` | Selected service does not exist or is inactive |
| `409` | Duplicate enquiry for the same mobile number and service |
| `413` | Request body exceeds 16 KB |
| `415` | Request `Content-Type` is not `application/json` |
| `429` | Rate limit exceeded (`Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`) |
| `500` | Unexpected server error (internal details are never returned) |

## Validation Rules

Defined in `src/validators/enquiry.schema.ts` using strict Zod parsing (`.strict()` rejects unexpected fields):

- **Customer Name:** required, trimmed, 2–100 characters, no control characters.
- **Mobile Number:** required, trimmed, valid Indian mobile number (`[6-9]` followed by 9 digits; optional `+91`, `91`, or `0` prefix; spaces, hyphens, and parentheses allowed). Normalized to canonical E.164 format `+91XXXXXXXXXX` before lookup and storage.
- **City:** required, trimmed, 2–80 characters, no control characters.
- **Service ID:** required, trimmed, 1–64 characters, verified against PostgreSQL for existence and `isActive = true`.
- **Description:** required, trimmed, 10–1000 characters, no disallowed control characters (`\n`, `\r`, `\t` permitted).

## Duplicate Prevention

Business rule: the same normalized mobile number cannot submit more than one enquiry for the same service, while enquiries from the same mobile number for different services are allowed.

Enforced at two layers:

1. **Application layer (`src/services/enquiry.service.ts`):** checks for an existing `(mobileNumber, serviceId)` record before insert for fast feedback.
2. **Database layer (`prisma/schema.prisma`):** relies on the composite unique constraint `@@unique([mobileNumber, serviceId])` on `leads`. Concurrent requests that pass the pre-check simultaneously are serialized by PostgreSQL; `P2002` violations are mapped cleanly to HTTP `409`.

## Rate Limiting & Security

- **Rate limiting (`src/lib/rate-limit.ts`):** `POST /api/enquiries` is limited to **10 requests per 60 seconds** per hashed client IP (`SHA-256`).
  - When `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are configured, limits are enforced via Upstash Redis REST pipeline commands so protection is shared across multiple application instances.
  - **Known limitation:** when Upstash environment variables are not configured, the limiter falls back to a bounded in-memory fixed window (`10,000` bucket cap). That fallback protects only a single process and is **not** sufficient for multi-instance production deployments; configure Upstash Redis (or an edge/WAF rate limiter) before deploying horizontally.
- **Request & input hardening:** `Content-Type: application/json` enforcement, 16 KB streamed body limit, malformed JSON rejection, `.strict()` schema parsing, and explicit field selection on Prisma inserts.
- **Data & secret hygiene:** `server-only` guards prevent importing env/Prisma modules into client bundles; internal DB errors, stack traces, raw IPs, full mobile numbers, and descriptions are not returned or logged.
- **Security headers (`next.config.ts`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `poweredByHeader: false`.

## Testing Enquiry Submission

1. Start the app with `npm run dev` and open `http://localhost:3000/request-service`.
2. Confirm the Service Type dropdown loads `Service 1`, `Service 2`, and `Service 3` from PostgreSQL.
3. Submit a valid enquiry and verify `201 Created`, a returned lead ID, and form reset.
4. Resubmit with the same mobile number (even formatted differently, e.g., `9876543210` vs `+91 98765 43210`) for the same service and confirm `409 Conflict` with entered values preserved.
5. Submit the same mobile number for a different service and confirm `201 Created`.
6. Using `curl` or a test script, verify invalid payloads (`400`), malformed JSON (`400`), unexpected fields (`400`), invalid `serviceId` (`404`), simultaneous duplicate requests (exactly one `201`, remainder `409`), and rapid burst requests (`429`).

## Database Architecture

Tables use PostgreSQL-compatible types, snake_case mappings, targeted indexes, and safe foreign key delete behavior (`onDelete: Restrict` on business-history relations; `onDelete: SetNull` on `AllocationState.lastAssignedProviderId`).

| Model | Table | Key Constraints & Purpose |
| --- | --- | --- |
| `Service` | `services` | Unique `slug`. Catalog of active services (`Service 1`–`Service 3`). |
| `Provider` | `providers` | Unique `email`. Providers (`Provider 1`–`Provider 8`), default `monthlyLeadQuota = 10`. |
| `ProviderService` | `provider_services` | Many-to-many join with `@@unique([providerId, serviceId])`. |
| `Lead` | `leads` | Enquiries with `LeadStatus` enum and `@@unique([mobileNumber, serviceId])`. |
| `LeadAssignment` | `lead_assignments` | Lead-to-provider assignments with `LeadAssignmentStatus` enum and `@@unique([leadId, providerId])`. |
| `AllocationState` | `allocation_states` | Unique `serviceId` holding one persistent round-robin pointer per service. |
| `MonthlyProviderUsage` | `monthly_provider_usages` | UTC calendar-month consumption (`DATE` window) with `@@unique([providerId, periodStart])`. |

## Folder Structure

```text
prowider/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   │   ├── migration_lock.toml
│   │   └── 20261222062332_init/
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
