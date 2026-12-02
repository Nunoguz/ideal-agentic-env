# Monetization

Not legal advice; price and consumer law differs by market (plan §3.4). Store rules re-checked on 2026-12-02.

## Paywall placement

- At value moments: a limit reached, an advanced feature tried, a result worth saving. A cold wall on first launch only
  for paid-only products.
- **Reverse trial:** start everyone on the full product for a set period, then drop to free unless they subscribe;
  state the end date from day one.
- **Hybrid credits:** a subscription plus usage credits for costly features (AI generation, exports), with the balance
  always visible.

## What the paywall shows (both stores require it)

- Apple: the subscription name and duration, what it includes, the full renewal price shown clearly and localized, the
  billed amount as the most prominent price, the trial length and the price after it, sign-in or restore, links to terms
  and privacy policy.
- Google Play: the offer terms, cost, billing frequency, how and when a trial converts, how to cancel, and an easy way to
  cancel online (Play's Subscription Center link).

## Tiers and framing

- Transparent tiers with the differences in plain words. Annual savings computed from the real monthly price.
- Rejected: fake "was" prices, fake countdowns or scarcity, decoy tiers framed as "manipulating perception", charm pricing
  presented as a growth lever, confirmshaming.
- An announced discount in the EU shows the lowest price of the previous 30 days.

## Regional pricing

Use the stores' price equalization and tiers as a start; adjust by purchasing power where the data supports it, and keep
a price table in configuration, never hard-coded in the client.

## Cancellation

Never harder than subscribing: at most one optional reason step and one offer (pause, lower tier, help), then cancel.
Store subscriptions are cancelled in the store; link to it. Rules are tightening (EU Digital Fairness Act proposal,
2026-11-11; UK subscription contract regulations; several US states): design for the strictest market you sell in.

## Analysis

Trial-to-paid, renewal by cohort and plan, refund rate, cancellation reasons classified, revenue per user. Test price and
packaging changes with the `experiment` skill.
