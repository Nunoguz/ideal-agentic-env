---
name: setup
description: Wire appsec into the current project - the header-check step that reads the security headers and cookies of the running app, the disclosure check for SECURITY.md and security.txt, and a path-scoped rule. Add-only. Use only when the user runs /appsec:setup or explicitly asks to set up the application security checks.
disable-model-invocation: true
argument-hint: "[--refresh] [--adopt a,b]"
---

# Set up the application security checks

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract. It never overwrites a file you own. Run `/core:init` first, and the setups of the project's stacks, so that the build runs before the header check.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`, passing on `--refresh` if the user gave it. Show the user every `create`, `merge`, `update` and `skip` line and the notes. Ask them to confirm.

## 2. Apply

Run the same command without `--dry-run`. It installs:
- the rule `.claude/rules/appsec/app-security.md`, loaded with framework, proxy and disclosure files,
- `.github/scripts/disclosure-check.mjs` and a `disclosure` step in `verify.fast`,
- `.github/scripts/asvs-check.mjs` and an `asvs` step in `verify.fast`: it keeps the evidence in `docs/security/asvs.md` honest,
- `.github/scripts/header-check.mjs` and a `security headers` step in `verify.full`.

## 3. Name the pages

The header check measures nothing until `appsec.headers` in `.claude/ideal-agentic-env.json` names the pages. Skip this for a project without an HTTP server, such as a mobile app or a library, and say so.

1. Propose from the code: the command that serves the **production** build (a development server sends other headers), its address on this machine, and the pages:
   - one page of each kind: public, sign-in, an application page, an API answer,
   - an error page with its status, `{ "path": "/no-such-page", "status": 404 }`, because error pages often lose the headers,
   - the request that sets the session cookie, when a local test user exists: `{ "path": "/api/session", "method": "POST", "json": { "email": "$TEST_EMAIL", "password": "$TEST_PASSWORD" } }`. The values come from the environment of the run. Never write a password into the file.
2. When the web server in front (Caddy, nginx) sets the headers, serve the app through its container and check that address. When it sets only HSTS, add `"hsts": "proxy"`.
3. The file is protected: show the block, ask, write it.
4. Run `node .github/scripts/header-check.mjs`. Expect findings in an existing project. Fix them with the `security-headers` skill, or put the check off with the user's yes by leaving `appsec.headers` out.

## 4. Disclosure

`disclosure-check` only prints a note while there is no `SECURITY.md` and no `security.txt`. If people outside the team use the product, offer the `vulnerability-disclosure` skill.

`asvs-check` only prints a note too, until the `asvs` skill starts a record.

## 5. Report

Say what is enforced now, which pages it covers, and what it does not see: it reads answers and does not try to attack the app.

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It rewrites the rule file and updates both scripts if nobody edited them (ADR-0008). A script that was edited by hand shows as `skip`:
1. Show the difference: `node "<this skill's directory>/scripts/setup.mjs" --target . --print <path>`.
2. Ask the user. Only on their yes, re-run with `--adopt <path>`.
