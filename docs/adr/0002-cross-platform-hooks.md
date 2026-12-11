# ADR-0002: Hooks behave the same on Windows, macOS and Linux

- **Status:** Accepted. Item 7 was changed by [ADR-0005](0005-ci-platform-matrix-and-minutes.md).
- **Date:** 2026-11-23

## Context

Some of the team use Windows. Claude Code runs shell-form hook commands with bash on POSIX systems and with PowerShell on
Windows without Git Bash. So quoting, path separators and the available tools (`jq`, `grep`) differ by platform. On
Windows, Claude's shell tool can also be `PowerShell` instead of `Bash`, so even the syntax of dangerous commands
differs.

## Decision

1. **Hooks run in exec form:** `"command": "node"` and `"args": ["${CLAUDE_PLUGIN_ROOT}/hooks/<hook>.mjs"]`. With no
   shell in between, quoting and path problems disappear.
2. **Hooks are Node.js (>= 20) scripts without dependencies.** Tools such as `jq` and `grep` are not relied on. Paths
   are resolved with `node:path` and normalized to `/` for matching.
3. **Safety hooks fail closed.** `onFailure: "block"` is set, and every error inside the script becomes a block.
   Convenience hooks (formatting, audit, context) fail open: the error is logged and the action goes on.
4. **Decisions have three levels:**
   - **deny:** catastrophic operations (deleting the root directory, running a downloaded script directly, changing a
     merged migration, writing a secret in a known format).
   - **ask:** legitimate but risky operations (rewriting history, writing a protected file, SQL that deletes data).
     A person's approval is requested.
   - **allow:** everything else; the normal permission system has the last word.
5. **Shell guards match both the `Bash` and the `PowerShell` tool**, and know the dangerous patterns specific to
   PowerShell and cmd.
6. **Projects verify through `scripts/verify.mjs`**, a cross-platform runner that reads its steps from the project's
   config file. No bash script.
7. **This repository's CI runs on `ubuntu`, `windows` and `macos`.** `.gitattributes` pins line endings to LF. The
   macOS leg does not run on PRs ([ADR-0005](0005-ci-platform-matrix-and-minutes.md)).

## Consequences

**Positive**

- One code base behaves the same on three platforms.
- Every hook can be unit tested.

**Negative**

- Node 20 or newer becomes a prerequisite for every developer. `core:init` checks it. Without Node the fail-closed
  guards block every tool call. This is deliberate: stopping is better than running unguarded.
- Pattern-based command recognition cannot catch every variant. So the guards are a safety net, not the boundary. The
  boundary is CI and branch protection (the Law layer).
