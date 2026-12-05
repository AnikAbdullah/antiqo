# Antiqo API

Backend for **Antiqo**, a multi-vendor marketplace for vintage products. REST API built with NestJS and PostgreSQL: JWT auth with rotating refresh tokens, role-based access, a transactional checkout with cash on delivery or online payment through the SSLCommerz sandbox, an audit log, and Swagger docs.

Course: CSC4161 — Advanced Programming in Web Technology · Group 8, Section D.

## Tech stack

- **NestJS 11** + **TypeScript**
- **PostgreSQL 18** via **TypeORM**, with versioned **migrations** (no `synchronize`)
- **Argon2id** password hashing, short-lived **JWT** access tokens plus rotating refresh tokens (`@nestjs/jwt` + Passport)
- **helmet**, a CORS allow-list, body size limits and **@nestjs/throttler** rate limiting
- **sharp** for re-encoding uploaded images, stored on **Cloudinary** (or local disk when no keys are set)
- **Google** and **GitHub** sign-in (OAuth 2.0 authorization code flow, `passport-google-oauth20` / `passport-github2`)
- **SSLCommerz** (sandbox) for online payment
- **BullMQ** on **Redis** for background jobs (emails, payment expiry) and **@nestjs/schedule** for timed clean-up jobs
- **class-validator** DTOs behind a global `ValidationPipe`, and a validated environment schema
- **Swagger** at `/api/docs`: every request and response schema, the error code table and bearer auth
- **Nodemailer** for transactional email (Gmail SMTP, or Mailpit locally), sent from the job queue

## Prerequisites

- Node.js 24 and npm
- PostgreSQL 18 running locally on port 5432
- Redis 7.2 or newer on port 6379 (`brew install redis` and `brew services start redis` on macOS, or `docker compose up -d redis` from the repository root, which listens on port 6380)

## 1. Install

```bash
cd backend
npm install
```

## 2. Create the database

```sql
CREATE DATABASE antiqo;
```

(or `createdb antiqo`)

## 3. Configure

Copy the example env file and fill in the values:

```bash
cp .env.example .env
```

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` or `production` |
| `PORT` | HTTP port (default 3000) |
| `LOG_FORMAT` | `json` (one object per line) or `text`; default `json` in production, `text` otherwise |
| `DATABASE_URL` | `postgres://user:pass@localhost:5432/antiqo` |
| `REDIS_URL` | Redis for the job queue (default `redis://localhost:6379`; `redis://localhost:6380` for the Docker one) |
| `QUEUE_PREFIX` | prefix for the queue's Redis keys, if several apps share one Redis (default `antiqo`) |
| `APP_URL` | public URL used in email links (default `http://localhost:3000`) |
| `CORS_ORIGINS` | comma-separated browser origins allowed to call the API (default `http://localhost:3000,http://localhost:5173`) |
| `JWT_SECRET` | secret used to sign access tokens; 16+ characters, 32+ in production |
| `JWT_EXPIRES_IN` | access token lifetime, e.g. `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | refresh token lifetime in days (default 7) |
| `REQUIRE_VERIFIED_EMAIL` | `true` (default) blocks checkout and shop applications until the email is verified |
| `THROTTLE_LIMIT` | requests per minute per client on normal routes (default 120) |
| `AUTH_THROTTLE_LIMIT` | requests per minute per client on login, register, refresh, password and verification routes (default 10) |
| `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD` | SSLCommerz sandbox store; leave empty to offer cash on delivery only |
| `SSLCOMMERZ_SANDBOX` | `true` (default) uses the sandbox, `false` the live gateway |
| `API_URL` | public address of this API, used for the gateway's return URLs (default `http://localhost:PORT`) |
| `PAYMENT_IPN_URL` | optional public `https://` URL for the gateway's server-to-server notification (a tunnel when local) |
| `PAYMENT_RETURN_URL` | optional frontend page to send the buyer to after paying; without it the API shows a simple result page |
| `PAYMENT_EXPIRY_MINUTES` | minutes an online order waits for payment before it is cancelled (default 30) |
| `COMMISSION_PERCENT` | platform share of each order's items total (default 10) |
| `CHAT_MESSAGE_LIMIT` | chat messages a user may send per minute (default 20) |
| `COMMENT_THROTTLE_LIMIT` | comments and comment reports a user may post per minute (default 10) |
| `GEMINI_API_KEY` | Google AI Studio API key for the AI assistant and listing helper; leave empty to turn them off |
| `GEMINI_MODEL` | Gemini model name (default `gemini-3.5-flash-lite`) |
| `AI_DAILY_LIMIT` / `AI_THROTTLE_LIMIT` | AI requests per user per 24 hours (default 50) and per minute (default 10) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth client for "Sign in with Google"; leave empty to turn it off |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | GitHub OAuth app for "Sign in with GitHub"; leave empty to turn it off |
| `OAUTH_REDIRECT_URL` | optional frontend page that receives `?code=` (or `?error=`) after a social sign-in; without it the API shows a small page with the code |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Cloudinary account for product images; leave empty to store them on local disk |
| `CLOUDINARY_FOLDER` | Cloudinary folder for this app's images (default `antiqo`) |
| `DELIVERY_FEE` | default delivery fee (admin can override at runtime) |
| `RETURN_WINDOW_DAYS` | days after delivery a buyer can request a return (default 7) |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_SECURE` / `MAIL_USER` / `MAIL_PASS` / `MAIL_FROM` | SMTP settings (optional — email is best-effort) |

Every variable is checked at startup; a missing or malformed value stops the app with a list of what is wrong.

Email is optional: if the mail variables are unset or invalid, the app logs a warning and keeps working. To read verification and reset emails locally without a real inbox, run Mailpit (`docker compose up -d mailpit` from the repository root) and set `MAIL_HOST=localhost`, `MAIL_PORT=1025`, any `MAIL_USER`/`MAIL_PASS`; the inbox is at http://localhost:8025.

## 4. Run

```bash
npm run start:dev
```

The API listens on `http://localhost:3000`. On startup it applies any pending database migrations, so an empty database gets the full schema on the first run.

