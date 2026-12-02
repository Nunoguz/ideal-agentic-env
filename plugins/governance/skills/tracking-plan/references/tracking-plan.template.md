# Tracking plan

> Owner: <role or team> · Last reviewed: YYYY-MM-DD
> Maintained with the governance `tracking-plan` skill. Field names only; never real personal data.

## Conventions

- Event names: `object_action`, past tense, snake_case.
- Identity: pseudonymous `user_id` (and `account_id` for B2B); never email, name or phone.
- Consent: events marked "consent" fire only after the user agreed.
- Vendor: <tool or "own pipeline">, retention <period>, IP handling <truncated or dropped>.

## Events

| Event | When it fires | Where | Properties (name: type, values) | Personal data | Consent | Purpose |
| --- | --- | --- | --- | --- | --- | --- |
| `signup_completed` | the account is created | server | `method`: enum(email, apple, google) | no | no | activation funnel |
| `game_finished` | a game reaches a terminal state | server | `mode`: enum(solo, online), `duration_s`: int, `result`: enum(win, loss, draw) | no | yes | retention |

## Personal data properties

| Event | Property | Purpose | Legal basis (to confirm) | Retention | Inventory row |
| --- | --- | --- | --- | --- | --- |
| <none yet> | | | | | |
