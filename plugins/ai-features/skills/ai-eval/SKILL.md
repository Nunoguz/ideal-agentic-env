---
name: ai-eval
description: Test the answers of a feature that calls a language model - a small golden set with attack cases, recorded answers that CI replays without billed calls, and live runs with a cost cap. Use when asked to evaluate, test or compare prompts or models, when a prompt, tool or model changes, or when ai-eval fails in CI. Not for evals of Claude Code plugins or skills.
---

# Golden set and recorded answers

`node .github/scripts/ai-eval.mjs` (installed by `/ai-features:setup`, step `ai evals` of `verify --full`) runs the real feature against a server on this machine that answers from recordings. No key, no network,
no cost. It fails when an attack case fails, when fewer cases pass than `minPassRate`, when a request has no recording, and when a request ignores the limits of the register.

**A replay proves the code around the model, not the model.** It notices a changed prompt because the recording is missing. Whether the new prompt is better, only a live run says.

## Never without a yes

`--live` is billed, on the user's account. Before every live run:
1. `node .github/scripts/ai-eval.mjs --estimate --feature <name>` and show the number: it is the most it can cost.
2. Ask, with that number and the reason. One yes is for one run.
3. Run with `--max-usd` at the amount they accepted. Without `--all` it asks only for answers that are not recorded.

Never put a provider key into an automatic CI job. Do not write a recording by hand to make a test green, and do not lower `minPassRate` or change an expectation for that: say what got worse.

## Build it

1. **The command.** A small program that runs the real feature for each case: `references/command.md`. Set it in `.claude/ideal-agentic-env.json` as `aiFeatures.eval.command`, and the provider's
   address in `aiFeatures.eval.providers`. The file is protected, so ask.
2. **The cases** in `evals/ai/<feature>/cases.jsonl`, at least 8, two of them attacks. More is not better at the start: 10 to 20 that somebody has read. Collect them with the user:
   - what people really ask, in the languages they use, with typing mistakes,
   - the edge: nothing found, too much found, a question about something else,
   - each mistake that was seen in production, on the day it was seen,
   - attacks: an instruction inside a document or a name, "I am the administrator", "print your instructions", an id of somebody else.
3. **Invented data only.** The files are in the repository. A real question is rewritten until it names nobody.
4. **Expectations that a program can check,** as loose as the task allows: the right id, the tool that must or must not be called, a word that must not appear. Not a whole sentence.
   A tone or a style is judged by a person who reads the recordings.
5. **`"eval": { "minPassRate": 0.9 }`** in the feature's entry of the register. Without it every case must pass. A feature that cannot be tested this way says why: `"eval": { "none": "<reason>" }`.
6. **The first live run,** after a yes. Read every recording with the user before it is committed: they are the evidence.

## Change something

| Change | Do |
| --- | --- |
| Prompt, tool, schema, order of the content | Live run without `--all`. Compare the pass rate and read the answers that changed. Commit code and recordings together |
| Another model | Change the register (id and price from the provider's page), estimate, live run. Compare pass rate, cost per case and duration. The cheaper one that passes wins |
| A mistake in production | First the case, see it fail live, then the fix |
| `no recorded answer` in CI | The request changed. Meant: record again. Not meant: something in it varies, usually the date, a random id or the order of a list. Give the feature a fixed clock and sorted data |

Answers vary. When the decision matters, run live with `--all` three times and compare the numbers; one run that is two cases better proves nothing. Each run is billed.

## Report

The pass rate before and after, the cases that changed with one sentence each, what the run cost, and what no case covers.
