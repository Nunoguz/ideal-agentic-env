---
name: release
description: Release an Expo app with EAS - decide between an over-the-air update and a store build from the runtime fingerprint, bump versions, draft release notes from merged PRs, then run the guarded EAS command. Use when asked to ship a mobile build to testers or the stores, publish a new app version, or whether a change can go out as an OTA update.
---

# Release an Expo app

This skill is experimental: no real EAS build or submission has tested it. Check each command's output before the next one, and tell the user when something does not match these steps.

Every step that reaches users (`eas submit`, a production update, `--auto-submit`) is guarded: core's shell guard asks the user before it runs. Never route around a guard (a script, an alias, another tool). The user decides.

## 1. Read the current state

- The release history: `git tag --sort=-creatordate | head` and the last release tag's date.
- `eas.json`: build profiles, channels, `appVersionSource` and `autoIncrement`.
- `app.config.ts`: `version`, `runtimeVersion` (it should be `{ policy: "fingerprint" }`), `updates.url`.
- The working tree is clean and on the branch the team releases from; `node scripts/verify.mjs --full` passes.

## 2. Over-the-air update or store build

An update carries only JavaScript and assets. It may go out only when the native runtime is unchanged.

1. Generate the current fingerprint per platform: `npx expo-updates fingerprint:generate --platform ios` (and `android`).
2. Compare it with the runtime of the latest store build on the target channel: `eas build:list --platform ios --channel production --status finished --limit 1 --json --non-interactive` (field `runtimeVersion`).
3. Equal on both platforms: an update is allowed. Different, or you cannot tell (an older `expo-updates`, no fingerprint policy, no earlier build): it needs a store build. Say which files changed the fingerprint when the output shows them.

Native dependencies, config plugins, permissions, the app icon and splash, and `ios/` or `android/` changes always mean a store build.

## 3. Versions and notes

- Store build: bump `version` in `app.config.ts` (semver the user sees). Build numbers come from EAS when `appVersionSource` is `remote` with `autoIncrement`; otherwise bump `ios.buildNumber` and `android.versionCode` too.
- Update: no store version bump; the update message names the change.
- Release notes from merged pull requests since the last release: `gh pr list --state merged --search "merged:>=<last release date>" --json number,title,labels --limit 200`. Group them by user-visible change; leave out internal refactors. Store "What's new" text is short and plain, with no internal names, ticket ids or personal data. Show the draft to the user.

## 4. Before a store build

1. Run `node "<this skill's directory>/scripts/store-check.mjs" --app <app dir>` (add `--profile` when the build profile is not `production`). It compares the resolved app config with dated store rules and links the official page for each finding. It covers Expo apps only.
   - `FAIL`: the store rejects this today. Fix it. For a permission, prefer the alternative it names. Add it to `store.declared` in `.claude/ideal-agentic-env.json` only after the user says that Play Console accepted the declaration.
   - `WARN`: it starts within 90 days, or a person has to judge it. Show it with its date.
   - `ASK`: no file can show it. Ask the user.
   - When it says that the store facts are old, read the linked pages again before you rely on a date, and say so in the report.
2. Go through `references/store-checklist.md` for the rest. Report each item as done, not applicable or open. An open item blocks submission until the user decides.

3. With the `appsec` plugin, run its `mobile-security` skill on the built `.apk`, `.aab` or `.ipa`: it finds permissions, open components and secrets that no configuration file shows. Expo's Android template asks for storage access and for drawing over other apps; block what the app does not use with `android.blockedPermissions`.

## 5. Ship

- **To testers:** an internal build (`eas build --profile preview`), or a production build sent to TestFlight and the Play internal track with `eas submit`. Submitting asks first.
- **To the stores:** `eas build --profile production`, then `eas submit --platform <ios|android>`. Submitting asks first.
- **Update:** publish to a preview or staging channel first and check it on a device (`device-verify`, `e2e-flow` smoke flows). Then `eas update --channel production --message "<notes>"`, which asks first.

Commit the version bump and tag the release (`v<version>`) after the build or update succeeds, through a pull request as usual.

## 6. Report

Say what went out (update or build, version, channel or track, platforms), the release notes, which checklist items were open, and how to roll back: republish the previous update to the channel for an update; for a store build, stop the phased release and ship a fix, because a store binary cannot be recalled.
