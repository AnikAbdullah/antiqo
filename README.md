# Antiqo

[![CI](https://github.com/AnikAbdullah/antiqo/actions/workflows/ci.yml/badge.svg)](https://github.com/AnikAbdullah/antiqo/actions/workflows/ci.yml)

A multi-vendor marketplace for vintage products, built as a **NestJS + PostgreSQL REST API** with JWT auth and rotating refresh tokens, role-based access control, a transactional checkout with cash on delivery or online payment (SSLCommerz sandbox), realtime chat and support tickets over Socket.IO, product Q&A, in-app notifications, a Gemini-powered shopping assistant, an audit log, and Swagger docs.

**Course:** CSC4161 — Advanced Programming in Web Technology · **Group 8, Section D**

**Reviewing this project?** Start with [Architecture](#architecture), see [chat and the AI assistant working](#see-it-working), log in with the [demo accounts](#demo-logins), and read the [design decisions](#design-decisions). `docker compose up --build` runs everything ([Quick start](#quick-start-docker--one-command)).

## Overview

Antiqo lets buyers browse a curated catalogue of vintage items, negotiate prices, and check out with cash on delivery or online; sellers run approved shops and fulfil their own orders; and admins keep the marketplace in order. The backend is a fully documented REST API; the frontend is planned.

## Architecture

```mermaid
flowchart TB
  client["Web client (planned), Swagger UI, Postman"]
  subgraph api["NestJS API (one process)"]
    edge["Guards: JWT, roles, verified email, rate limits, validation"]
    rest["REST /v1"]
    sse["SSE: assistant stream"]
    sockets["Socket.IO: /chat, /notifications"]
    workers["BullMQ workers: mail, payment expiry"]
    cron["Scheduled jobs"]
  end
  subgraph data["Data"]
    pg[("PostgreSQL: data, migrations, full-text search")]
    redis[("Redis: job queues")]
  end
  subgraph outside["Outside services (faked in tests)"]
    ssl["SSLCommerz sandbox"]
    gemini["Google Gemini"]
    smtp["SMTP / Mailpit"]
    oauth["Google / GitHub sign-in"]
    cdn["Cloudinary images"]
  end

  client -- "HTTPS + JWT" --> edge
  client -- "WebSocket + JWT" --> sockets
  edge --> rest
  edge --> sse
  rest --> pg
  sockets --> pg
  rest -- "queue jobs" --> redis
  redis --> workers
  workers --> pg
  cron --> pg
  rest -- "pay, validate, refund" --> ssl
  workers -- "ask if paid" --> ssl
  workers --> smtp
  sse -- "function calling" --> gemini
  rest -- "OAuth code flow" --> oauth
  rest -- "upload, delete" --> cdn
```

One NestJS process serves REST, the Socket.IO gateways and the assistant's event stream, all behind the same JWT check. PostgreSQL holds everything, including the full-text search index, and every change to its schema is a migration. Work that should not hold up a request (emails, expiring unpaid orders) goes through BullMQ on Redis. The payment gateway, Gemini, the mail server, the sign-in providers and the image store sit behind small interfaces, so the tests swap in fakes.

## Tech stack

- **NestJS 11** + **TypeScript**, **PostgreSQL 18** via **TypeORM** with versioned migrations and database-level constraints
- **JWT** access tokens with rotating, reuse-detecting refresh tokens, **Argon2id** password hashing and global role guards
- **Sign in with Google or GitHub** (Passport, OAuth 2.0 authorization code flow with a CSRF state cookie and one-time login codes)
- **helmet**, a CORS allow-list, rate limiting, validated config, and **sharp** image re-encoding for safe uploads, stored on **Cloudinary** (local disk without keys)
- **SSLCommerz** sandbox payments (cards, bKash, Nagad) verified server-to-server, with refunds, idempotency keys and a scheduled expiry job
- **Socket.IO** gateways for live chat (typing, read receipts, presence) and notifications, authenticated with the same JWT
- **Google Gemini** (Gen AI SDK) with function calling over read-only, user-scoped tools, behind a provider interface
- A versioned REST contract (`/v1`): class-validator request DTOs, response DTOs that whitelist fields, stable error codes with field-level validation errors, shared pagination, request ids, and complete **Swagger** docs at `/api/docs`
- **BullMQ** on **Redis** for background jobs: emails sent with retries, unpaid orders expired at their deadline; timed clean-up jobs and a graceful shutdown
- **Nodemailer** (Gmail SMTP) for verification, reset, order and return emails
- **Docker Compose** for a one-command local stack, and **GitHub Actions** CI (lint, type-check, unit and end-to-end tests against PostgreSQL and Redis, migration drift check, Docker build)

## Structure

- `backend/` — the NestJS API. Full setup, scripts and endpoint guide in **[backend/README.md](backend/README.md)**.
- `frontend/` — planned (not started yet).
- `docker-compose.yml` — runs the API, PostgreSQL, Redis and a local email inbox together.
- `.github/workflows/ci.yml` — the CI pipeline.

## Features

- **Accounts & security** — register / login with refresh tokens, sign-in with Google or GitHub (linked to an existing account by verified email), logout (one device or all), email verification, password reset and change, profiles, and delivery addresses; strong-password rules, role-based access (buyer / seller / admin), rate limits, hashed one-time tokens, and an admin audit log of every change.
- **Catalogue** — shops with ratings from reviews, two-level categories with slugs, and products with a description, era, year, materials, dimensions and authenticity notes. Up to 8 photos per product in a seller-chosen order (checked, re-encoded to WebP with thumbnails, EXIF stripped). PostgreSQL full-text search with typo tolerance (trigram matching), filters for category, shop, condition, price and stock, and sorting by relevance, newest, price or rating. Images are stored on Cloudinary, or served from `/uploads` when no Cloudinary account is set.
- **Commerce** — cart, a transactional checkout with per-row stock locking and rollback, cash on delivery or online payment through the SSLCommerz sandbox (validated with the gateway, unpaid orders expire and release stock, late payments refunded automatically, `Idempotency-Key` support), the order lifecycle (confirm → ship → deliver), platform commission per order, and single-use price offers.
- **Chat & support** — buyers message shops about a product or order, and buyers and sellers open support tickets that admins claim, answer and close from an inbox. Messages, typing, read receipts and presence are live over Socket.IO ([events](docs/realtime.md)).
- **Product Q&A** — public questions and replies on each product, with a seller badge, edits for 15 minutes, soft delete, moderation by admins or the seller, and reports.
- **Notifications** — in-app notifications for orders, payments, offers, returns, chat, tickets and comments, stored and pushed live.
- **AI shopping assistant** — ask in plain language ("a brass lamp under ৳3000 in good condition", "where is my last order?"). Gemini answers using read-only tools over the real catalogue and only your own orders, streamed as it writes. Sellers also get an AI listing helper. Without a Gemini API key the AI features switch off cleanly.
- **Trust & post-sale** — wishlists, purchase-verified reviews, and returns with admin inspection and refunds (through the gateway for online orders, recorded as manual for cash), restocking resale-fit items. Listings and comments can be reported once per person; an admin dismisses a report, takes the item down, or also suspends the seller or author, and everyone involved is notified.
- **Deleting without losing history** — sellers delete products and close shops, and anyone can delete their account (password confirmed). Rows are soft-deleted so past orders, reviews and messages still make sense; a deleted account's personal details are wiped. It is refused while orders or returns are unfinished, and every foreign key has an explicit delete rule so a raw `DELETE` cannot break history.
- **Admin panel API** — a dashboard of counts (users, shops, products, orders by status, sales, and what needs attention) and paged, filterable lists of users, shop applications, orders, products, reports, payments and refunds.

## See it working

There is no frontend yet, so here is the real traffic.

**Chat**: a buyer and the seller connected to `/chat` (output from a running app, trimmed):

```jsonc
// seller: conversation:join { conversationId: 6 }
{ "success": true, "data": { "conversationId": 6, "online": [3] } }        // the buyer is online
// buyer: message:send { conversationId: 6, body: "Hi! Is the teak lounge chair still available?" }
{ "success": true, "data": { "id": 17, "senderName": "Ben Buyer", "body": "Hi! Is the teak lounge chair still available?", "readAt": null } }
// seller receives message:new at once
{ "id": 17, "conversationId": 6, "senderName": "Ben Buyer", "fromRequester": true, "body": "Hi! Is the teak lounge chair still available?" }
// another buyer: conversation:join { conversationId: 6 }
{ "success": false, "statusCode": 404, "code": "NOT_FOUND", "message": "Conversation not found." }
```

**AI assistant**: `POST /v1/assistant/chat/stream` as `buyer@antiqo.test`, asking *"Find me a brass lamp under 3000 taka in good condition, and tell me where my latest order is."* The real Gemini answer, as server-sent events:

```text
event: start   {"conversationId":1}
event: tool    {"name":"search_products","args":{"maxPrice":3000,"condition":"good","query":"brass lamp"}}
event: tool    {"name":"list_my_orders","args":{}}
event: tool    {"name":"search_products","args":{"query":"brass lamp","maxPrice":3000}}
event: delta   {"text":"I couldn't find a brass lamp in *good* condition under ৳3,000, but I found this one:\n\n* [Brass Floor Lamp](http://localhost:3000/products/2) – ৳2,200 (Condition: like_new)"}
event: delta   {"text":"\n\nAs for your latest order, [Order #16](http://localhost:3000/orders/16) (containing 2 x Teak Lounge Chair) has been **delivered**."}
event: done    {"conversationId":1,"message":{"id":2,"role":"assistant","toolCalls":[…]}}
```

The model chose the tools and their arguments. When nothing matched in good condition, it widened the search itself. It could only see the catalogue and Ben's own orders; the order tools take the user from the token, never from the model ([why](docs/adr/0005-ai-assistant-scope.md)). Deltas are merged here for reading.

## Demo logins

The demo data (loaded by `docker compose up`, or `npm run seed`) has these accounts, all with the password `Password123` and already email-verified:

| Role | Email | Things to try |
|---|---|---|
| Buyer | `buyer@antiqo.test` (Ben) | search, cart, checkout with cash or online, make an offer, chat with a shop, ask the assistant, request a return |
| Seller | `seller@antiqo.test` (Sophie Vintage) | confirm, ship and deliver orders, answer questions and chats, accept offers, the AI listing helper |
| Admin | `admin@antiqo.test` | approve shop applications, the support inbox, reports, refunds, the dashboard and audit log |

More buyers and sellers are listed in [Seed demo data](backend/README.md#5-seed-demo-data). In Swagger (http://localhost:3000/api/docs), call `POST /v1/auth/login`, then **Authorize** with the `accessToken`. Each route's description says which roles may call it.

## Roles

A new account is always a **buyer**. Applying for a shop and being **approved by an admin** promotes the owner to **seller**. The first **admin** is created with `npm run create-admin -- --email you@example.com` — there is no public admin signup, by design.

## How payment works in the sandbox

Online payment goes through the free **SSLCommerz sandbox**, so no real money moves. Cash on delivery works without it.

```mermaid
sequenceDiagram
  actor Buyer
  participant API
  participant DB as PostgreSQL
  participant GW as SSLCommerz sandbox
  Buyer->>API: POST /v1/orders/checkout {paymentMethod: online}<br/>Idempotency-Key
  API->>DB: lock products, reserve stock,<br/>order "awaiting payment"
  API->>GW: create a payment session
  API-->>Buyer: gatewayUrl (expires in 30 min)
  Buyer->>GW: pay on the hosted page
  GW-->>Buyer: redirect to /v1/payments/sslcommerz/success
  Buyer->>API: success redirect (val_id)
  Note over API: the redirect alone is never trusted
  API->>GW: Validation API (val_id)
  GW-->>API: valid, tran_id, amount, currency
  API->>DB: amounts match: order "paid", commission booked
  API-->>Buyer: payment result
```

1. Add your free sandbox store id and password (from [developer.sslcommerz.com](https://developer.sslcommerz.com/registration/)) as `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD`.
2. Check out with `"paymentMethod": "online"` and open the returned `gatewayUrl`.
3. Pay with test card `4111 1111 1111 1111`, any future expiry and CVV `111`. Or use bKash or Nagad from the Mobile Banking tab, then **Success** on the test OTP page.

A forged or replayed redirect cannot mark an order paid. An unpaid order is cancelled at its deadline and its stock released. A payment that arrives after that is refunded automatically. Refunds for returns go back through the gateway. Details: [Online payment](backend/README.md#online-payment-sslcommerz-sandbox) and [decision record](docs/adr/0001-sslcommerz-sandbox.md).

## Design decisions

The main choices, each with a one-line reason. The full reasoning and trade-offs are in [docs/adr](docs/adr/README.md).

| Choice | Why |
|---|---|
| [SSLCommerz sandbox, validated server-to-server](docs/adr/0001-sslcommerz-sandbox.md) | It takes taka, cards, bKash and Nagad; its validation call works from `localhost`, so a forged redirect is useless |
| [Money in whole paisa](docs/adr/0002-money-in-paisa.md) | Floats drift by fractions of a paisa; integer maths keeps totals, commission and refunds exact |
| [Row locks and idempotency keys at checkout](docs/adr/0003-checkout-concurrency.md) | Antiques are often one of a kind: two buyers racing for the last one must not both win, and a double click must not order twice |
| [Socket.IO for chat, SSE for the assistant](docs/adr/0004-socket-io-for-realtime.md) | Chat needs rooms, acknowledgements and reconnection; the assistant only streams one way |
| [A read-only, user-scoped AI assistant](docs/adr/0005-ai-assistant-scope.md) | The model never gets database access or a user id, so prompt injection has nothing to reach |
| [BullMQ on Redis for background work](docs/adr/0006-jobs-on-bullmq.md) | Emails retry without slowing requests, and each unpaid order expires at its own deadline |
| [End-to-end tests on template databases](docs/adr/0007-e2e-on-template-databases.md) | Each test file gets a fresh copy of the real schema in a fraction of a second, with no Docker needed |
| [Social sign-in ends in a one-time code](docs/adr/0008-social-sign-in.md) | Tokens never travel in a URL, and only a provider-verified email can link to an account |

## Quick start (Docker — one command)

Needs only Docker. From the repository root:

```bash
docker compose up --build
```

This builds the API, starts PostgreSQL, Redis and a local email inbox, applies the database migrations and loads the demo data: six shops, about fifty vintage products with photos, and a history of orders in every status, reviews, comment threads, chats, support tickets, offers, a return and reports to explore.

| What | Where |
|---|---|
| API | http://localhost:3000 |
| Swagger docs | http://localhost:3000/api/docs |
| Email inbox (every email the app sends) | http://localhost:8025 |
| PostgreSQL (for a database client) | `localhost:5433`, user / password / database `antiqo` |

Stop with `Ctrl+C` or `docker compose down`. Add `-v` (`docker compose down -v`) to also delete the database and uploaded images and start fresh next time. Set `SEED_DEMO_DATA=false` to start with an empty database instead.

## Quick start (without Docker)

Needs Node.js 24, a local PostgreSQL and Redis (`brew install redis`, then `brew services start redis`).

```bash
cd backend
npm install
cp .env.example .env     # fill in DATABASE_URL, JWT_SECRET, and (optional) mail settings
npm run start:dev        # applies migrations, API on http://localhost:3000
npm run seed             # optional: demo shops, products with photos, orders, chats…
```

- **API docs (Swagger):** http://localhost:3000/api/docs — `POST /v1/auth/login`, then **Authorize** with the `accessToken`. Every route is under `/v1`; see [API contract](backend/README.md#api-contract).
- **Health checks** (no token): http://localhost:3000/health/ready (database and Redis; `503` while shutting down) and http://localhost:3000/health/live (the process answers).
- **Seeded logins** (password `Password123`, already email-verified): `admin@antiqo.test`, `seller@antiqo.test`, `buyer@antiqo.test`, and more listed in [Seed demo data](backend/README.md#5-seed-demo-data).
- New accounts must verify their email before checkout or applying for a shop. For local email, run `docker compose up -d mailpit` and point `MAIL_HOST`/`MAIL_PORT` at `localhost:1025`; the inbox is at http://localhost:8025.

To try the AI assistant, add a free Google AI Studio API key as `GEMINI_API_KEY` in the same place. See [AI shopping assistant](backend/README.md#ai-shopping-assistant-gemini).

To try sign-in with Google or GitHub, or Cloudinary image storage, add their free keys the same way. See [Sign in with Google or GitHub](backend/README.md#sign-in-with-google-or-github) and [Product images](backend/README.md#product-images).

To try online payment, add your free SSLCommerz sandbox store id and password to `backend/.env` (or a `.env` next to `docker-compose.yml`), check out with `"paymentMethod": "online"`, and open the returned `gatewayUrl`. See [Online payment](backend/README.md#online-payment-sslcommerz-sandbox).

Every response uses the envelope `{ success, message, data, meta }`; paginated lists put `{ total, page, limit }` in `meta`.

See **[backend/README.md](backend/README.md)** for the full environment reference, scripts, key flows, and how to verify each project requirement.

## Tests

Unit tests cover every service's business rules: stock, offers, returns, refunds, permissions and chat membership. The end-to-end suites drive the real app over HTTP and Socket.IO. They cover the whole purchase flow (online and cash), every 401, 403, 404 and 409, payment validation and expiry, chat between two people, the assistant with a scripted model, and three buyers racing for the last unit. CI runs them all on every push, each test file on its own throwaway copy of the database. See [Tests](backend/README.md#tests).

## Team

| Member | Area |
|---|---|
| Abdullah Al Taieb | Foundation & security |
| Md. Rezaul Islam | Catalogue |
| Golam Iffat Rahman Farah | Commerce |
| Sadia Aniqua | Trust & post-sale |
