# Honest growth UX (growth)

Activation, retention, sharing and paywall flows must work for the user, not against them. Several of these are law in
some markets (dark patterns, fake reference prices, hard cancellation). No static check finds a dark pattern
reliably, so these are rules: the `growth-loop` skill and `design`'s `ui-verify` review them.

- **Onboarding:** route new users to the first value moment fast. Ask for information when it is needed, not upfront.
  Keep progress if they leave and come back.
- **Progress and goals:** progress bars show real work done; a pre-completed first step only when it really is done.
  Goals are chosen by the user and easy to change or turn off.
- **Streaks:** optional, timezone-correct, with a freeze or a way to recover. Never a pressure tool for purchases.
- **Rewards:** feedback tied to what the user did. No random rewards tied to money or designed to make people open the
  app again and again; paid randomness follows `stack-mobile`'s game rules.
- **Social comparison:** small, relevant, opt-in groups or percentiles from anonymised aggregates. Never expose another
  user's data.
- **Notifications:** asked for in context, with a preference centre (channel, topic, frequency, quiet hours) and
  frequency caps. Turning them off is as easy as turning them on.
- **Paywalls:** at value moments (a limit reached, an advanced feature tried), not a cold wall on first launch unless
  the product is paid-only. Price, billing period, trial length and end date, automatic renewal and how to cancel are
  visible before purchase; the amount billed is the most prominent price. No fake countdowns, fake scarcity, fake "was"
  prices or confirmshaming ("No thanks, I like paying more"). Annual savings are computed honestly.
- **Cancellation:** never harder than subscribing. At most one optional reason step and one offer (pause, lower tier,
  help), then cancel. Store subscriptions are cancelled in the store: link to Apple's subscription management
  (`showManageSubscriptions`) or Play's Subscription Center.
- **Sharing and recaps:** share cards and recaps show only what the user chose to share, with a preview; personal data
  is hidden by default. Shared output makes sense to someone who does not use the product, with a subtle "made with"
  link.
- **Invites:** at real collaboration moments (share a document, invite to a game). Never a mandatory invite gate;
  referral rewards are granted on the server after a qualifying action.
- **Measure honestly:** every loop has a guardrail metric (unsubscribes, refunds, complaints, uninstalls) next to the
  metric it is meant to move.
