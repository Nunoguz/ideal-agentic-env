# Billing on the server (stack-node)

Money and access are decided on the server, from verified provider events. Facts re-checked on 2026-12-02: Stripe may
deliver an event more than once and out of order; Google Play's real-time developer notifications only say that a
state changed; Apple sends App Store Server Notifications for subscription changes.

- **One entitlement state per user** is the single source of truth: `active`, `trial`, `grace`, `billing_retry`,
  `paused`, `cancelled` (active until the period ends), `refunded`, `expired`. Every feature check reads it; nothing
  else grants access.
- **Webhooks:** verify the signature on the raw request body before parsing (Stripe's `Stripe-Signature`, Paddle's and
  Lemon Squeezy's signature headers, Apple's signed JWS payloads, Play's authenticated Pub/Sub push). Reject unsigned or
  stale events.
- **Idempotent and order-safe:** record each processed event id (or Pub/Sub message id) and ignore repeats. Never infer
  order from arrival or `created`; fetch the current subscription state from the provider (for Play, the Developer API)
  and apply it, so a late event cannot roll the state back.
- **Reliable processing:** acknowledge fast (2xx), process from a queue with retries and a dead-letter path, and alert on
  the dead letters. Reconcile with the provider on a schedule to catch missed events.
- **The client never decides entitlement.** Store receipts, purchase tokens and checkout sessions are validated on the
  server; the app only displays the state the server returns.
- **Prices and plans come from configuration** or the provider's catalogue, never hard-coded in the client.
- **Audit log** every billing event and entitlement change (who, what, when, provider event id), without card data or
  full payment details. Card data never touches your servers: use the provider's hosted checkout or elements.
- **Refunds and disputes** move the entitlement too (`refunded`), and referral or promotional rewards tied to the
  purchase are reversed through the same idempotent ledger.
- **Tests:** replay recorded provider events (duplicates, out of order, a refund after renewal) against the handler and
  assert the final entitlement.
