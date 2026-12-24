---
name: feature
description: Build a feature of a web app end to end (React, Next.js, Vue or Nuxt) - route, data loading and cache, form, loading, empty and error states, access, translations and tests. Use when asked to add or change a page, screen, list, form or flow that loads or saves data, or to fix stale data, double submits, lost form input, sign-out or expired-session behaviour, dates, numbers or translations in the browser, or to add error tracking, a service worker, offline or PWA support.
---

# Build a web feature

The rules for the framework are in `.claude/rules/stack-web/`. Look and layout belong to design's `ui-build`; this skill is
about behaviour.

| Topic | Read |
| --- | --- |
| Loading data in the browser, cache, retries, lists | `references/data.md` |
| Forms and other changes | `references/forms.md` |
| Signed-in state, sign-out, expired sessions | `references/session.md` |
| Languages, dates, numbers, money | `references/i18n.md` |
| A part that fails, error tracking | `references/errors.md` |
| Offline, installable, a new version | `references/offline.md` |

## 1. Look first

Read one finished feature of this project from route to test, and follow its libraries and folders. Add a library only when
nothing there does the job. If the API does not exist yet, agree on its contract first (the backend stack's endpoint skill).

## 2. Write down the behaviour

In a few lines, before code: who may open it, what the address contains, where each piece of data comes from, what can be
changed, and what the person sees while loading, with nothing to show, after a failure, and with very much data. Ask the
user only what neither the code nor the request answers.

## 3. Build, in this order

| | React SPA | Next.js | Vue SPA | Nuxt |
| --- | --- | --- | --- | --- |
| **Route** | the project's router | `app/…/page.tsx` | Vue Router | `app/pages/…` |
| **Data** | TanStack Query | a Server Component; TanStack Query only for what changes while the page is open | TanStack Query for Vue, or the project's composables | `useFetch` / `useAsyncData` |
| **Change** | `useActionState` or a mutation | a Server Action, or the API | a mutation in the submit handler | `$fetch` in the submit handler, then `refresh` |
| **Access** | the API | the API, or the data function that every page and action calls | the API | the handler in `server/api` |

1. **Route.** Filters, page, sort order and the open tab live in the address, parsed with a schema. Reload, Back and a shared
   link then show the same thing. An id that does not exist gives the not-found page, not an empty screen.
2. **Data.** The type comes from the contract, the answer goes through a schema. Load at the route, in parallel.
3. **The four states:** loading, empty, error with a way to try again, and data. A failed refresh keeps the old data.
4. **Form.** One schema, errors at the field, nothing lost after a failure, one request for two clicks.
5. **Access.** The server decides on every request, for this person and this record. The page only hides what would be
   refused, and says so when the server refuses anyway (401 and 403 are different messages).
6. **Texts.** In the project's message files, for every language it has.

## 4. Test

Use the `test` skill. For each item, a test or a reason why it does not apply:

- [ ] Loading, empty, error (and trying again works), data, a failed refresh.
- [ ] The answer to an older filter does not replace the newer one.
- [ ] Field errors from the browser's schema and from the server; the input is still there; the focus is on the first one.
- [ ] Two clicks send one request. Sending again after a timeout does not do the work twice.
- [ ] 401 and 403, on loading and on saving.
- [ ] End to end: the main path against the real API, and another user's record in the address.

## 5. Prove it

`node scripts/verify.mjs --full`, then design's `ui-verify` when the look changed. Report what was tested, and which states
you saw only in a test.
