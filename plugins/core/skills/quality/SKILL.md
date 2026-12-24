---
name: quality
description: Set limits for the code quality of changed lines - test coverage, copied blocks and function complexity - as a step of verify --full. Only code that a branch adds or changes counts. Use only when the user runs /core:quality or explicitly asks for quality limits, a coverage threshold or a duplication check.
disable-model-invocation: true
argument-hint: "[coverage 80] [duplication 12] [complexity]"
---

# Quality limits for changed code

An old project does not turn red: the check looks only at lines that the branch adds or changes. It is off until the user asks for it, because a limit nobody chose gets switched off.

## 1. Agree on the limits

Ask with one question which of the three the user wants, and say what each costs:

| Limit | Default | What it needs |
| --- | --- | --- |
| Duplication | a new block of 12 lines that exists elsewhere | nothing |
| Coverage | 80% of the changed lines, judged from 10 changed lines on | the test step writes a coverage report, which makes it a little slower |
| Complexity | the linter's own limit | a linter with a complexity rule that writes a report |

## 2. Install

1. Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`, show the plan and ask. The settings file is protected.
2. Run it without `--dry-run`. It writes `.github/scripts/quality-check.mjs`, adds the step `quality limits` at the end of `verify.full` and turns on the duplication limit. If the user did not want duplication, remove that part.

## 3. Reports for coverage and complexity

`references/reports.md` has the commands for Node, .NET and Java. Change the project's existing test step so that it also writes the report. Do not run the tests twice. Then add the part to `quality` in `.claude/ideal-agentic-env.json`:

```json
"quality": {
  "coverage": { "reports": ["coverage/lcov.info"], "minimum": 80, "ignoreBelow": 10 },
  "duplication": { "lines": 12 },
  "complexity": { "reports": ["reports/eslint.json"], "rules": ["complexity"] },
  "exclude": ["src/generated/**"],
  "accept": [{ "rule": "duplication", "path": "src/legacy/**", "reason": "replaced in Q2, issue 31" }]
}
```

Keep the report folders out of git. A report that is missing or older than the code is an error, so a skipped test run cannot pass.

## 4. Prove it

Run `node scripts/verify.mjs --full`. Then add an untested function of about 12 lines, run it again, see the step fail, and remove the function.

## 5. When it fails later

Write the test, or take out the copied block. Do not lower the limit, exclude a file or accept a finding without the user's yes. A test that calls the code and asserts nothing raises the number and proves nothing: say so in a review.

## Report

Which limits are on, the numbers of the current branch, and what the check does not see: it counts lines that ran, not whether the tests would notice a bug.
