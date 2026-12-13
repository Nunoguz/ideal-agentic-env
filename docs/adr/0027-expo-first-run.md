# ADR-0027: Expo's first run: typecheck, the first lint and the template's agent files

- **Status:** Accepted (stack-mobile 0.4.0, core 1.9.0)
- **Date:** 2026-12-13
- **Related:** [ADR-0005](0005-ci-platform-matrix-and-minutes.md), [ADR-0006](0006-stack-contract.md),
  [ADR-0026](0026-creative-react-native.md), findings S6 to S8 of [the creative plan](../plans/2026-12-creative.md)

## Context

The creative C7 trial built an app from a fresh `create-expo-app` (SDK 58, default template) and ran `/core:init` and
`/stack-mobile:setup` on it. A second fresh template, made for this ADR, showed the same three problems:

1. **Typecheck fails on every fresh clone.** The template's `tsconfig.json` includes `expo-env.d.ts`, which holds the
   one line `/// <reference types="expo/types" />` (the CSS module and side-effect CSS import declarations), and its
   `.gitignore` lists that file. `npx expo start` writes it. A clone, and so every CI run, has none, and the template's
   own code fails `tsc --noEmit` (`TS2307` for `*.module.css`, `TS2882` for `@/global.css`). stack-mobile recommended
   `tsc --noEmit` as the `typecheck` verify step.
2. **The first `expo lint` changes the project.** With no ESLint config, `expo lint` installs `eslint` and
   `eslint-config-expo`, writes `eslint.config.js` and exits 0, also with `CI=1`. `/core:init` runs `verify --fast`, so
   this happened during init without a word. In CI, until the files are committed, every run installs them again,
   outside the 14-day cooldown and the lockfile, and lints nothing.
3. **The template brings its own agent files.** `.claude/settings.json` enables `expo@claude-plugins-official`, and
   `AGENTS.md` holds Expo's agent guidance (read the versioned docs, `npx expo install`, build and submit with EAS in
   the cloud). There is no `CLAUDE.md`. Claude Code reads `AGENTS.md` only while no `CLAUDE.md` exists, so the
   `CLAUDE.md` that `/core:init` creates silently stopped `AGENTS.md` from loading. The settings were not lost:
   core's scaffold merges `enabledPlugins` add-only.

## Decision

1. **Typecheck:** the recommended script in an Expo app is `expo customize tsconfig.json && tsc --noEmit`.
   `expo customize tsconfig.json` writes `expo-env.d.ts` and the typed-route types (`.expo/types/router.d.ts`), works
   offline (`EXPO_OFFLINE=1`) in about a second, and leaves a complete `tsconfig.json`, including stricter options,
   unchanged. The file stays git-ignored, as Expo intends. Setup prints a note when the `typecheck` script is a plain
   `tsc` call in an Expo project.
2. **Export folder:** `expo:export` writes to `dist/`, which the Expo template already ignores. stack-mobile does not
   own `.gitignore` (core adds its own lines; the stack contract has no `.gitignore` support), so a project whose
   script still writes `.expo-export/` without ignoring it gets a note instead of a managed line.
3. **First lint:** setup cannot run `expo lint` itself (setup is deterministic and never installs packages), so it
   prints a note while no ESLint config exists: run `npx expo lint` once, review and commit `package.json`, the
   lockfile and `eslint.config.js`. `/core:init` runs every setup before `verify --fast`, so the note is in the same
   report as the lint run. `/stack-mobile:scaffold` runs the first lint itself and commits it.
4. **Template agent files are kept.**
   - core's scaffold, when it creates a `CLAUDE.md` next to an existing `AGENTS.md`, adds an `@AGENTS.md` import under
     the title, the way the Claude Code documentation recommends. An existing `CLAUDE.md` is never edited; when it
     lacks the import, `/core:init` reports it. This holds for every project with an `AGENTS.md`, not only Expo.
   - The template's `expo@claude-plugins-official` stays enabled. Setup's note says it is optional (its remote MCP
     server needs a paid EAS plan), that nothing in stack-mobile depends on it, and how to turn it off.
   - `AGENTS.md`'s EAS advice is not rewritten. Setup's note says stack-mobile's guards still ask before
     `eas submit`, a production update, credentials and secrets, that CI builds no native binary (ADR-0005), and that
     `/stack-mobile:release` decides between an update and a store build.
   - In a workspace the template's `.claude/settings.json` and `AGENTS.md` land in the app folder, where Claude Code
     does not read them. `/stack-mobile:scaffold` asks whether to carry the plugin and the import to the root, then
     deletes the app's settings file.

## Consequences

- A new Expo project's `verify --fast` is green on a fresh clone and in CI once the typecheck script is changed.
- Existing projects get the notes on their next `/stack-mobile:setup`; nothing is rewritten for them.
- The notes depend on text in the root `package.json`, `.gitignore`, `.claude/settings.json` and `AGENTS.md`. In a
  workspace whose root `package.json` delegates (`npm exec --workspace …`), the typecheck note does not fire; the
  scaffold skill covers new apps there.

## Considered and not done

- **Commit `expo-env.d.ts`.** It works, but goes against the template's `.gitignore` and Expo's own note in the file,
  and the typed-route types under `.expo/` would still be missing.
- **`compilerOptions.types: ["expo/types"]`.** It replaces the base config's type list and differs from what Expo
  generates; one more thing to keep in step with each SDK.
- **Run `expo lint` inside setup.** Setup would install packages and change the lockfile, against its add-only,
  no-network design.
- **Remove or rewrite the template's `AGENTS.md` or its plugin entry.** They are the project's files, and the Expo
  guidance is current per SDK. Add-only stays the rule.
