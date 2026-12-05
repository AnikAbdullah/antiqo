# 0001. Online payment through the SSLCommerz sandbox, confirmed server-to-server

Status: accepted

## Context

Antiqo sells in Bangladeshi taka, and buyers there pay with cards, bKash and Nagad. Stripe does not take merchants in Bangladesh. The project runs on a laptop for a demo, so no real money may move and there is no public URL for webhooks. Cash on delivery is still how many buyers prefer to pay.

## Decision

- Use **SSLCommerz**, the common Bangladeshi gateway, in its free **sandbox**. It offers test cards and bKash and Nagad test accounts. Cash on delivery stays.
- Checkout reserves stock and creates the order as awaiting payment, then sends the buyer to the SSLCommerz hosted page. The API never sees card details.
- The browser comes back to our success, fail or cancel URL. **That redirect is never trusted.** On success the API calls the SSLCommerz Validation API itself. It checks the transaction id, amount and currency against our payment row before marking the order paid. This outgoing call works from `localhost`, so the whole flow runs locally.
- The gateway's IPN (server-to-server notification) is optional, through a tunnel. It is handled the same way, and a repeated one changes nothing.
- The gateway sits behind a `PaymentProvider` interface. A second gateway (bKash direct, Stripe elsewhere) would be one new class.

## Consequences

- A forged or replayed redirect cannot mark an order paid; the tests try both.
- Unpaid orders hold stock until they expire (30 minutes by default), and then a delayed job releases it ([0006](0006-jobs-on-bullmq.md)).
- A payment that lands after its order expired is refunded automatically, because there is no stock left to give.
- Sandbox only: going live would mean a merchant account and the live credentials (`SSLCOMMERZ_SANDBOX=false`). Payouts to sellers are not built; the platform collects and records commission.
