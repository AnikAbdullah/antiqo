# 0002. Money is calculated in whole paisa

Status: accepted

## Context

Prices like 1250.10 cannot be held exactly in a JavaScript number, and `Number(price) * quantity` drifts by fractions of a paisa. With commission, offers, delivery fees and partial refunds, those errors add up to totals that do not match the gateway's amounts. PostgreSQL `decimal` columns come back from the driver as strings, so careless code ends up mixing strings and floats.

## Decision

- Every calculation is done in **integer paisa** (1 taka = 100 paisa). `toPaisa()` converts a decimal string by splitting the digits, not by multiplying a float. `fromPaisa()` converts back for storage and responses.
- Prices and order totals are stored as `decimal(10,2)`, exact in the database and readable in SQL. Payment and refund rows store **`amountPaisa` and `refundedPaisa` as integers**. Database checks keep them positive and stop refunds from going over the payment.
- Commission is rounded once, per order, in paisa.

## Consequences

- Totals, refunds and gateway amounts agree to the paisa; the unit tests check the rounding cases.
- The API still shows amounts as decimal strings (`"1250.10"`), so clients never see paisa.
- Two representations exist (decimal columns and paisa integers), so new code must go through the helpers rather than doing arithmetic on the strings.
