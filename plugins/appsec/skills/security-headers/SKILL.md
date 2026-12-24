---
name: security-headers
description: Set or fix the security headers and session cookie flags of a web app or API and prove them on the running app - Content-Security-Policy with nonces or hashes, framing, nosniff, referrer policy, HSTS, cookies, CORS. Use when asked to add or fix a CSP, security headers, clickjacking protection or cookie flags, when a scanner reports missing headers, when a CSP blocks a script, or when header-check fails ("güvenlik başlıkları", "CSP ekle").
---

# Security headers

The headers limit what an attacker gets out of a mistake elsewhere. They do not repair the mistake: keep escaping output and checking access on the server.

## 1. Measure first

1. Run `node .github/scripts/header-check.mjs`. If it is missing or says `NOTHING CHECKED`, follow `/appsec:setup` step 3 with the user first. Without the plugin's setup, read the headers of the running production build with `curl -sI`.
2. Find the one place that sets headers today: framework config, middleware, or the web server in front. Keep one place.
3. List what the pages load: scripts, styles, fonts, images, frames and `fetch` targets, from the code and from the browser's network list. Third-party scripts (analytics, chat, payment) are the usual surprise. Ask the user which of them are still needed.

## 2. Choose the policy

| How the page is made | Scripts are allowed by | Note |
| --- | --- | --- |
| Rendered for each request | a nonce per answer with `'strict-dynamic'` | the page can no longer be cached for everybody |
| Built once (static export, SPA `index.html`) | hashes of the inline scripts, else `'self'` | compute them in the build: a changed byte changes the hash |
| JSON API only | `default-src 'none'; frame-ancestors 'none'` | nothing may run |

Always: `object-src 'none'`, `base-uri 'none'` (or `'self'`), `frame-ancestors 'none'` (or the named parents), `form-action 'self'`. Styles may keep `'unsafe-inline'` when the framework writes inline styles; say so in the pull request. Scripts may not.

The other headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` that turns off camera, microphone and location when the app does not use them, HSTS where TLS ends. The code for each framework is in `references/frameworks.md`; read only the part for this project.

## 3. Roll it out

- **A new or small app:** set the policy at once.
- **An app with users:** send it as `Content-Security-Policy-Report-Only` first, together with the enforced headers that cannot break a page (`nosniff`, referrer, framing). The check warns while the policy only reports. Agree the day it is enforced and put it in the work item. Reports hold addresses of pages, so they go to the project's own server, without query strings.

## 4. Cookies and cross-origin access

- Session cookie: `HttpOnly; Secure; SameSite=Lax` (or `Strict`), `Path=/`, no `Domain`, named with the `__Host-` prefix. `SameSite=None` only for a page that really runs in another site's frame.
- A CSRF token cookie that a script reads has no `HttpOnly`; it still needs `Secure` and `SameSite`.
- CORS: compare the `Origin` with a list from the configuration. Never copy it into the answer together with `Access-Control-Allow-Credentials: true`.

## 5. Prove it

1. `node .github/scripts/header-check.mjs` is green, also for an error page.
2. **Open the main pages of the production build in a browser** and read the console. A policy can be perfect on paper and break the page: sign in, submit a form, open a dialog, play a video. The check only sees inline scripts that the policy blocks.
3. Report the headers before and after, what stays loose and why, and what was not tried.
