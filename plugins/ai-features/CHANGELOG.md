# Changelog — ai-features

## 0.1.0

First release, experimental ([ADR-0030](../../docs/adr/0030-ai-features-plugin.md)).

- The rule `ai-features.md` for code that calls a language model: limits, handling the answer, prompt injection, tools, personal data, tests.
- `ai-features.json`, a register of models, limits, budgets, personal data and tools that the product reads and CI checks.
- `ai-check` in `verify.fast`: incomplete limits, tools that write without approval, personal data for a provider the inventory does not name, provider calls outside
  one folder or without limits, answers that become code, HTML or SQL, provider keys in a browser or in an automatic CI job.
