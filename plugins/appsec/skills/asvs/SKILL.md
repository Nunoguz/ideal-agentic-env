---
name: asvs
description: Check an application against OWASP ASVS 5.0 and keep a record in which every "met" names the code or test that proves it, with a summary per OWASP Top 10 and API Top 10 risk. Use when asked for an OWASP or ASVS audit, a security requirements list, a self-assessment before a penetration test or a customer's security questionnaire, or to continue docs/security/asvs.md ("OWASP denetimi", "ASVS kontrolü").
argument-hint: "[level 1|2|3 | chapter such as V8 | summary]"
---

# Security requirements with evidence

The record is `docs/security/asvs.md`. It is the team's own check. Never write that the application is compliant, certified or secure, and never set `met` because the code "looks right".

`<asvs>` below is `node "<this skill's directory>/scripts/asvs.mjs"`.

## 1. Start or continue

- **No record:** ask for the level. Level 1 is the least for any application. Level 2 fits most, and any application with personal data, payments or several customers. Level 3 is for the highest risk. Propose one with the reason, then run `<asvs> start --level <n>`. It fetches the official list from OWASP's repository on GitHub and refuses a changed one. Without network access, the user can save the file from the ASVS 5.0.0 release and you pass it with `--list`.
- **A record exists:** run `<asvs> summary`, and continue with the chapters that have open rows. For a higher level: `<asvs> raise --level <n>`.

## 2. One chapter at a time

Level 1 has 70 requirements, level 2 has 253. Agree on the chapters for this session. Begin with V8 (authorization), V6 and V7 (sign-in and sessions), V1 and V2 (injection and input), then the rest.

1. `<asvs> show V8` prints the requirements of the record's level. Work from that text, not from memory: version 5 changed the numbers and many rules of version 4.
2. Decide what cannot apply, once per section: no file upload, no OAuth server, no WebRTC. Set those rows to `n/a` with the reason. Search the code before you say that something does not exist.
3. For each remaining row, find where it is enforced and what would notice if it broke. Read the code path from the entry point to the end.
   - `met`: the evidence names the enforcing code and, where one exists, the test: `src/auth/guard.ts:21, test/access.test.ts:40`. For a rule that holds everywhere (every query, every endpoint), one example is not evidence. Name the central place that enforces it, or the check that covers all of them.
   - `not met`: the note says what an attacker could do and where it is tracked. Add the place as evidence.
   - `open`: you did not look, could not find out, or it depends on a server, a provider or a person. Say in the note who can answer. An open row is a correct answer.
4. A requirement about documentation (sections named "… Documentation") needs a document. The code is not evidence for it.
5. Write the rows, then run `node .github/scripts/asvs-check.mjs`. Without the plugin's setup, offer `/appsec:setup`; it adds the check to `verify --fast`.

Evidence that other skills produce: `security-headers` for V3.4, `abuse-tests` for V8.2 and V8.3, governance's scans for V15.2, its access matrix for V8.1 and its threat model for V2.1 and V15.1.

## 3. Findings

1. List the `not met` rows, the most dangerous first: what an attacker does, `path:line`, the fix. Ask the `security-auditor` subagent to try to refute each high one.
2. Fix only what the user picks. Write the failing test first, and use it as the evidence.
3. A hole that is in production now is not only a row in a file that others can read. Tell the user at once, before you write it down in a public repository.

## 4. Report

`<asvs> summary` gives the counts per chapter, OWASP Top 10:2025 and API Security Top 10 2023. The mapping to the two lists is this plugin's own. Report met, not met, open and n/a, the chapters nobody has looked at, and what needs a person or a penetration test.
