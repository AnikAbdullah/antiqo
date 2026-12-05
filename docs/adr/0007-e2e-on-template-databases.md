# 0007. End-to-end tests copy a migrated template database

Status: accepted

## Context

The end-to-end tests drive the real app over HTTP and Socket.IO against PostgreSQL and Redis. They must not touch a developer's data and must not depend on each other. They also need to be fast enough to run on every push. Testcontainers would start a fresh PostgreSQL per run, but it needs Docker on every machine and takes seconds to start.

## Decision

- Use the PostgreSQL server in `DATABASE_URL`. Each run creates `antiqo_e2e_<run>_template` and applies the **real migrations** to it.
- Every test file gets its own `CREATE DATABASE … TEMPLATE …` copy, which takes a fraction of a second, and its own Redis key prefix for the queues. Both are dropped when the file finishes. Copies left by a killed run are dropped a day later, and their Redis keys at the end of the next run.
- The app runs with `NODE_ENV=test`, which skips `.env`. Mail, the payment gateway and the AI provider are replaced with fakes. Delayed jobs still run for real.

## Consequences

- The 8 suites run in about five seconds and can run in parallel, because no two files share data.
- The tests also check the migrations, since every run builds its schema from them.
- The database user must be allowed to create databases. That is true for the CI service container and a local superuser, but not for a locked-down shared server.
