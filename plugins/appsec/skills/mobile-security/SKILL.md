---
name: mobile-security
description: Check a mobile app's security after OWASP MASVS - inspect the built .apk, .aab or .ipa for a debuggable build, unencrypted traffic, backup, open components, leftover permissions and secrets in the bundle, then review storage, sign-in, deep links and web views in the code. Use when asked whether a mobile app is secure, before a store release, for MASVS or a mobile penetration test, or about secrets in an app ("mobil güvenlik", "APK'yı kontrol et").
argument-hint: "[path to .apk/.aab/.ipa]"
---

# Mobile security

Everything in the package is readable by whoever installs it, and the phone belongs to somebody else. What must stay secret or must be enforced belongs on the server.

## 1. The built app

The configuration shows what was meant. Libraries and templates change the result, so read the build.

1. Get a **release** build: the artifact of the last EAS or CI build, or a local one (`npx expo prebuild --platform android`, then `./gradlew :app:assembleRelease` in `android/`). `expo prebuild` writes `android/` and `ios/`: do it in a copy when the project does not keep those folders. A development build has findings by nature.
2. Run `node "<this skill's directory>/scripts/mobile-release-check.mjs" <file>` from the project's root.
3. Go through the findings with the user:
   - **secret:** replace the key at its provider first, then move the call to the server. Removing it from the next version does not help, because the old one is out. Never repeat the value.
   - **permission:** remove what the app does not use (`android.blockedPermissions` in the Expo config). List what it needs in `appsec.mobile.permissions`.
   - **exported, cleartext, backup:** fix, or accept with a reason in `appsec.mobile.accept` (`rule`, `name`, `reason`). The settings file is protected: show the block and ask. A secret cannot be accepted.
4. Build and check again.

For iOS, the App Store file has no provisioning profile that can be debugged; an ad hoc or TestFlight export is fine for this check.

## 2. The code

Read `references/masvs.md` and answer every control: met with `path:line`, not met, open, or not applicable with the reason. Look hardest at:

- **Storage:** tokens only in the Keychain or Keystore; nothing personal in logs, AsyncStorage, screenshots of the app switcher, the clipboard or crash reports. After sign-out, the local database and caches are empty.
- **Links and notifications:** every parameter is validated; no link signs in, pays or deletes without a confirmation.
- **Web views:** only own hosts, no `file://` access, no bridge function that a foreign page can call.
- **The API:** it checks every call as if the app did not exist (`abuse-tests`).

## 3. On a device

No file shows these. Ask the user for a test phone or the simulator, with a test account and their own API only: the traffic through a proxy that only the debug build trusts, a deep link with a wrong id, sign-out followed by offline start, the app switcher's picture of a screen with personal data. `stack-mobile`'s `device-verify` can drive the app.

Pinning, root detection and obfuscation slow an attacker down and can lock out real users. Add them for a named threat only, with a way to change a pin without a new release.

## 4. Report

Findings, the most dangerous first; what was fixed and measured again; controls that are open; and what was not tested (no device, no iOS build). Say which build was checked: file name, version, commit. Never call the app secure or MASVS-compliant.
