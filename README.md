# Antiqo

[![CI](https://github.com/AnikAbdullah/antiqo/actions/workflows/ci.yml/badge.svg)](https://github.com/AnikAbdullah/antiqo/actions/workflows/ci.yml)

A multi-vendor marketplace for vintage products, built as a **NestJS + PostgreSQL REST API** with JWT auth and rotating refresh tokens, role-based access control, a transactional checkout with cash on delivery or online payment (SSLCommerz sandbox), an audit log, and Swagger docs.

**Course:** CSC4161 — Advanced Programming in Web Technology · **Group 8, Section D**

## Overview

Antiqo lets buyers browse a curated catalogue of vintage items, negotiate prices, and check out with cash on delivery; sellers run approved shops and fulfil their own orders; and admins keep the marketplace in order. The backend is a fully documented REST API; the frontend is planned.

## Tech stack

- **NestJS 11** + **TypeScript**, **PostgreSQL 18** via **TypeORM** with versioned migrations and database-level constraints
- **JWT** access tokens with rotating, reuse-detecting refresh tokens, **Argon2id** password hashing and global role guards
- **helmet**, a CORS allow-list, rate limiting, validated config, and **sharp** image re-encoding for safe uploads
- **SSLCommerz** sandbox payments (cards, bKash, Nagad) verified server-to-server, with refunds, idempotency keys and a scheduled expiry job
- **class-validator** DTOs, a consistent response envelope, and **Swagger** at `/api/docs`
- **Nodemailer** (Gmail SMTP) for verification, reset, order and return emails
- **Docker Compose** for a one-command local stack, and **GitHub Actions** CI (lint, type-check, unit and end-to-end tests against PostgreSQL, migration drift check, Docker build)

## Structure

- `backend/` — the NestJS API. Full setup, scripts and endpoint guide in **[backend/README.md](backend/README.md)**.
- `frontend/` — planned (not started yet).
- `docker-compose.yml` — runs the API, PostgreSQL and a local email inbox together.
- `.github/workflows/ci.yml` — the CI pipeline.

## Features

- **Accounts & security** — register / login with refresh tokens, logout (one device or all), email verification, password reset and change, profiles, and delivery addresses; strong-password rules, role-based access (buyer / seller / admin), rate limits, hashed one-time tokens, and an admin audit log of every change.
- **Catalogue** — shops, categories, and products with image upload (checked, re-encoded to WebP with thumbnails, EXIF stripped), search, filter and pagination; admin moderation (hide / restore). Uploaded images are served from `/uploads`.
- **Commerce** — cart, a transactional checkout with per-row stock locking and rollback, cash on delivery or online payment through the SSLCommerz sandbox (validated with the gateway, unpaid orders expire and release stock, late payments refunded automatically, `Idempotency-Key` support), the order lifecycle (confirm → ship → deliver), platform commission per order, and single-use price offers.
- **Trust & post-sale** — wishlists, purchase-verified reviews, listing reports, and returns with admin inspection and refunds (through the gateway for online orders, recorded as manual for cash), restocking resale-fit items.

## Roles

A new account is always a **buyer**. Applying for a shop and being **approved by an admin** promotes the owner to **seller**. The first **admin** is created with `npm run create-admin -- --email you@example.com` — there is no public admin signup, by design.

## Quick start (Docker — one command)

Needs only Docker. From the repository root:

```bash
docker compose up --build
```

This builds the API, starts PostgreSQL and a local email inbox, applies the database migrations and loads the demo data.

| What | Where |
|---|---|
| API | http://localhost:3000 |
| Swagger docs | http://localhost:3000/api/docs |
| Email inbox (every email the app sends) | http://localhost:8025 |
| PostgreSQL (for a database client) | `localhost:5433`, user / password / database `antiqo` |

Stop with `Ctrl+C` or `docker compose down`. Add `-v` (`docker compose down -v`) to also delete the database and uploaded images and start fresh next time. Set `SEED_DEMO_DATA=false` to start with an empty database instead.

## Quick start (without Docker)

Needs Node.js 24 and a local PostgreSQL.

```bash
cd backend
npm install
cp .env.example .env     # fill in DATABASE_URL, JWT_SECRET, and (optional) mail settings
npm run start:dev        # applies migrations, API on http://localhost:3000
npm run seed             # optional: demo accounts + sample shop, products and order
```

- **API docs (Swagger):** http://localhost:3000/api/docs — `POST /auth/login`, then **Authorize** with the `accessToken`.
- **Health check:** http://localhost:3000/health (no token).
- **Seeded logins** (password `Password123`, already email-verified): `admin@antiqo.test`, `seller@antiqo.test`, `buyer@antiqo.test`.
- New accounts must verify their email before checkout or applying for a shop. For local email, run `docker compose up -d mailpit` and point `MAIL_HOST`/`MAIL_PORT` at `localhost:1025`; the inbox is at http://localhost:8025.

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
