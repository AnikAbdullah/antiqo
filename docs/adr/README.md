# Architecture decisions

Short records of the choices that shaped the backend: what was decided, why, and what it costs. Each one is a page; read them in any order.

| # | Decision |
|---|---|
| [0001](0001-sslcommerz-sandbox.md) | Online payment through the SSLCommerz sandbox, confirmed server-to-server |
| [0002](0002-money-in-paisa.md) | Money is calculated in whole paisa |
| [0003](0003-checkout-concurrency.md) | Checkout locks rows and takes idempotency keys |
| [0004](0004-socket-io-for-realtime.md) | Socket.IO for chat and notifications, SSE for the assistant |
| [0005](0005-ai-assistant-scope.md) | The AI assistant only reads, through tools the API controls |
| [0006](0006-jobs-on-bullmq.md) | Background work runs on BullMQ and Redis |
| [0007](0007-e2e-on-template-databases.md) | End-to-end tests copy a migrated template database |
| [0008](0008-social-sign-in.md) | Google and GitHub sign-in runs on the API and ends in a one-time code |

Format: context (the problem), decision, and consequences (good and bad). A record is not edited once accepted; a later one replaces it.
