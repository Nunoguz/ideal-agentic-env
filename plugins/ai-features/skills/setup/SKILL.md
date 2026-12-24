---
name: setup
description: Wire ai-features into the current project - the path-scoped rule for code that calls a language model, the ai-features.json register of models, limits, budgets and tools, and the ai-check and ai-eval verify steps. Add-only. Use only when the user runs /ai-features:setup or explicitly asks to set up the rules or checks for AI features.
disable-model-invocation: true
argument-hint: "[--refresh] [--adopt a,b]"
---

# Set up the rules and checks for AI features

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract. It never overwrites a file you own. Run `/core:init` first, and `/governance:setup` if the project has no data inventory.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`, passing on `--refresh` if the user gave it. Show the user every `create`, `merge`, `update` and `skip` line and the notes. Ask them to confirm.

## 2. Apply

Run the same command without `--dry-run`. It installs:
- the rule `.claude/rules/ai-features/ai-features.md`, loaded only with files in an `ai`, `llm` or `prompts` folder, files named after prompts, and the register,
- `ai-features.json`, the register, empty,
- `.github/scripts/ai-check.mjs` and an `ai features` step in `verify.fast`, so the Stop hook, the terminal and CI all run it,
- `.github/scripts/ai-eval.mjs` and an `ai evals` step in `verify.full`: the golden sets with recorded answers, without billed calls,
- a guard in `guardedCommands`: Claude asks before a live, billed eval run,
- `aiFeatures` in `.claude/ideal-agentic-env.json`: `register` (one path, or a list with one per service), `providerPaths` (the only place for provider code) `paths` (where answers are handled) and `eval` (`command`, `dir`, `providers`; the `ai-eval` skill fills in the command).

## 3. A project that already calls a model

1. Run `node .github/scripts/ai-check.mjs`. It searches the whole project, so expect findings.
2. Fill the register from the code: one entry per model and per feature. **Never write a model id or a price from memory.** Open the provider's pricing page, copy both, and set `source` and `checkedOn` to that page and today. If you cannot open it, ask the user for the numbers.
3. Ask the user for what the code does not say: the budget for a day and for a user, and which tools may act without approval. Propose numbers with the calculation behind them (calls per day × worst case).
4. Go through the findings with the user, most dangerous first: keys in a browser or in CI, tools that write, provider calls without limits. A key that was in a browser bundle or in the repository is public: it must be replaced, not only moved.
5. If the provider code lives in another folder, set `providerPaths` to it instead of moving files. The config is protected, so ask.
6. `verify --full` now asks for a golden set for each feature. Build it with the `ai-eval` skill, or write the user's reason into the register: `"eval": { "none": "<reason>" }`.
7. Accept a finding only with a reason that names what makes it safe: `ai-check: allow <rule> <reason>`, on the line or above it.

## 4. Report

Tell the user what is enforced now and what is not: `ai-check` matches text and does not follow data through functions. Name the entries whose personal data needs the DPO.

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It rewrites the rule file and updates `.github/scripts/ai-check.mjs` and `ai-eval.mjs` if nobody edited them (ADR-0008). A script that was edited by hand shows as `skip`:
1. Show the difference: `node "<this skill's directory>/scripts/setup.mjs" --target . --print <path>`.
2. Ask the user. Only on their yes, re-run with `--adopt <path>`.