### Database migrations

The schema is defined by the migrations in `src/database/migrations`, not by TypeORM `synchronize`. Indexes, unique constraints and `CHECK` constraints (non-negative stock and prices, ratings 1–5, one shop per seller, one return and one review per order, one cart line per product) live in the database itself.

| Command | What it does |
|---|---|
| `npm run migration:run` | apply pending migrations |
| `npm run migration:revert` | undo the last migration |
| `npm run migration:show` | list migrations and whether they have run |
| `npm run migration:generate -- src/database/migrations/AddSomething` | after changing an entity, generate a migration from the difference |
| `npm run migration:check` | fail if the entities and the database schema have drifted apart |

### Reset the database

| Command | What it does |
|---|---|
| `npm run db:fresh` | drop every table and rebuild the empty schema |
| `npm run db:reset` | `db:fresh`, then load the demo data |

Both delete all data in the database named by `DATABASE_URL`.

## 5. Seed demo data

```bash
npm run seed
```

Fills the database so every screen has something to show:

- **Six shops and about fifty products** in eight categories (with subcategories), each with a photo, description, era, materials and dimensions. Some are sold out, one was hidden after a report and one was deleted by its seller.
- **Orders in every status**: awaiting payment, pending (one already paid online and waiting for the seller to confirm), confirmed, shipped, delivered (cash collected or paid online, with commission booked) and cancelled by the buyer or the seller, plus an open return.
- **Reviews** behind each shop's rating, **comment threads** with seller replies, **chats** between buyers and shops, two **support tickets**, **offers** (pending, accepted, rejected), wishlists, an open and two resolved **reports**, a pending and a rejected shop application, a suspended user and some unread notifications.

Every account uses the password `Password123` and is already email-verified:

| Who | Email |
|---|---|
| Admins | `admin@antiqo.test`, `support@antiqo.test` |
| Sellers | `seller@antiqo.test` (Sophie Vintage, furniture), `rafiq@` (clocks and curios), `ayesha@` (lighting), `tanvir@` (ceramics), `maliha@` (glass and jewellery), `farhana@` (textiles) |
| Buyers | `buyer@antiqo.test` (Ben), `nusrat@`, `arif@`, `sadia@`, `imran@`, `lena@` |

All addresses end in `@antiqo.test`. The seed is safe to re-run (it does nothing if the admin already exists).

`SEED_PROFILE=minimal npm run seed` loads only the three original logins, one shop, two products and one delivered order, which is handy for tests.

The product photos are public-domain (CC0) pictures of museum pieces from the Cleveland Museum of Art's Open Access collection, kept in `seed-assets/products/`; see [`seed-assets/CREDITS.md`](seed-assets/CREDITS.md). The listings built on them are made up.

## Create the first admin

Admins cannot sign up through the API. Create the first one from the command line:

```bash
npm run create-admin -- --email you@example.com --name "Your Name"
```

It asks for the password (or reads `ADMIN_PASSWORD`), applies the same strong-password rule as the API, and creates a verified admin. If the email already belongs to an account, that account is promoted to admin instead. Inside Docker use `docker compose exec -e ADMIN_PASSWORD=... api npm run create-admin:prod -- --email ...`.

## API docs

