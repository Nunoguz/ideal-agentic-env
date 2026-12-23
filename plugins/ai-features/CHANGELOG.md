# Changelog — ai-features

## 0.2.0

- **New skill `ai-feature`:** from the decision whether a model is needed to a tested feature. Its TypeScript (gateway, budget, tools with approval, one provider adapter, masking) is tested
  in CI against a local server and PostgreSQL; the field names of three providers were checked on 2026-12-23; .NET, Java and Python are guidance.
- **New skill `ai-eval`** and the managed script `ai-eval.mjs`, a step of `verify.full`: a golden set per feature with attack cases, answered from recordings, so CI makes no billed call. It
  refuses every request without the register's output limit and model, whatever language sent it. A live run needs `--max-usd`, is refused in CI jobs that start by themselves, and Claude asks first.
- **After the update** run `/ai-features:setup`. `verify --full` then fails for a feature without a golden set: build one, or give the reason in the register: `"eval": { "none": "<reason>" }`.

## 0.1.0

First release, experimental ([ADR-0030](../../docs/adr/0030-ai-features-plugin.md)).

- The rule `ai-features.md` for code that calls a language model: limits, handling the answer, prompt injection, tools, personal data, tests.
- `ai-features.json`, a register of models, limits, budgets, personal data and tools that the product reads and CI checks.
- `ai-check` in `verify.fast`: incomplete limits, tools that write without approval, personal data for a provider the inventory does not name, provider calls outside
  one folder or without limits, answers that become code, HTML or SQL, provider keys in a browser or in an automatic CI job.
