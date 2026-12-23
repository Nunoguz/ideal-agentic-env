# Sign-in, sessions and accounts

The parts that are the same in every backend. The stack's own file, `auth-stack.md`, has the libraries and the code.
Sources, read on 2026-12-23: OWASP cheat sheets (password storage, CSRF), NIST SP 800-63B-4, RFC 9700 (OAuth security).

## 1. Decide first (the owner decides; record it as an ADR)

| Question | Default | Choose something else when |
| --- | --- | --- |
| Who checks the password? | An OpenID Connect provider the organization already runs (Entra ID, Google Workspace, Keycloak) | There is none, or customers sign up themselves: local accounts with the framework's own library |
| What does a browser hold? | An opaque session id in a cookie; the session is a row on the server | Never a token in `localStorage`: any script on the page can read it |
| What does a mobile app or another service hold? | A short access token (5-15 minutes) and a rotating refresh token, in the Keychain or Keystore | A service: client credentials or workload identity, no refresh token |
| Is a second factor needed? | Yes for administrators and for access to other people's data | Passkeys count as strong sign-in on their own |

Do not write a password hash, a token format or an OAuth client yourself. Take the framework's or a maintained library.
Do not add a paid identity service without asking.

## 2. Sessions

- The id is at least 128 random bits from the system's secure generator. Store its SHA-256 hash, not the id: a stolen
  database then opens no session.
- Cookie: `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`.
- A new id at every sign-in and every change of privilege. An id that existed before sign-in never survives it (session
  fixation).
- Two limits, checked on the server: idle (for example 30 minutes for administrators, 14 days for customers) and
  absolute (for example 12 hours, 90 days).
- Sign-out deletes the row, not only the cookie. A changed or reset password, a removed second factor and a blocked
  account delete every session and refresh token of the user.
- Users can list their sessions and end them.

## 3. Cross-site requests (CSRF)

Every request that changes something and is authenticated by a cookie needs a defence besides `SameSite`:
- the framework's anti-forgery token, or
- a check of the headers the browser sets: allow `Sec-Fetch-Site: same-origin` and `none`; without the header compare
  `Origin` with the site's own origin; refuse the rest. `same-site` is another subdomain, so refuse it too unless you
  own and trust every one.

`GET` never changes anything. An API that accepts only an `Authorization` header needs no CSRF defence.

## 4. Passwords (only for local accounts)

- Argon2id with at least 19 MiB, 2 passes and parallelism 1, or what the framework ships. Store the parameters with the
  hash and hash again at the next sign-in when they change.
- Length: at least 15 characters when the password is the only factor, 8 with a second factor. Allow at least 64, and
  allow every character and pasting. No rules about digits or symbols and no forced regular change.
- Refuse passwords from a list of common and leaked ones, and ones that contain the product or user name. Keep the list
  local. An online check sends only the first characters of a hash (k-anonymity), and only after the owner agrees.
- The same answer and about the same time for an unknown account and a wrong password: hash against a dummy.
- Rate-limit per account and per address, with growing delays. A hard lock lets anybody lock out anybody.

## 5. One-time links: reset, e-mail confirmation, sign-in by e-mail

- 128 random bits or more, only the hash stored, valid for a short time (reset: 30 minutes), used once. Mark it as used
  in one atomic statement; a check followed by an update lets two requests through.
- "If this address has an account, we sent a mail", always, in the same time: send the mail in the background.
- Build the link from the configured base URL, never from the request's `Host` header.
- The page behind the link acts on a button press (POST). Mail scanners open links.
- After a reset: end every session, tell the user by e-mail, and ask for the second factor as before. A reset never
  removes the second factor.
- A new e-mail address counts after it is confirmed; the old address gets a notice.

## 6. OAuth and OpenID Connect

- Authorization Code with PKCE (`S256`) for every client, also those with a secret. Never the implicit or password flow.
- `state` and `nonce` are bound to the browser's session and used once. Redirect addresses are compared exactly.
- The library checks the ID token: signature, `iss`, `aud`, `exp`, `nonce`. Do not decode it by hand.
- The account key is `iss` plus `sub`. An e-mail address can change or be reassigned. Link to an existing account only
  after the user signs in to that account; an address alone is not proof, even with `email_verified`.
- Where to go after sign-in is a path of this site from a list or a check, never a full URL from the request.
- Exchange the provider's result for your own session. Ask for the smallest scopes; do not store the provider's tokens
  unless a feature needs them, and then encrypted.

## 7. Refresh tokens (mobile apps and other clients without cookies)

- Opaque, stored as a hash, bound to a family (one sign-in). Each use returns a new one and marks the old one as used,
  atomically.
- A used token that comes again means that it was copied: revoke the whole family and write an audit event.
- The client sends one refresh at a time; parallel ones would look like theft.
- Access tokens are short, carry no personal data, and the server checks the algorithm, issuer, audience and expiry.
  What must stop at once (a blocked user) is checked in the database, not in the token.

## 8. Passkeys and second factors

- Passkeys through the library: the relying party id is the registrable domain, the challenge is single-use, user
  verification is required when it is the only factor. Offer at least two per account.
- Codes from an app (TOTP): the secret is encrypted, each code works once, attempts are limited. SMS is the weakest
  choice.
- Recovery codes: ten, shown once, stored as hashes, each used once. Support staff cannot remove a factor alone.
- Ask for the factor again before the riskiest actions: a new factor, another e-mail address, payout data, an export.

## 9. Records

- Audit events without tokens or addresses (governance's `audit-logging`): sign-in, failed sign-in, sign-out, password
  changed, reset requested, factor added or removed, session ended, token reuse, provider linked.
- New personal data (addresses, IP, device name) goes into the data inventory with a retention time. The threat model
  gets the new boundary.

## 10. Tests the project keeps

Write each one that applies; every one describes an attack or a mistake seen in practice.

- [ ] Every route except the listed public ones answers 401 without a session. Enumerate the routes; do not list them by
      hand.
- [ ] One user cannot read or change another user's resource.
- [ ] The session id changes at sign-in; the old one stops working. It stops after sign-out, both limits and a password
      change.
- [ ] The cookie has the exact attributes of §2.
- [ ] A change with a foreign `Origin` or `Sec-Fetch-Site: cross-site`, or without the anti-forgery token, is refused.
- [ ] An unknown account and a wrong password give the same status and body. Too many attempts give 429.
- [ ] A one-time link works once (also with two requests at the same moment), not after its time, and not for another
      account.
- [ ] A used refresh token ends the family; the token that replaced it stops working too.
- [ ] The OpenID Connect callback refuses a wrong `state` and a wrong `nonce`. The return path cannot leave the site
      (`//example.com`, `/\example.com`, `https:`).
- [ ] No token, password or code appears in the logs of these tests.
