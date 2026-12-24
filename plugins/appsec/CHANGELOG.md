# Changelog — appsec

## 0.2.0

- **Skill `asvs`:** OWASP ASVS 5.0.0 with evidence. `docs/security/asvs.md` lists every requirement of the chosen level as met, not met,
  n/a or open; `asvs-check` in `verify.fast` fails when "met" names no existing file. Counts per chapter, OWASP Top 10:2025 and API
  Security Top 10 2023. The official list is fetched from OWASP at a fixed commit and refused when its checksum differs.
- **Skill `abuse-tests`:** tests from the access matrix that act as another user, as nobody and as an ordinary user on admin functions,
  send fields the server owns, and fail for an endpoint nobody decided about. Helpers for Node, ASP.NET Core and Spring; CI proves on
  planted holes that each kind of test fails.
- **Skill `mobile-security`:** `mobile-release-check` reads a built `.apk`, `.aab` or `.ipa` without an SDK: debuggable build, unencrypted
  traffic, backup, open components, leftover permissions, secrets, source maps. A table of the 24 MASVS controls for the rest.
- Existing projects: run `/appsec:setup --refresh` for the new `asvs` step. It only prints a note until a record exists.

## 0.1.0

First release, experimental ([ADR-0032](../../docs/adr/0032-appsec-plugin.md)).

- **`header-check`** in `verify.full`: starts the built app and reads the answers of the pages the project names. It fails on a
  missing or open content security policy, a nonce that repeats, a policy that blocks the page's own inline script, a page that
  any site can frame, a missing `nosniff`, a session cookie without its flags, and a copied `Origin` with credentials.
- **`disclosure-check`** in `verify.fast`: `security.txt` (RFC 9116) with its expiry date, and a `SECURITY.md` that says where
  to write.
- **Skill `security-headers`:** the policy for the way the page is made, the rollout, cookies and CORS. The Nuxt code is tested in CI.
- **Skill `vulnerability-disclosure`:** both files from templates, times the team can keep, the steps for a report that came in,
  and the Cyber Resilience Act's reporting deadlines (read on 2026-12-24).
