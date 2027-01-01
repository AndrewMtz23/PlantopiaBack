# Plantopia · Backend

**The API behind Plantopia's plant store and management platform.**

Plantopia connects a customer storefront with the tools needed to manage products, branch inventory, orders and deliveries. This repository contains the Node.js API, PostgreSQL data model and business logic shared by those experiences.

[![Backend CI](https://github.com/AndrewMtz23/PlantopiaBack/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AndrewMtz23/PlantopiaBack/actions/workflows/ci.yml)

[Frontend repository](https://github.com/AndrewMtz23/PlantopiaFront) · [Getting started](#getting-started) · [API overview](#api-overview) · [Testing](#testing)

## Features

- **Accounts and access:** registration, authentication, profiles, password changes and role-based permissions.
- **Catalog:** products, categories, suppliers and product images.
- **Inventory:** stock availability and inventory management across branches.
- **Shopping:** customer-owned carts, wishlists and server-calculated order quotes.
- **Checkout:** transactional order creation, stock updates and idempotent submissions.
- **Payments and delivery:** pending cash orders, collection confirmation, preparation, courier assignment and delivery tracking.
- **Store operations:** activity logs and sales metrics based on collected payments.

The application uses PostgreSQL and Prisma 7. The connection URL is configured in `prisma.config.ts`.

## Technology

| Area | Stack |
| --- | --- |
| Runtime | Node.js 22.21.0 |
| HTTP API | Express 4 |
| Database | PostgreSQL 17 |
| Data access | Prisma 7 with the PostgreSQL driver adapter |
| Authentication | JWT and bcrypt |
| Monetary calculations | Decimal.js |
| Tests | Node.js test runner and Supertest |
| CI | GitHub Actions |

## Getting started

### 1. Install

Use the Node.js version in [`.nvmrc`](.nvmrc) and a running PostgreSQL instance.

~~~bash
git clone https://github.com/AndrewMtz23/PlantopiaBack.git
cd PlantopiaBack
npm ci
~~~

### 2. Configure

Copy [`.env.example`](.env.example) to `.env`. Create an empty `plantopia` database and configure its connection:

~~~dotenv
PORT=3001
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/plantopia
JWT_SECRET=replace-with-your-own-long-random-secret
JWT_EXPIRES_IN=8h
~~~

Replace all placeholders with your own values. `.env` is excluded from Git.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL connection string |
| `JWT_SECRET` | Required token-signing secret |
| `PORT` | HTTP port; default `3001` |
| `JWT_EXPIRES_IN` | Token lifetime; default `8h` |
| `PUBLIC_PATH` / `UPLOADS_PATH` | Optional overrides for asset and upload directories |
| `AUTH_RATE_LIMIT` | Authentication requests per IP per 15 minutes; default `20` |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins; required in production (HTTPS only) |
| `TRUST_PROXY` | `false` by default; explicit trusted proxy IPs or CIDRs only |

Development defaults allow `http://localhost:3000` and `http://127.0.0.1:3000`.
The JWT secret must contain at least 32 bytes. Invalid configuration prevents startup;
configuration errors identify the variable without printing its value. JSON requests
are limited to 100 KiB. API responses include a server-generated `X-Request-Id`.

### 3. Initialize and run

For a **new, empty database**:

~~~bash
npx prisma validate
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
npx prisma db seed
npm run dev
~~~

The API starts at `http://localhost:3001`. Nodemon restarts it when source files change. For a populated database, follow [Existing databases](#existing-databases) first.

## Architecture

~~~text
prisma/             Data model and versioned migrations
src/
  config/           Database client configuration
  controllers/      HTTP request and response handling
  middleware/       Authentication, authorization, errors and uploads
  repositories/     Data access helpers
  routes/           Endpoint definitions
  services/         Account, catalog, checkout and payment logic
  db/               Import and data normalization utilities
  utils/            Shared application helpers
scripts/            Maintenance commands
tests/              Unit and PostgreSQL integration tests
index.js            Server startup and shutdown
~~~

The backend follows a controller/service/repository structure. Checkout and payment transitions use database transactions. Protected operations validate the account's current role, status and resource ownership on the server.

## API overview

Protected endpoints accept `Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/auth/register` | Create a customer account |
| `POST` | `/auth/login` | Sign in |
| `GET` | `/auth/me` | Retrieve the authenticated session |
| `GET` | `/obtenerProductos` | Browse the public catalog |
| `GET` | `/perfil` | Retrieve the current user's profile |
| `GET` | `/carrito/cotizacion` | Get authoritative cart totals and quote fingerprint |
| `POST` | `/procesarCompra` | Submit an order with an `Idempotency-Key` header |
| `POST` | `/pagos/:id/confirmar-efectivo` | Confirm cash collection as an administrator |
| `GET` | `/api/v1/pedidos/resumen` | Get role-specific counts for order preparation, delivery, cash reconciliation and restocking |
| `GET` | `/api/v1/pedidos/:id/historial` | Read chronological order events as an administrator or as an employee handling a pending order |
| `GET` | `/health` | Check HTTP service availability |
| `GET` | `/ready` | Check database connectivity |

See [`src/routes`](src/routes) for all endpoint definitions and [`CheckoutService.js`](src/services/CheckoutService.js) for the checkout contract.

### Orders and payments

The API calculates prices, tax, shipping and totals with decimal arithmetic. Quote fingerprints detect changes before checkout; idempotency keys allow safe retries without creating duplicate orders.

Cash orders begin as **pending payment**. An administrator confirms collection separately. Eligible unpaid orders can be cancelled with inventory restoration. Online payment processing is not enabled in this version.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start development mode with nodemon |
| `npm start` | Start the API without a file watcher |
| `npm test` | Run all tests |
| `npm run test:integration` | Run database integration tests |
| `npm run db:reconcile` | Reconcile sequences after a controlled import |
| `npx prisma migrate deploy` | Apply pending migrations |
| `npm audit --audit-level=high` | Check dependency advisories |

## Testing

Use a dedicated PostgreSQL database whose name ends in `_test`. **Integration tests delete fixture data: never use a database containing valuable records.**

After creating `plantopia_test`, run this in a separate PowerShell terminal:

~~~powershell
$env:TEST_DATABASE_URL = 'postgresql://USER:PASSWORD@localhost:5432/plantopia_test'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npx prisma migrate deploy
if ($LASTEXITCODE -ne 0) { throw 'Test database migration failed.' }
Remove-Item Env:DATABASE_URL
npm test
~~~

Tests cover authorization, session revocation, pricing, checkout concurrency, duplicate requests, payment transitions and migration integrity. GitHub Actions provisions PostgreSQL and runs installation, schema validation, migrations, tests and dependency checks.

## Existing databases

Before adopting an existing PostgreSQL database, back it up and restore it into an isolated copy. If it has no Prisma migration history, compare its schema with the [baseline migration](prisma/migrations/202610290001_baseline/migration.sql). Mark the baseline as applied only when the schemas match. Test subsequent migrations on the copy before applying the reviewed procedure to the original with its owner's approval.

For databases with migration history, use `prisma migrate deploy` for pending migrations; do not reapply the baseline. Avoid `db push` or database resets as a deployment procedure. Integrity migrations reject incompatible records rather than silently rounding money or deleting data.

The orders migration changes types and replaces legacy fields. It targets empty development databases. A populated installation needs an explicit data conversion plan and a tested recovery procedure before deployment. Never mark a failed migration as applied to bypass an error.

### Backup and restore

Stop writes and use PostgreSQL client tools with PGHOST, PGPORT, PGUSER and a protected password file. Replace the sample database names. Keep the dump outside the repository with owner-only permissions. Back up uploaded images separately.

~~~sh
pg_dump -Fc --no-owner --no-privileges -f plantopia.dump plantopia
pg_restore --list plantopia.dump
createdb plantopia_restore
pg_restore --exit-on-error --no-owner --no-privileges -d plantopia_restore plantopia.dump
~~~

Compare table counts and migration history before switching connections. Use the code version matching the dump. Production releases run **npx prisma migrate deploy** followed by **npx prisma migrate status** against a reviewed target. Never run a development reset or seed in production.

## Deployment

Plantopia is under active development. Production requires HTTPS, restricted origins, durable image storage, protected secrets and tested backups. Authentication throttling is per process; multiple replicas require a shared rate-limit store. Validate tax, shipping and delivery rules against the actual business before accepting live orders.

CI validates the codebase. It does not deploy the application or migrate production databases automatically.

### Session scope and legacy accounts

Tokens use HS256 with `JWT_ISSUER=plantopia-api` and `JWT_AUDIENCE=plantopia-web` by default. Older unscoped tokens require a new login. Role or status changes revoke existing sessions, and at least one active administrator must remain.

Run `node scripts/checkLegacyPasswords.js` for a count-only password audit. Applying conversion requires a verified backup, an isolated rehearsal and explicit operational approval; the script documents its guarded `--apply` mode. It is resumable and does not print passwords or hashes. Login accepts bcrypt hashes only. Audit and convert any legacy database before switching it to this version.

### API contract

The versioned API is documented in [OpenAPI](contracts/openapi.yaml). Collections return `{items, page, pageSize, total}`; pages default to 20 records and accept at most 100. Sort by `id` or `-id`. Legacy array aliases return at most 100 records and report `PAGINATION_REQUIRED` for larger collections instead of silently dropping rows. The current frontend reads explicit pages, with a 5000-record ceiling that fails visibly; large installations should use server filters and a paged table interface. Versioned commerce commands reject undocumented fields.

### Runtime health

`/health` reports process liveness. `/ready` returns 200 only when the database is reachable and the expected migrations are applied; otherwise it returns 503. Startup checks the same condition without applying migrations. SIGINT/SIGTERM stop accepting requests, drain the listener (10-second deadline), and close the database pool. The pool is limited to 10 connections with a 5-second connection timeout and a 15-second statement timeout.

HTTP logs contain a generated request ID, route template, method, status and duration. Request bodies, raw database errors, credentials and contact data are excluded. CI verifies the OpenAPI response schemas, scans tracked application files for credential patterns, and blocks high/critical dependency advisories. There is no automatic deployment.

### Images and reporting

Product-form uploads are temporary previews for up to one hour. Saving a product promotes its image; failed saves compensate new files. A cleanup worker runs at startup and every 15 minutes to expire abandoned previews and reconcile interrupted promotions. Existing images are preserved. New images are decoded and reencoded as WebP before publication.

Sales-by-branch reports accept `from` and `to` dates, default to the last 30 days, and cap a request at 1000 date/branch groups. Use a narrower date range when prompted. Dashboard lifetime totals are calculated independently. Inventory supplier changes require an observed version and a reason; the audit records both suppliers. Product and branch remain fixed for each inventory record.

## Password recovery

The login page now links to `/auth/forgot-password`; reset links open
`/auth/reset-password#token=...`. The API supports `POST /auth/forgot-password`
with `{ correo }` and `POST /auth/reset-password` with
`{ token, nuevaClave, confirmarClave }`, including the `/api/v1` aliases.

Apply the additive `202611050001_password_reset` migration with the normal
reviewed deployment process before enabling recovery against an application
database. Validate migrations against an isolated test database before deployment.
Configure these private environment variables:

- `EMAIL_USER`: the Gmail sender account.
- `EMAIL_PASSWORD`: its Gmail app password; optional display spaces are removed.
- `PASSWORD_RESET_ORIGIN`: the exact frontend origin, without a trailing slash
  or path. HTTPS is required in production; HTTP is allowed only on loopback
  during development. This value is never derived from request headers.

SMTP uses `smtp.gmail.com:465` with TLS. Never commit `.env`, actual credentials,
reset links, or message contents. `.env.example` contains placeholders only.
The transport follows the [Nodemailer SMTP documentation](https://nodemailer.com/smtp/).

Recovery responses do not disclose whether the account exists or is active.
Links contain 256 random bits, expire after 30 minutes, and are stored only as
SHA-256 hashes. They can be consumed once and are bound to the current email
and session version. A successful reset revokes previous sessions and requires
an explicit login. Requests are limited to 10 per hour per IP, with a 60-second
per-account cooldown; reset attempts are limited to 30 per 15 minutes per IP.
Limits are shared across the legacy and versioned aliases within each server
process. Multi-instance deployment requires a shared rate-limit store.

Email delivery runs after the generic HTTP acknowledgement, so SMTP latency
and failures do not identify registered accounts. It is an in-memory task,
not a durable queue: a process restart can interrupt delivery. A failed send
invalidates only that message's token and permits another request. Check the
sanitized `password_reset_email_failed` or `password_reset_delivery_failed`
events; provider diagnostics and bearer links are intentionally not logged.

The frontend removes the token fragment from the current history entry and
keeps it only in memory. After a page reload, reopen the original email link.
No automatic login occurs after recovery. Email verification is described below.

Tests use synthetic accounts and replace the SMTP boundary; they must never
send messages or truncate application data. Use a dedicated `TEST_DATABASE_URL`
whose database name ends in `_test`, distinct from the application database.

## Email verification

Registration schedules a verification email after the account response. Existing
accounts can request a link from their profile or `/auth/verify-email` without
losing login or purchase permissions. Apply `202611050002_email_verification`
with the normal reviewed migration process.

- `POST /auth/request-email-verification` accepts `{ correo }` and returns a
  generic acknowledgement. The `/api/v1` alias shares the same IP limit.
- `POST /auth/verify-email` accepts `{ token }`. The frontend requires an explicit
  confirmation click, so opening the email link does not consume it.
- Links use a random 256-bit secret, stored as SHA-256 only, expire after 24 hours,
  and can be consumed once. They are bound to the current email, active account
  state and session version.
- The server exposes `emailVerifiedAt` as read-only state. Changing the email
  clears that state and removes verification/recovery links via a database
  trigger, including administrative changes.
- Gmail credentials and the trusted frontend origin use the same private email
  settings as password recovery. The in-memory delivery and rate-limit deployment
  limitations described above also apply here.

Birth dates are optional; supplied values must be actual calendar dates.

## Customer address book

Apply the additive `202611060001_customer_addresses` migration through the reviewed
deployment process before enabling the address book. Existing profile addresses
remain unchanged; customers may explicitly copy and complete them in the profile.

- Authenticated `GET` and `POST /perfil/direcciones` list and create the caller's addresses.
- `PUT` and `DELETE /perfil/direcciones/:addressId` modify only addresses owned by the caller, including for administrators.
- `PUT /perfil/direcciones/:addressId/predeterminada` accepts an empty object and
  changes only the default selection, preserving address edits from other tabs.
- Each account can store up to 20 addresses. A nonempty book has one default address;
  selecting another replaces it, and removing it promotes the oldest remaining entry.
  A user-row lock serializes mutations and a partial unique index enforces at most one default.
- Phone numbers remain 10 digits and postal codes 5 digits. Coordinates and delivery
  references are optional; supplying coordinates requires both latitude and longitude.
- Checkout copies the selected address into its existing validated order payload.
  Editing the delivery form changes only that order. Updating or deleting a saved
  address never rewrites an existing order or its idempotent retry payload.

Address integration tests use the same isolated `_test` database guard as other
integration suites. Never run fixtures against an application database.

## Store availability and checkout

Catalog listings and product details require active stock, an active product,
an active branch and at least one unit. Existing carts retain unavailable lines
for removal. A line with `disponible: true` can still exceed `inventario_cant`.
Reduce it to the current stock before requesting another quote. Checkout checks
availability again in its transaction. An unavailable item returns HTTP 409
with code `UNAVAILABLE` and leaves the cart and inventory unchanged.

Profile phones are optional. Delivery and saved addresses require ten national
digits. Spaces, parentheses and hyphens are removed before storage and before
comparing checkout retries. The account email is separate from the delivery
address. Standard delivery defaults to MXN 50 per nonempty cart.

### Delivery coverage and cash collection

Leave **DELIVERY_RATES** empty for the flat rate. With a value like
**76:65,76000:35.50,01:0**, the longest matching postal prefix sets the fee
in MXN. These are examples only. Preserve leading zeros. Prefixes must be
unique and contain one to five digits. For a nonempty cart, request
**GET /carrito/cotizacion?codigoPostal=76000**. Missing or invalid codes
return 400 POSTAL_CODE_REQUIRED and unmatched codes return 409 OUT_OF_COVERAGE.
Checkout recalculates delivery using the submitted address.

Before dispatch, staff must confirm consolidation for multi-branch orders
with **consolidado=true**. Administrators and employees assign a courier by sending **repartidorId** to **POST /commerce/reparto/asignar/:orderId**. Couriers can access only their assigned shipments.
Only the assigned courier receives delivery contact details in transit.
A failed attempt records **ausente**, **rechazado** or **direccion_incorrecta**.
Staff must confirm physical receipt with **recepcionConfirmada=true** before
requeueing or cancelling. Cancellation of an eligible unpaid cash order restores
stock once. Delivery and administrative confirmation of payment are separate.

The dependency overrides pin mysql2 under Prisma and effect under Prisma config.
Recheck both pins when updating Prisma and run the migration and readiness checks.

### TypeScript modules

Use Node 22.21.0 as pinned in `.nvmrc`. The CommonJS services load the
`.mts` modules directly. Keep their syntax erasable and use type-only imports
for Prisma types. After installing dependencies and generating the Prisma
client, run `npm run typecheck` to check the typed modules without emitting JS.
The development watcher and CI include these modules.

## Development configuration and order lifecycle

- Configure **PRIVACY_VERSION** and **TERMS_VERSION** with the published document versions, up to 30 characters each. Set **REACT_APP_PRIVACY_URL** and **REACT_APP_TERMS_URL** before building the web client. Registration submits the two accepted versions from GET /auth/legal-versions. Missing versions disable registration. A changed version requires fresh consent. No OAuth provider is enabled.
- **npx prisma db seed** creates two products with inventory and one account per role at administrador, cliente, empleado and repartidor @plantopia.example. Set **SEED_PASSWORD_** followed by each uppercase role name before first use, or **SEED_PASSWORD** as a development fallback (12 characters minimum, 72 bytes maximum). Missing passwords disable password login. Repeating the seed preserves existing hashes, stock and users.
- **DB_POOL_MAX** defaults to 10 per process. **CHECKOUT_RATE_LIMIT** defaults to 20 requests per minute. Include an Idempotency-Key header and the current quoteHash at checkout. Prices exclude IVA. The server adds 16% on merchandise, then delivery. There are no promotional discounts.
- The cart uses tpedido. A customerOrder owns immutable sale lines, payment attempts and shipments. Use pedidoId for logistics and pagoId for collections. Stock available for sale equals cantidad minus reservado. Cash confirms stock immediately and keeps collection pending.
- The API starts an expiry sweep every **RESERVATION_SWEEP_SECONDS** (60 by default) for reservations older than **RESERVATION_MINUTES** (15 by default). Each sweep handles up to 100 orders. Row locks and a state check allow concurrent workers. Monitor reservation_expiry_failed and reembolso_requerido. Investigate flagged late payments before issuing a refund.
- Cash is the only live method. The fake adapter requires NODE_ENV=test and a temporary FAKE_WEBHOOK_SECRET. Test events POST to /api/payments/webhook/fake with X-Signature over the raw JSON. The administrator refund endpoint POST /api/payments/:id/refunds requires an Idempotency-Key, monto as a decimal string and motivo. Never send card details.
