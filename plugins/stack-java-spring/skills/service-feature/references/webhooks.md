# Webhooks and repeated requests

The parts that are the same in every backend. The stack's own file, `webhooks-stack.md`, has the code.
Sources, read on 2026-12-23: the Standard Webhooks specification, the IETF draft for the `Idempotency-Key` header (07),
OWASP's SSRF cheat sheet.

Networks repeat things: a client retries after a timeout, a provider sends an event again because the answer was slow.
Exactly-once delivery does not exist. What exists is an **effect** that happens once, because the record "I did this" and
the effect are in the same database transaction.

## 1. Decide first

| Question | Default |
| --- | --- |
| How is a repeat recognized? | By a key in a table with a unique constraint: the provider's event id, or the client's `Idempotency-Key` |
| How long are keys kept? | Longer than the longest retry: 30 days for provider events, 24 hours or more for client keys. Tell clients the number |
| Which requests need `Idempotency-Key`? | Every `POST` that creates something of value or costs money. `PUT` and `DELETE` are written so that a repeat changes nothing |
| Do we send webhooks? | Only when a customer needs them; then with the Standard Webhooks headers and signature |

## 2. The key and the effect in one transaction

1. Begin. Insert the key (`scope`, `key`, fingerprint of the request). A second request with the same key waits at this
   insert until the first one is finished.
2. The insert worked: do the work and store the answer with the key. Commit.
3. The key was there: return the stored answer and do nothing.
4. The work failed: roll back. The key is gone too, so a retry works.

- **A separate "have I seen this?" query is a race.** Two requests both read "no". Redis does not repair it: the process
  can die between the effect and the mark.
- `scope` holds the user (or the provider) and the operation. Without it one customer can read another's stored answer.
- Another request body with the same key is a client bug: answer 422. A missing key where one is required: 400.
- Store only answers that are final. A 5xx is never stored.
- The stored answer can hold personal data: same retention and access as the rest, and a job deletes old rows.

**Effects outside the database** (a payment, an e-mail) cannot be rolled back:
- Write what must happen to an outbox table in the same transaction. A worker does it, with retries.
- The worker passes its own fixed key to the other side (the payment provider's idempotency key). An e-mail may arrive
  twice in the worst case; accept that or choose a provider with keys.

## 3. Receiving webhooks

- Verify the signature over the **raw bytes** before parsing. Parsing and writing the JSON again changes them.
- Compare signatures in constant time. Accept several secrets during a change of secret.
- Refuse a timestamp more than 5 minutes away, before and after now. That limits replay; the key table stops the rest.
- Use the provider's own library when it has one (Stripe, GitHub's documented HMAC). Never skip the check "in development".
- The route is public for the session check and exempt from the CSRF check, and only that route. It has a body limit (for
  example 1 MB) and a rate limit.
- Store the event, answer 2xx within a second or two, and do slow work afterwards. A slow handler causes the repeats.
- Events arrive late and out of order. Do not derive the state from the order: fetch the current state from the provider,
  or compare a version, before writing.
- An unknown event type gets 2xx and a log line. A failure of ours gets 5xx, so that the provider sends it again.
- Reconcile once a day with the provider's list. A lost webhook is otherwise never noticed.

## 4. Sending webhooks

- Write the event to the outbox in the transaction that changes the data. A worker sends it.
- Headers `webhook-id` (the same in every retry), `webhook-timestamp`, `webhook-signature`; one secret per endpoint, shown
  once, stored encrypted.
- Retry with growing delays and some randomness over about three days, then disable the endpoint and tell the customer.
  Only 2xx is success. 410 disables it at once. A person can send a failed event again.
- Send ids and little data. The receiver fetches the rest with its own rights.
- **The address comes from a customer, so it can point at us** (SSRF): only `https`, no redirects, a timeout of about 10
  seconds. Check the address the connection really uses, not one looked up earlier: a name can change its answer between
  the two. Refuse private, loopback, link-local (cloud metadata) and other special ranges. Do not show the response body
  to the customer.

## 5. Tests the project keeps

- [ ] A valid signature passes; a changed body, a wrong secret, a missing header and an old or future timestamp get 401 and
      change nothing.
- [ ] Both secrets work during a change of secret.
- [ ] The same event twice has one effect. So do two at the same moment (run them in parallel against the real database).
- [ ] A failure in the middle leaves neither the effect nor the key; the next try works.
- [ ] The same `Idempotency-Key` returns the same answer; with another body 422; from another user it is a new request.
- [ ] An older event after a newer one does not roll the state back.
- [ ] Sending refuses `http:`, `127.0.0.1`, `169.254.169.254`, `[::1]`, `[::ffff:10.0.0.1]`, a name that resolves to a
      private address, and a redirect.
