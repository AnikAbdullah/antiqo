# 0006. Background work runs on BullMQ and Redis

Status: accepted

## Context

Sending email inside a request made checkout slow and lost the email whenever the mail server failed. Unpaid orders must expire at their own deadline, not whenever a minute-by-minute sweep next ran. Cron jobs must not overlap or be cut off when the app stops.

## Decision

- **BullMQ on Redis**, with two queues:
  - `mail`: a request only stores the job. A worker sends it with retries and exponential backoff, and the job is removed once sent, because it may carry a reset token.
  - `payments`: each online order gets a **delayed job** at its payment deadline. If the gateway cannot be asked whether the buyer paid, the job retries, and after an hour it expires the order anyway.
- Scheduled work (sweeping unpaid orders, expiring offers, purging old tokens) uses Nest's scheduler and waits for the previous run to finish.
- On `SIGTERM` the app stops taking new jobs, lets running ones finish, answers requests in flight, then closes Redis and the database. Readiness reports `SHUTTING_DOWN` meanwhile.
- Jobs carry the request id of the request that queued them, so their log lines can be traced back.

## Consequences

- Requests no longer wait on SMTP. If Redis is down the request still succeeds, the lost email is logged, and health reports `degraded`.
- Redis becomes a dependency (it is in Docker Compose and CI).
- A five-minute sweep stays as a safety net, in case a delayed job is lost.
