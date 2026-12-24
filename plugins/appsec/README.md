# appsec

> **Status:** Experimental, 0.1.0. It becomes stable after a real product has used it through a release (ADR-0012, ADR-0032).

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

## Skills

| Skill | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/appsec:setup` | Installs the rule and both checks, add-only, and helps to name the pages. |
| `security-headers` | when you ask for a CSP, headers or cookie flags, or the check fails | Measures, chooses the policy for the way the page is made, rolls it out, proves it. |
| `vulnerability-disclosure` | when you ask for a SECURITY.md or security.txt, or a report came in | Writes the files after asking for the address and times, handles a report, knows the CRA deadlines. |

## Installation

Run `/core:init` first and tick `appsec`, or install it by hand:

```bash
claude plugin install appsec@ideal-agentic-env --scope project
```

Then run `/appsec:setup` in Claude Code. The reasons behind the decisions: [ADR-0032](../../docs/adr/0032-appsec-plugin.md).

## What it does not cover

- **A check against a security standard (OWASP ASVS), tests that attack your own API, and mobile apps.** Planned for 0.2 and 0.3.
- **What happens in a browser.** `header-check` reads answers. It finds inline scripts that the policy blocks, not a blocked
  payment frame or analytics host: open the pages once.
- **Pages behind a sign-in.** It has no session. It checks the answer that sets the cookie, when you configure that request.
- **The real server.** It runs against the local build; `devops-selfhosted`'s `outside-check` looks at HTTPS on the server.
- **Tested header code beyond Nuxt.** Next.js, ASP.NET Core, Spring, nginx and Caddy follow their documentation, read 2026-12-24.
- **Legal decisions.** Whether the Cyber Resilience Act covers your product, and the promise not to sue finders, belong to a lawyer.
- **A paid bug bounty.**
