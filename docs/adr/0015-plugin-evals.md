# ADR-0015: Plugin evals with `claude plugin eval`

- **Status:** Accepted
- **Date:** 2026-11-30
- **Implements:** the admission rule in [PLAN §5](../PLAN.md): no skill enters the marketplace without an eval

## Context

PLAN §5 has said from the start that a skill without an eval does not ship, but no plugin had one. There was no tool for it either. Since Claude Code 2.1.269, `claude plugin eval` runs a plugin against test cases in fresh, isolated `claude -p` sessions and grades each run. Some graders are deterministic and free (`tool_used`, `regex`, `file_exists`); others call a judge model (`llm`, `baseline`).

A skill fails in two ways that reviewers cannot see in a diff:
- its description does not match how people ask, so it never triggers. Most of our users ask in Turkish, and the descriptions are in English;
- it triggers for requests it is not meant for and adds a workflow nobody asked for.

## Decision

1. **Every plugin has a suite in `plugins/<name>/evals/`.**
   - For every model-invocable skill, a `<skill>-trigger` case: a realistic request, about half of them in Turkish, and a `tool_used` grader on `Skill` whose `input_match` names the skill.
   - One `off-topic` case per plugin: a near-miss question on the plugin's topic that needs no workflow, graded with `min: 0`, `max: 0`, `arm: both` on the plugin's skills.
   - Cases allow only `Read`, `Glob`, `Grep` and `Skill`, and stop after 4 turns: a trigger test needs no shell, and no shell means no OS sandbox is required.
   - A case whose request changes existing code gets a small codebase from a `scaffold_script` (`case.yaml`; `scripts/evals.mjs` passes `--scaffold`). In an empty folder Claude reasonably answers "add feature X" or "update the permissions" without a workflow, because there is nothing to change. Calibration showed this for `core:plan` (0 of 3 runs in an empty folder, 3 of 3 with the scaffold) and `governance:access-matrix` (1 of 3, then 3 of 3). The scaffold is one shared file, `shared/evals/scaffold-service.sh`, vendored with `npm run sync`.
2. **Cases load core too.** An eval session loads only the plugins a case lists, and since [ADR-0014](0014-engines-and-dependencies.md) a plugin whose dependency is missing does not load at all. The first full run showed this: every non-core trigger case failed because the plugin was never loaded. `claude plugin eval` only loads plugins under its containment root, so `scripts/evals.mjs` runs `claude plugin eval plugins --eval-dir <name>/evals`, and each case lists `plugins: ["../..", "../../../core"]` (core's own cases list `["../.."]`). This also makes the test realistic, because in a project core's skills compete for the same requests.
3. **The law layer is structural and free.** `npm run validate` (CI, every pull request) fails when a model-invocable skill of a released plugin has no case with a `tool_used` grader on `Skill` that matches it. A "never invoked" grader (`max: 0`) does not count. It also fails when a case does not list its plugin, or does not list core for a plugin that depends on core. Skeleton plugins (0.0.x) are exempt, as in the stack contract. The cloud plugin template ships trigger cases.
4. **Running the suites costs model calls, so it runs on demand.**
   - `npm run evals` (`scripts/evals.mjs`) runs every suite with one arm (`--ablation none`; trigger graders on `Skill` cannot score without the plugin), one run per case by default, and a spending ceiling split across plugins by case count. Its exit code is non-zero when a case is below the threshold.
   - The `evals` workflow runs the same on `workflow_dispatch` with the `ANTHROPIC_API_KEY` repository secret. It is not scheduled and not a required check.
   - Run the suites after changing a skill description, before a release, and after a model change.
5. **Judge graders are not used yet.** Trigger correctness is the failure we can measure cheaply. Output quality graders (`llm`) come later, per skill, when a skill's output has a rubric worth paying a judge for.

## Consequences

- A new skill needs an eval case in the same pull request, or CI is red.
- A full run is 48 agent runs. With one run per case it costs about $4.50 at list price. The last full run passed 47 of 48. The one failing case, `governance:access-matrix`, then passed 3 of 3 runs with the scaffold.
- One run per case catches a skill that never triggers. A flaky trigger needs `--runs 3`, which triples the cost.
- The eval files ship inside each installed plugin. They are small Markdown files and change no behavior.

## Amendment 2026-12-24: output cases (coverage plan, Q1)

A trigger case proves that a skill runs, not that its result is good.

1. **Every plugin has one output case** in `plugins/<name>/evals-output/<case>/`: a small codebase from a scaffold script, a request as a teammate would
   write it, and graders on the file that comes out. They look for what the plugin promises and an unguided answer often misses: a lock
   timeout, a legal basis left open, the other tenant's record.
2. **A folder of its own,** because one output case takes many turns and costs several times a trigger case. `npm run evals` does not touch
   it; `npm run evals -- --suite output --plugins <one> --max-cost-usd <n>` does. Output cases may write files and get no shell.
   `--keep` leaves the trace of each run, so a person can read the written files: the graders only look for patterns.
3. **Free graders only** (`regex`, `file_exists`). Point 5 of the decision stays: no judge model yet. A pattern measures whether a needed thing is
   there, not whether the text is well written.
4. **The graders are tested without a model** (`scripts/evals-output.test.mjs`): each case has an invented good and a bad answer, the good one must
   pass every grader and the bad one must fail the named ones. On the first run this found a grader that accepted a plain `<button>` as the
   project's `<Button>`.
5. **No case has been run yet.** Runs are billed and need the owner's yes, one plugin at a time. Until then the patterns may be too strict for a
   good answer nobody thought of: after a first run, read the files before you blame the skill.
