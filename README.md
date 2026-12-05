# Antiqo

[![CI](https://github.com/AnikAbdullah/antiqo/actions/workflows/ci.yml/badge.svg)](https://github.com/AnikAbdullah/antiqo/actions/workflows/ci.yml)

A multi-vendor marketplace for vintage products, built as a **NestJS + PostgreSQL REST API** with JWT auth and rotating refresh tokens, role-based access control, a transactional checkout with cash on delivery or online payment (SSLCommerz sandbox), realtime chat and support tickets over Socket.IO, product Q&A, in-app notifications, a Gemini-powered shopping assistant, an audit log, and Swagger docs.

**Course:** CSC4161 — Advanced Programming in Web Technology · **Group 8, Section D**

## Overview

Antiqo lets buyers browse a curated catalogue of vintage items, negotiate prices, and check out with cash on delivery; sellers run approved shops and fulfil their own orders; and admins keep the marketplace in order. The backend is a fully documented REST API; the frontend is planned.

## Tech stack

- **NestJS 11** + **TypeScript**, **PostgreSQL 18** via **TypeORM** with versioned migrations and database-level constraints
- **JWT** access tokens with rotating, reuse-detecting refresh tokens, **Argon2id** password hashing and global role guards
- **helmet**, a CORS allow-list, rate limiting, validated config, and **sharp** image re-encoding for safe uploads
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

- **Accounts & security** — register / login with refresh tokens, logout (one device or all), email verification, password reset and change, profiles, and delivery addresses; strong-password rules, role-based access (buyer / seller / admin), rate limits, hashed one-time tokens, and an admin audit log of every change.
- **Catalogue** — shops with ratings from reviews, two-level categories with slugs, and products with a description, era, year, materials, dimensions and authenticity notes. Up to 8 photos per product in a seller-chosen order (checked, re-encoded to WebP with thumbnails, EXIF stripped). PostgreSQL full-text search with typo tolerance (trigram matching), filters for category, shop, condition, price and stock, and sorting by relevance, newest, price or rating. Uploaded images are served from `/uploads`.
- **Commerce** — cart, a transactional checkout with per-row stock locking and rollback, cash on delivery or online payment through the SSLCommerz sandbox (validated with the gateway, unpaid orders expire and release stock, late payments refunded automatically, `Idempotency-Key` support), the order lifecycle (confirm → ship → deliver), platform commission per order, and single-use price offers.
- **Chat & support** — buyers message shops about a product or order, and buyers and sellers open support tickets that admins claim, answer and close from an inbox. Messages, typing, read receipts and presence are live over Socket.IO ([events](docs/realtime.md)).
- **Product Q&A** — public questions and replies on each product, with a seller badge, edits for 15 minutes, soft delete, moderation by admins or the seller, and reports.
- **Notifications** — in-app notifications for orders, payments, offers, returns, chat, tickets and comments, stored and pushed live.
- **AI shopping assistant** — ask in plain language ("a brass lamp under ৳3000 in good condition", "where is my last order?"). Gemini answers using read-only tools over the real catalogue and only your own orders, streamed as it writes. Sellers also get an AI listing helper. Without a Gemini API key the AI features switch off cleanly.
- **Trust & post-sale** — wishlists, purchase-verified reviews, and returns with admin inspection and refunds (through the gateway for online orders, recorded as manual for cash), restocking resale-fit items. Listings and comments can be reported once per person; an admin dismisses a report, takes the item down, or also suspends the seller or author, and everyone involved is notified.
- **Deleting without losing history** — sellers delete products and close shops, and anyone can delete their account (password confirmed). Rows are soft-deleted so past orders, reviews and messages still make sense; a deleted account's personal details are wiped. It is refused while orders or returns are unfinished, and every foreign key has an explicit delete rule so a raw `DELETE` cannot break history.
- **Admin panel API** — a dashboard of counts (users, shops, products, orders by status, sales, and what needs attention) and paged, filterable lists of users, shop applications, orders, products, reports, payments and refunds.

## Roles

A new account is always a **buyer**. Applying for a shop and being **approved by an admin** promotes the owner to **seller**. The first **admin** is created with `npm run create-admin -- --email you@example.com` — there is no public admin signup, by design.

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
- **Health check:** http://localhost:3000/health (no token): the database and Redis.
- **Seeded logins** (password `Password123`, already email-verified): `admin@antiqo.test`, `seller@antiqo.test`, `buyer@antiqo.test`, and more listed in [Seed demo data](backend/README.md#5-seed-demo-data).
- New accounts must verify their email before checkout or applying for a shop. For local email, run `docker compose up -d mailpit` and point `MAIL_HOST`/`MAIL_PORT` at `localhost:1025`; the inbox is at http://localhost:8025.

To try the AI assistant, add a free Google AI Studio API key as `GEMINI_API_KEY` in the same place. See [AI shopping assistant](backend/README.md#ai-shopping-assistant-gemini).

To try online payment, add your free SSLCommerz sandbox store id and password to `backend/.env` (or a `.env` next to `docker-compose.yml`), check out with `"paymentMethod": "online"`, and open the returned `gatewayUrl`. See [Online payment](backend/README.md#online-payment-sslcommerz-sandbox).

Every response uses the envelope `{ success, message, data, meta }`; paginated lists put `{ total, page, limit }` in `meta`.

See **[backend/README.md](backend/README.md)** for the full environment reference, scripts, key flows, and how to verify each project requirement.

## Team

| Member | Area |
|---|---|
| Abdullah Al Taieb | Foundation & security |
| Md. Rezaul Islam | Catalogue |
| Golam Iffat Rahman Farah | Commerce |
| Sadia Aniqua | Trust & post-sale |
