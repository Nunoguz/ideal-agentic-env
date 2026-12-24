# Application security: headers, policy, disclosure

- `header-check` in `verify --full` reads the headers of the built, running app. Fix the app when it fails. An entry in `appsec.headers.accept` needs a reason that names what makes the case safe, and the user's yes.
- Never loosen a content security policy to make a feature work: no `'unsafe-inline'` or `'unsafe-eval'` for scripts, no `*` or `https:` as a script source. Add the one host, or a nonce or a hash.
- A nonce is random and new for every answer. A page that is built once and served to everybody (static export, cache, CDN) cannot carry one: use hashes there.
- Set each header in one place. A second place (application and proxy) sends it twice, and two policies both apply.
- Error pages, redirects and API answers need the headers too.
- `security.txt` and `SECURITY.md` hold a real address that somebody reads. Never invent one, and never move the `Expires` date without checking that a message still arrives.
