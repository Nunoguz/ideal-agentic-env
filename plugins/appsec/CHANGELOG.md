# Changelog — appsec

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
