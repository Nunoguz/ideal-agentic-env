# appsec

> **Status:** Experimental, 0.2.0. It becomes stable after a real product has used it through a release (ADR-0012, ADR-0032).

Security of the application itself, for products that people outside the team use. The scanners (secrets, code, dependencies,
a ZAP scan) are in `governance`; this plugin covers what they leave open.

## What it does

- **`header-check`** runs in `verify --full` after the build. It starts the production build on this machine, requests the pages you
  name and reads the answers. No extra package, no network.

| Rule | Fails when | Warns when |
| --- | --- | --- |
| `csp` | there is no policy, scripts may come from anywhere or inline, a nonce repeats, or the policy blocks the page's own inline script | it only reports; `object-src` or `base-uri` is missing; `'unsafe-eval'` |
| `framing` | any site can show the page in a frame | |
| `content-type` | `nosniff` or the type is missing | |
| `referrer` | full addresses go to other sites | there is no policy |
| `cookie` | a session cookie lacks `HttpOnly`, `Secure` or `SameSite` | another cookie does |
| `cors` | the `Origin` is copied into the answer together with credentials | |
| `hsts`, `version` | | HSTS is missing or short; a header names the product or its version |

- **`disclosure-check`** runs in `verify --fast`. It fails on an expired or invalid `security.txt`, a placeholder that was left in,
  and a `SECURITY.md` without an address. It warns 30 days before the expiry. Without these files it only prints a note.
- **`asvs-check`** runs in `verify --fast`. It fails when `docs/security/asvs.md` calls a requirement met without naming a file that exists,
  gives no reason for "not met" or "n/a", or has lost a row. Without a record it only prints a note.
- **The rule `app-security.md`,** loaded with framework, proxy and disclosure files.

### Settings

```json
"appsec": {
  "headers": {
    "start": "npm run start",
    "url": "http://127.0.0.1:3000",
    "pages": ["/", "/api/health", { "path": "/no-such-page", "status": 404 }],
    "hsts": "proxy",
    "accept": [{ "rule": "cookie", "name": "theme", "reason": "read by the page's script, holds no secret" }]
  }
}
```

A page can also be a `POST` with `json`, for the request that sets the session cookie. `"$NAME"` in it is read from the environment.

For a mobile app, `mobile-release-check` reads what the project decided:

```json
"appsec": {
  "mobile": {
    "permissions": ["android.permission.CAMERA"],
    "accept": [{ "rule": "exported", "name": "com.example.ShareService", "reason": "called by our tablet app, checks the signature" }]
  }
}
```

## Skills

| Skill | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/appsec:setup` | Installs the rule and both checks, add-only, and helps to name the pages. |
| `security-headers` | when you ask for a CSP, headers or cookie flags, or the check fails | Measures, chooses the policy for the way the page is made, rolls it out, proves it. |
| `asvs` | when you ask for an OWASP or ASVS audit, or a customer asks for proof | Keeps a record of OWASP ASVS 5.0 in which "met" names code or a test, chapter by chapter, with counts per Top 10 risk. |
| `abuse-tests` | when you ask for authorization or IDOR tests, or after a new endpoint or role | Turns the access matrix into tests that act as the wrong user, and proves that they notice a hole. |
| `mobile-security` | before a mobile release, or for MASVS | Reads the built `.apk`, `.aab` or `.ipa`, then reviews the code after the 24 MASVS controls. |
| `vulnerability-disclosure` | when you ask for a SECURITY.md or security.txt, or a report came in | Writes the files after asking for the address and times, handles a report, knows the CRA deadlines. |

## Installation

Run `/core:init` first and tick `appsec`, or install it by hand:

```bash
claude plugin install appsec@ideal-agentic-env --scope project
```

Then run `/appsec:setup` in Claude Code. The reasons behind the decisions: [ADR-0032](../../docs/adr/0032-appsec-plugin.md).

## What it does not cover

- **A certificate or a penetration test.** The ASVS record is the team's own check, and the mapping to the Top 10 lists is ours.
- **Mobile apps on a device.** `mobile-release-check` reads the package. It does not run the app, look at its traffic or its storage. It was
  proven on real Android builds; the iOS part only on small files, not on a signed `.ipa`.
- **Native code and obfuscated secrets.** Strings are searched for ten kinds of key; a key in pieces or in a `.so` file is not found.
- **GraphQL fields, WebSocket messages and background jobs** in the abuse tests: the helpers send HTTP requests.
- **What happens in a browser.** `header-check` reads answers. It finds inline scripts that the policy blocks, not a blocked
  payment frame or analytics host: open the pages once.
- **Pages behind a sign-in.** It has no session. It checks the answer that sets the cookie, when you configure that request.
- **The real server.** It runs against the local build; `devops-selfhosted`'s `outside-check` looks at HTTPS on the server.
- **Tested header code beyond Nuxt.** Next.js, ASP.NET Core, Spring, nginx and Caddy follow their documentation, read 2026-12-24.
- **Legal decisions.** Whether the Cyber Resilience Act covers your product, and the promise not to sue finders, belong to a lawyer.
- **A paid bug bounty.**
