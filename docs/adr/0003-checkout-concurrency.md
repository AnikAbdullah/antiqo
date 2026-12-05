# 0003. Checkout locks rows and takes idempotency keys

Status: accepted

## Context

Antiques are often one of a kind: stock is 1. Two buyers pressing "buy" at the same moment must not both get the item. A buyer double-clicking, or a phone retrying on a bad network, must not create two orders. Sellers confirming and admins refunding can race in the same way.

## Decision

- Checkout runs in one transaction. Each product row is read with **`SELECT … FOR UPDATE`** (TypeORM `pessimistic_write`). Stock, the product's status and its shop's status are then checked, and stock is decremented before the lock is released. The shop is read separately, because `FOR UPDATE` cannot lock the nullable side of an outer join.
- Later status changes (a seller confirming, an admin refunding) also lock the order or return row first, then check the move against one state-machine helper. A second click or a second admin waits for the lock, then finds the work already done and is refused. The order moves once, and the refund is paid once.
- Checkout and payment creation accept an **`Idempotency-Key`** header (8–128 characters). The first request stores its response under `(user, key)`. A repeat with the same body gets the same response back. A repeat with a different body gets `422`, and one that arrives while the first is still running gets `409`. Keys are kept for a day.

## Consequences

- The concurrency test races three buyers for the last unit, five times: exactly one order each time, the others get `409 STOCK_INSUFFICIENT`.
- Row locks serialise buyers of the same product only; different products check out in parallel.
- Clients must send a fresh key per intended purchase; a reused key returns the old order instead of making a new one.