Swagger UI: **http://localhost:3000/api/docs**

1. `POST /v1/auth/login` with a seeded account to get an `accessToken` and a `refreshToken`.
2. Click **Authorize**, paste the access token, and call any protected endpoint.

The raw OpenAPI document is at `/api/docs-json`, for generating a client.

## API contract

- **Versioning:** every route is under `/v1` (`GET /v1/products`), except `GET /` and `GET /health`. The paths in the rest of this README leave the prefix out. The Socket.IO namespaces (`/chat`, `/notifications`) are not versioned.
- **Envelope:** every success body is `{ "success": true, "message": "OK", "data": <payload>, "meta": null }`.
- **Response fields:** each route answers through a response class (`*-responses.dto.ts`) that lists the fields clients get, so internal columns (search vectors, gateway payloads, soft-delete markers, password hashes) never leak, and a buyer never sees the commission on their order. Swagger shows each class.
- **Lists:** `page`, `limit` (up to 50) and `sort` (`newest`, the default, or `oldest`) on every list; review queues (pending shops, open reports) default to oldest first. The page is in `data` and `{ total, page, limit }` in `meta`. Product search has its own `sort` (relevance, price, rating).
- **Feeds:** chat messages and product questions page by cursor instead, so new rows don't shift the pages: `limit` and `before`, where `before` is the `meta.nextBefore` of the previous page (`null` at the end).
- **Errors:** `{ "success": false, "statusCode": 409, "code": "STOCK_INSUFFICIENT", "message": "...", "path": "/v1/cart", "requestId": "...", "timestamp": "..." }`. `code` is stable and meant for programs; `message` is for people and may change. Validation failures are `VALIDATION_FAILED` with the problems by field in `errors: [{ field, messages }]` (`items.0.quantity` for nested fields). The codes are listed in `src/common/errors/error-codes.ts` and in the Swagger description. Socket acknowledgements use the same codes.
- **Request ids:** every response has an `X-Request-Id` header (a caller's own id is reused if it is sane). The same id is in error bodies, on every log line for that request, in the audit log, and on the background jobs the request queued.
- **Logs:** one line per request (`GET /v1/products 200 14ms`) plus whatever the services log. Lines written for a request name it, and the user once the token is checked: `[req <id>] [user 7]` as text, `"requestId"` and `"userId"` as JSON. `LOG_FORMAT=json` writes one JSON object per line for a log collector; it is the default when `NODE_ENV=production`, text otherwise. Passwords, tokens, keys and the gateway's store password are replaced with `[redacted]` wherever they appear, and errors are logged as message and stack only, so a database error's parameters never reach the logs.

Health checks need no token and are not under `/v1`:

- **`GET /health/ready`** (also `GET /health`): readiness, whether to send this instance traffic. Returns `{ status, database, queue, uptime, timestamp }`. `status` is `ok`, or `degraded` when Redis is unreachable (the API still answers, but emails and payment expiry wait). It answers `503` with `DATABASE_DOWN` without the database, and with `SHUTTING_DOWN` from the moment the app receives `SIGTERM` until it stops, so a load balancer stops sending requests while jobs and requests in flight finish.
- **`GET /health/live`**: liveness, `{ status: 'ok', uptime, timestamp }` while the process answers. It checks nothing else, so a database outage never gets a healthy process restarted.

## Roles

- **buyer** — browse, cart, checkout, offers, wishlist, reviews, returns
- **seller** — owns an approved shop; manages products and fulfils orders
- **admin** — approves shops, moderates listings/reviews/reports, sets the delivery fee, inspects returns and records refunds

A new account starts as a buyer; applying for a shop and being approved by an admin promotes it to seller.

## Security

- **Sessions:** login and register return a 15-minute access token and a refresh token. `POST /auth/refresh` swaps the refresh token for a new pair; each refresh token works once, and presenting an already-used one revokes every token from that login (a stolen token is useless once either side refreshes). `POST /auth/logout` ends one session, `POST /auth/logout-all` ends all of them.
- **Revocation:** access tokens carry a token version. Changing the password (`PATCH /users/me/password`), resetting it, being suspended, or logging out everywhere bumps the version, so older tokens stop working at once.
- **One-time tokens:** password-reset, email-verification and refresh tokens are stored only as SHA-256 hashes, are single use, and requesting a new one cancels the old one.
- **Account rules:** emails are case-insensitive, suspended accounts cannot log in, and checkout or applying for a shop needs a verified email.
- **Rate limits:** 120 requests a minute per client in general and 10 a minute on login, register, refresh and the password/verification routes. Posting comments and calling the AI features also have their own per-minute limits, and chat messages are limited per user across sockets and REST. Over the limit the API answers `429` (with a `Retry-After` header on HTTP).
- **HTTP hardening:** helmet security headers, a CORS allow-list, and a 100 KB limit on JSON bodies.
- **Uploads:** product images must be JPEG, PNG or WebP up to 5 MB. The real type is checked by decoding the file, and every image is re-encoded to WebP (max 1600 px, plus a 400 px thumbnail) under a random name, which strips EXIF/GPS data, before it is stored (see [Product images](#product-images)). Up to 8 images per product; `PATCH /products/:id/images/order` sets their order and `DELETE /products/:id/images/:imageId` removes one.
- **Audit log:** every create, update and delete request is written to the `audit_logs` table with the actor, route, target id, status, request id and the request body (passwords and tokens masked). Admins read it at `GET /admin/audit-logs` (filters: `actorId`, `action`, `success`, `from`, `to`).

## Sign in with Google or GitHub

Besides email and password, people can sign up and sign in with Google or GitHub. Each provider is off until its client id and secret are set; `GET /auth/providers` says which are on.

1. **Set up the provider** (free):
   - Google: in [Google Cloud console](https://console.cloud.google.com/apis/credentials) create an *OAuth client ID* of type *Web application* with the redirect URI `http://localhost:3000/v1/auth/google/callback`, and set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. Add yourself as a test user on the consent screen while the app is in testing.
   - GitHub: under [Settings → Developer settings → OAuth Apps](https://github.com/settings/developers) create an app with the callback URL `http://localhost:3000/v1/auth/github/callback`, and set `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`.
   - On another host, use `<API_URL>/v1/auth/<provider>/callback`.
2. **Sign in:** open `GET /v1/auth/google` (or `/github`) in a browser. It redirects to the provider and back to the callback, which creates or links the account and hands over a **one-time code**: to `OAUTH_REDIRECT_URL?code=…&provider=…` when set (`?error=CODE` on failure), otherwise on a small page.
3. **Get tokens:** `POST /auth/oauth/exchange` with `{ "code" }` returns the same tokens as login. The code works once, for two minutes. Tokens never appear in a URL.

- **Which account:** a provider account already linked signs in to its Antiqo account. Otherwise the provider's email must be verified (for GitHub, the primary address), and an Antiqo account with that email is linked to it. If that account never verified its email, whoever set its password never proved they own the address, so the password is removed and its sessions end. With no matching account a new buyer account is created, with a verified email and no password.
- **CSRF:** the `state` sent to the provider is also kept in a short-lived httpOnly, SameSite=Lax cookie, and the callback only accepts the pair, once.
- **No password:** accounts made this way have none (`GET /auth/me` shows `hasPassword` and the linked `providers`). Password login, changing the password and deleting the account answer `PASSWORD_NOT_SET` until one is set with "forgot password".
- **Unlinking:** `DELETE /auth/providers/:provider` unlinks one, but not the last way in (`409 LAST_SIGN_IN_METHOD`). Deleting the account unlinks everything.

## Product images

Uploaded photos are checked and re-encoded to WebP on the server (see [Security](#security)), then stored by an `ImageStore`:

- **Cloudinary** when `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` are set (a free account is enough; the values are on the console dashboard). Each image is uploaded once to `<CLOUDINARY_FOLDER>/products/<uuid>`. Its `path` is the Cloudinary URL, and `thumbnailPath` is a Cloudinary transformation of it (400×400, cropped around the subject, in the best format the browser accepts). Removing a photo or a product deletes the image from Cloudinary and invalidates its cached copies.
- **Local disk** otherwise (tests, and running without an account): files go to `uploads/products` and are served at `/uploads/products/...`.

Clients should use `path` and `thumbnailPath` as given: they are either full URLs or paths on this API. If the storage service fails, the upload answers `502 IMAGE_UPLOAD_FAILED` and nothing is saved. The startup log says which store is in use.

## Online payment (SSLCommerz sandbox)

Cash on delivery stays the default. Online payment goes through the free **SSLCommerz sandbox**, so no real money moves. Register a sandbox store at https://developer.sslcommerz.com/registration/ and put its id and password in `.env`.

1. `POST /orders/checkout` with `{ "addressId": 1, "paymentMethod": "online" }`. The stock is reserved, the order is created as `awaiting_payment`, and the response carries `payment.gatewayUrl`, the SSLCommerz checkout page.
2. Open that URL in a browser and pay with a sandbox method (test card `4111 1111 1111 1111`, any future expiry, CVV `111`, or bKash/Nagad from the Mobile Banking tab, then **Success** on the test OTP page).
3. SSLCommerz sends the browser back to `POST /payments/sslcommerz/success`. The API never trusts that redirect: it calls the SSLCommerz **validation API** server-to-server and checks the transaction id, amount and currency before marking the order paid. Then the order becomes `pending` (waiting for the seller) with `paymentStatus: paid`, and the platform commission and seller earnings are recorded.

- **Didn't finish paying?** `POST /orders/:id/pay` opens a new checkout page for an unpaid order. Unpaid orders are cancelled after 30 minutes by a delayed job that runs at the deadline, and their stock released; before giving up it asks the gateway once more, in case the buyer paid but never came back.
- **Paid too late?** If money arrives for an order that already expired or was cancelled, it is refunded automatically.
- **Refunds:** cancelling or rejecting a paid order refunds it in full through the gateway; refunding an inspected return on an online order calls the SSLCommerz refund API; COD refunds are recorded as manual. Every refund is a row in `refunds`. A refund the gateway refuses is kept as `failed` and an admin can retry it with `POST /admin/refunds/:id/retry`.
- **No double orders:** `POST /orders/checkout` and `POST /orders/:id/pay` accept an `Idempotency-Key` header (any unique string). Repeating a request with the same key returns the first answer (marked `Idempotent-Replayed: true`) instead of creating a second order; reusing a key for a different request is refused with `422`.
- **IPN (optional):** the gateway can also notify `POST /payments/sslcommerz/ipn` server-to-server. That needs a public URL, so for a local demo run a tunnel (`cloudflared tunnel --url http://localhost:3000`) and set `PAYMENT_IPN_URL` to `<tunnel>/v1/payments/sslcommerz/ipn`. Repeated notifications change nothing.
- **Admin views:** `GET /admin/payments` and `GET /admin/refunds` (filters `status`, `orderId`).
- Sellers only see an online order once it is paid.

## Realtime chat and support tickets

Buyers can message a shop, and buyers or sellers can open a support ticket with the admin team. Both kinds of chat use one engine with REST endpoints for history plus a Socket.IO namespace `/chat` for live messages, typing, read receipts and presence. The socket events are described in [docs/realtime.md](../docs/realtime.md).

- **Shop chat:** `POST /conversations` with `{ productId }`, `{ orderId }` or `{ shopId }` (and an optional first `message`) starts the chat, or reuses it. There is one chat per buyer, shop and product, plus one general chat per shop. Only the buyer and the shop's seller can see it.
- **Support:** `POST /support/tickets` with `{ subject, message, orderId? }`. Every admin is notified. The first admin to reply takes the ticket. Admins work from `GET /admin/support?status=&assigned=me|none|any` and use `PATCH /admin/support/:id/assign` and `PATCH /admin/support/:id/status` (`open` / `pending` / `closed`). A closed ticket is read-only until its owner calls `PATCH /support/tickets/:id/reopen`.
- **Reading:** `GET /conversations` lists your chats with the last message and unread count. `GET /conversations/:id/messages?before=&limit=` pages back through history by cursor (`meta.nextBefore`). `PATCH /conversations/:id/read` marks the chat read. `POST /conversations/:id/messages` sends without a socket.
- **Rules:** plain text up to 2,000 characters (tags stripped), 20 messages a minute per user, and anyone outside the conversation gets `404`.

## Product questions and comments

- `GET /products/:id/comments` is public: questions newest first, each with its replies, paged by cursor (`before`, `limit`).
- `POST /products/:id/comments` with `{ body, parentId? }` needs a login and a verified email. There is one level of replies. The product's seller is notified of new questions, and the asker is notified of replies. Replies from the seller carry `author.isSeller: true`.
- `PATCH /comments/:id` lets the author edit within 15 minutes. `DELETE /comments/:id` (author or admin) is a soft delete: a deleted question that has replies stays as "removed" so the thread still makes sense.
- `PATCH /comments/:id/hide` and `/unhide` can be used by an admin or the product's seller. `POST /comments/:id/report` files a report that admins handle in `GET /admin/reports`.

## Notifications

In-app notifications for new orders, payments, order status changes, offers, returns, chat messages, support tickets and comments. `GET /notifications?unread=true` lists them, `GET /notifications/unread-count` gives the count, and `PATCH /notifications/:id/read` and `PATCH /notifications/read-all` mark them read. Connected clients get them live on the Socket.IO namespace `/notifications` ([docs/realtime.md](../docs/realtime.md)).

## AI shopping assistant (Gemini)

A chat assistant, powered by Google Gemini, that answers questions about the catalogue, the signed-in user's own orders and the store policies.

- **Turning it on:** create an API key in [Google AI Studio](https://aistudio.google.com/apikey) (the free tier is enough) and set `GEMINI_API_KEY`. A Gemini app subscription does not include API access. Without a key, `GET /assistant/status` reports `enabled: false` and the AI endpoints answer `503` "turned off". The rest of the app is unaffected.
- **Asking:** `POST /assistant/chat` with `{ message, conversationId? }` returns the answer. `POST /assistant/chat/stream` returns the same answer as server-sent events (`start`, `tool`, `delta`, `done`, and `error` with `{ statusCode, code, message }`). Chats are saved, and `GET`/`DELETE /assistant/conversations/:id` read or remove them.
- **How it works:** Gemini function calling. `search_products` uses the same catalogue search as `GET /products`. The API sends the conversation and a list of read-only tools: `search_products`, `get_product`, `compare_products`, `list_my_orders`, `get_order_status` and `get_policies`. When the model asks for a tool, the API checks the arguments, runs the tool and sends the result back, for at most 4 rounds and 6 tool calls per answer. The model sits behind an `AiProvider` interface (`ai/providers`), so another vendor would be one new class.
- **Guardrails:** the tools only read. Order tools use the user id from the token, never one from the model, so another user's order looks like a missing one. A system prompt keeps the assistant on Antiqo topics. Each user gets 50 AI requests per 24 hours (`AI_DAILY_LIMIT`). When Gemini is rate limited, the API answers "busy, try again shortly" with `503`, and failed requests do not count against the limit.
- **Listing helper for sellers:** `POST /seller/products/ai-draft` with `{ title, condition, notes? }` returns a suggested title, description, tags, era, materials and category (or none when no category fits). Gemini returns JSON that must match a schema, and the API checks it again before returning it.

## Products, search and categories

- **Product details:** besides title, price, stock and condition, a product has `description`, `era` (free text such as "1960s"), `year`, `materials` (a list, stored lowercase), `dimensions` and `authenticity` notes. Send `null` in `PATCH /products/:id` to clear one.
- **Photos:** each upload goes to the end of the list. `PATCH /products/:id/images/order` with `{ imageIds }` (every photo, once) sets the order; the first one is the primary photo.
- **Product page:** `GET /products/:id` returns the details, every photo in order, `primaryImage`, the category with its parent, and the shop with its rating. Hidden products, and products from shops that are not approved or whose seller is suspended, are `404` to the public. Sellers see all of their own products, hidden ones too, at `GET /seller/products?status=`.
- **Search:** `GET /products?search=` uses PostgreSQL full-text search over the title, description, era and materials (so "lamps" finds "lamp"), plus trigram matching on the title so a typo like "brss lamp" still finds brass lamps. Exact matches rank first. Filters: `categoryId` or `category` (a slug; a parent category includes its subcategories), `shopId`, `condition` (one or several, comma separated), `minPrice`, `maxPrice`, `inStock=true`. `sort` is `relevance` (the default when searching), `newest` (otherwise), `price_asc`, `price_desc` or `rating`. `page` and `limit` (up to 50) page the results. Each result has its primary photo, shop rating and category.
- **Categories:** two levels. `GET /categories` returns the tree with product counts; `GET /categories/:idOrSlug` returns one with its parent and subcategories. Admins create them with `{ name, slug?, parentId? }` (the slug is made from the name when left out). A category with products or subcategories cannot be deleted (`409`), and neither can one still linked to deleted products kept for order history (rename it instead).
- **Shop ratings:** `ratingAverage` (one decimal, `null` before the first review) and `ratingCount` on every shop, counted from visible reviews and updated when a review is posted, hidden or restored. `GET /shops/:id` returns the shop, its rating and its products.

## Admin panel and reports

- **Dashboard:** `GET /admin/dashboard` returns user, shop, product and order counts (orders by status), sales (delivered order value, commission earned, money collected online) and what needs attention (pending shops, open reports, open support tickets, returns to inspect, failed refunds).
- **Lists:** `GET /admin/users` (`q` name or email, `role`, `status`), `GET /admin/shops` (`q`, `status`; `?status=pending` is the application queue, oldest first), `GET /admin/orders` (`status`, `paymentStatus`, `shopId`, `buyerId`) and `GET /admin/products` (`q`, `status`, `shopId`, `categoryId`; hidden products included, with open report counts). Deleted users, closed shops and deleted products are left out unless you add `deleted=true`, which lists only them. All take `page` and `limit`. Payments and refunds are at `GET /admin/payments` and `GET /admin/refunds`.
- **Reports:** anyone signed in can report a listing (`POST /reports` with `{ productId, reason }`) or a comment (`POST /comments/:id/report`), once per item while the report is open. Admins are notified and work from `GET /admin/reports?status=&type=product|comment&productId=`, open reports oldest first. `PATCH /admin/reports/:id/resolve` with `{ outcome, note? }` decides:
  - `dismissed`: nothing changes.
  - `content_hidden`: the listing (or comment) is hidden and its seller (or author) is told why.
  - `user_suspended`: it is hidden and the seller (or author) is suspended and signed out everywhere. Admin accounts cannot be suspended this way.

  Every open report about the same item is closed with the same outcome, in one transaction, and each reporter is notified.

## Deleting accounts, shops and products

Nothing that order history points at is ever removed. Users, shops and products are **soft-deleted** (a `deletedAt` timestamp), and every foreign key has an explicit delete rule: `RESTRICT` where history points at them (orders, order items, reviews, messages, comments, offers, reports) so a raw `DELETE` fails, and `CASCADE` for rows that only belong to their parent (tokens, addresses, cart, wishlist, order items, returns).

- **Delete a product:** `DELETE /products/:id` (the seller). Refused (`409`) while the product is in an order that is not delivered or cancelled. Otherwise it is hidden for good, taken out of every cart and wishlist, and any offer on it that was not yet used expires. Its photos stay, because past orders still show them.
- **Close a shop:** `DELETE /shops/me` (the seller). Refused (`409`) while the shop has orders in progress or open returns. Otherwise every product is deleted as above and the shop disappears from the catalogue; nobody can start a chat with it or message it, but old messages and orders stay. `POST /shops/apply` reopens it for review.
- **Delete an account:** `DELETE /users/me` with `{ password }`. Refused (`409`) while the person has orders in progress or open returns, as a buyer or in their shop. Otherwise, in one transaction: their shop closes, their addresses, cart, wishlist, notifications, assistant chats and tokens are deleted, open offers expire, the name becomes "Deleted user" and the email is replaced, and every session ends. Orders, reviews, comments and messages stay. The email can be used to register again. Admin accounts cannot be deleted this way.

## Background jobs

Slow or timed work runs outside the request, on **BullMQ** queues in Redis (`src/queue/`):

- **Emails** (`mail` queue). A request only stores the job; a worker renders and sends it, five at a time. If the mail server is down, the job is retried 5 times over about 5 minutes and each failure is logged. A sent email is removed from Redis at once, since it may carry a reset token; one that keeps failing is kept for a day. If Redis itself is down the request still succeeds and the lost email is logged.
- **Unpaid-order expiry** (`payments` queue). Each online order gets a delayed job for its payment deadline. If the gateway cannot be asked whether the order was paid, the job tries again every 5 minutes, and after an hour the order is expired anyway.

Timed jobs (`@nestjs/schedule`):

| Job | When | What |
|---|---|---|
| `expire-unpaid-orders` | every 5 minutes | a safety net for unpaid orders whose delayed job was lost (Redis emptied, or orders made before the queue existed) |
| `expire-offers` | every 10 minutes | accepted offers not ordered within 48 hours expire and the buyer is told (lists of offers also expire them as they load) |
| `purge-expired-tokens` | 3 am daily | deletes password reset, email verification and refresh tokens more than a day past expiry |
| `purge-idempotency-keys` | hourly | deletes stored `Idempotency-Key` answers older than a day |

A slow run never overlaps the next one. Notifications are not queued: they are one database row and a socket push, so they stay in the request.

**Stopping cleanly.** On `SIGTERM` or `SIGINT` the API stops the timed jobs and the queue workers and waits for the ones running to finish. It closes the sockets and the HTTP server, answering requests already in flight, then closes Redis and the database. If that takes more than 15 seconds it exits anyway (exit code 1). That limit is what ends the process when Redis is unreachable at the time, because BullMQ cannot close its workers without Redis; no job is lost, since none can run while Redis is down. A job that never started stays in Redis and runs after the next start.

## Key flows

- **Email verification:** `POST /users/me/email/verify-request` emails a link → `POST /users/email/verify` with the token from it.
- **Seller onboarding:** verify email → `POST /shops/apply` → admin `PATCH /shops/:id/approve` (promotes the owner to seller) → the seller can create products straight away (roles are read fresh on every request).
- **Checkout (transactional):** `POST /orders/checkout` builds the order from the cart inside a `QueryRunner` transaction, locks each product row, decrements stock, and rolls the whole thing back with `409` if any item is short — no order, no stock change.
- **Order lifecycle:** online orders start as `awaiting_payment`; then `pending` → `confirm` → `ship` → `deliver`, plus `record-cod` for cash orders. Every allowed status change is defined in one place (`orders/order-state.ts`).
- **Returns:** buyer `POST /returns` on a delivered order → admin `inspect` → admin `refund` (requires COD collected + inspection); a resale-fit return restocks once.

## Minimum requirements (how to verify)

| Requirement | Try |
|---|---|
| CRUD | `GET /products`, `POST/PATCH/DELETE /products` (seller) |
| Transaction + rollback | add more than stock to cart, `POST /orders/checkout` → `409`, stock unchanged |
| JWT 401/403 | call a protected route with no token (401); call a seller/admin route as a buyer (403) |
| DTO validation 400 | `POST /auth/register {}` → 400 |
| Exceptions 404/409 | `GET /products/999999` → 404; apply for a second shop → 409 |

## Scripts

| Command | What it does |
|---|---|
| `npm run start:dev` | run in watch mode |
| `npm run build` | compile to `dist/` |
| `npm run start:prod` | run the compiled build |
| `npm run seed` | apply migrations, then load demo data (`SEED_PROFILE=minimal` for the small set) |
| `npm run create-admin -- --email ...` | create the first admin, or promote an existing account |
| `npm run migration:run` / `migration:revert` | apply or undo migrations |
| `npm run db:reset` | rebuild the database and load demo data (deletes all data) |
| `npm run lint` | lint and autofix |
| `npm run lint:check` | lint without changing files; fails on any error or warning (used by CI) |
| `npm run typecheck` | TypeScript type-check without building |
| `npm test` | unit tests |
| `npm run test:e2e` | end-to-end tests; needs PostgreSQL and Redis (see [Tests](#tests)) |

Jest runs with Node's `--experimental-vm-modules` flag because several `@nestjs/*` packages ship as ES modules only; the scripts already pass it.

## Tests

**Unit tests** (`src/**/*.spec.ts`) check each service's business rules with the database mocked: stock, offers, returns, refunds, permissions, chat membership and so on. They need nothing running.

**End-to-end tests** (`test/*.e2e-spec.ts`) start the real app and drive it over HTTP and Socket.IO. They need:

- **PostgreSQL**, reached through `DATABASE_URL`, with a user allowed to create databases. The tests never touch the database named in the URL. Each run migrates a fresh template database (`antiqo_e2e_<run>_template`), every test file works on its own copy, and all of them are dropped at the end. Copies left by a run that was killed are dropped a day later.
- **Redis**, at `REDIS_URL`. Each test file gets its own queue prefix, and its keys are deleted with its database.

Only `DATABASE_URL` and `REDIS_URL` are read from `.env`; everything else is fixed in `test/support/setup-env.ts`, so your own settings never change the results. Mail, the payment gateway and the AI provider are replaced by fakes (`test/support/`), so no email is sent and no outside service is called. Payment expiry runs through the real delayed queue job.

| Suite | What it covers |
|---|---|
| `marketplace` | register, apply for a shop, approval, listing, cart, checkout, payment (online and cash), delivery, return and refund |
| `access` | every route's 401 and 403, checked against the roles in the API docs; 404s; other users' things stay hidden |
| `conflicts` | every 409, and that only products on sale can be bought |
| `payments` | gateway validation, tampered redirects, repeated IPNs, expiry, refunds and retries |
| `realtime` | two people chatting, outsiders refused, live notifications |
| `assistant` | the shopping assistant's tools, driven by a scripted AI |
| `concurrency` | two buyers racing for the last unit, repeated requests, two admins refunding at once |

Set `E2E_LOGS=1` to see the app's logs while the tests run.

## Docker and CI

- `Dockerfile` builds a production image in stages: compile TypeScript, install production dependencies only, run as the unprivileged `node` user, with a `/health` check. `node` is the main process, so it receives `SIGTERM` and shuts down cleanly. Run the whole stack with `docker compose up --build` from the repository root (see the root README).
- `.github/workflows/ci.yml` runs on every push to `main` or `v2` and on pull requests: lint, type-check, unit tests, apply migrations to a real PostgreSQL and check the entities match them, end-to-end tests (with Redis alongside), build, and a Docker image build.

## Project layout

```
src/
  auth/ users/ addresses/        accounts & security
  shops/ products/ categories/   catalogue
  cart/ orders/ offers/          commerce
  payments/ idempotency/         online payment, refunds, idempotency keys
  chat/ comments/ notifications/ realtime/   chat & support, product Q&A, notifications, socket auth
  ai/                            Gemini assistant and listing helper
  wishlists/ reviews/ reports/ returns/   trust & post-sale
  mail/ settings/ audit/         admin & infrastructure
  queue/ scheduling/             job queues (BullMQ), timed jobs and their clean stop
  common/                        enums, guards, decorators, interceptors, filters, middleware
  database/                      data source, migrations, seed (demo/ holds the demo catalogue), create-admin
seed-assets/                     photos used by the demo seed, with CREDITS.md
```
