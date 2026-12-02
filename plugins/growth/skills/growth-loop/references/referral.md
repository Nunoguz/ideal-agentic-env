# Referral and invite loops

## Design

- **Moments:** invite at real collaboration or sharing moments (share a plan, invite to a game). Never a mandatory gate.
- **Double-sided rewards** only when both sides get value from the product itself (extra storage, a free month), never
  cash for installs. Disclose the reward terms.
- **Shared output** carries the invite: a recap or result that makes sense to a non-user, with a subtle "made with" link.

## Server-side mechanics

- **Codes:** random, unguessable referral codes (or signed tokens) bound to the referrer's account; no personal data in
  the link.
- **Attribution:** record the code at install or sign-up (deep link, or entered by hand); deferred deep linking only
  through a vendor recorded in the data inventory.
- **Qualification:** the reward is granted on the server after a qualifying action by the invitee (the first value
  moment, a verified email, a first payment), never at install.
- **Ledger:** an append-only, idempotent reward ledger keyed by (referrer, invitee, reward type); a retried request never
  grants twice.
- **Abuse limits:** no self-referral (same device, payment method or verified identity), a cap per referrer per period,
  holds on rewards until refund windows pass, and review of outliers.

## Maths

- **K-factor** = invitations sent per user × conversion rate of an invitation. K below 1 still lowers acquisition cost;
  it does not make the product grow on its own.
- **Cycle time:** how long from sign-up to the invitee's own invitations. Shorter cycles matter as much as K.
- Measure on cohorts, with guardrails: invitee retention compared with other users, refund and fraud rates.
