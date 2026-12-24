# ADR-0033: Quality limits apply to changed lines, with our own small check

- **Status:** Accepted (package Q2 of [the expansion plan](../plans/2026-12-expansion.md))
- **Date:** 2026-12-24
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0008](0008-managed-files-and-refresh.md)

## Context

The test skills say what to test, but nothing fails when new code comes without a test or as a copy. A limit for a whole project does
not help: an old project is red on the first day, so the limit is set low or switched off.

The plan assumed that the stacks already write coverage reports. They do not. Each test runner can, with other flags.

## Decision

1. **Only lines that the branch adds or changes count,** compared with the merge base (in CI with the pull request's base branch).
2. **Optional and off by default.** `/core:quality` asks which limits the project wants. `/core:init` and `/core:update` add none.
3. **We read reports, we do not run tests.** lcov, Cobertura and JaCoCo for coverage, ESLint JSON and SARIF for complexity. The project's
   own test step writes them. A missing report, or one older than the code, is an error.
4. **Coverage** is judged from 10 changed lines on, so a one-line fix cannot fail it. A new file that no test loads counts as uncovered.
5. **Duplication** is found by our own comparison of 12 normalized lines. It misses copies with renamed variables, and reports few
   false findings.
6. **Complexity** fails only when the change adds a branch inside the function that the linter reported.
7. **Exceptions** need a rule, a path and a reason in the protected settings file.

## Alternatives

- **SonarQube or a hosted service:** a server to run or a paid service. Not needed for three limits.
- **`diff-cover` and `jscpd`:** good tools, but a Python and an npm dependency in every project, .NET and Java projects included.
- **Mutation testing:** answers the better question, whether tests notice a bug, but takes minutes to hours. A project may add it.

## Consequences

- The number can be raised by tests that assert nothing. The skill says so, and a review has to look.
- `fixtures.yml` proves the check with Node's real report. Reports from .NET, JaCoCo and ESLint were tried once by hand on 2026-12-24.
