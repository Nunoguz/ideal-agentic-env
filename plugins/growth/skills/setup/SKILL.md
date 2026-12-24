---
name: setup
description: Wire the growth plugin into the current project - path-scoped search and store listing rules for the websites and apps it detects, the seo-check, store-lint and deeplink-check verify steps, guards on store publishing commands and the growth settings, including the AI training crawler decision. Add-only. Use only when the user runs /growth:setup or explicitly asks to set up growth, SEO or search checks.
disable-model-invocation: true
argument-hint: "[--refresh] [--adopt a,b] [--profiles site,store,ux] [--optional routines]"
---

# Set up growth checks

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract. It never overwrites a file
you own. Run `/core:init` first.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`. Show the user:
- the detected profiles: `site` for website packages, `store` for Expo or React Native apps and projects with
  store metadata, `ux` for UI packages,
- every `create`, `merge`, `update` and `skip` line,
- the notes.

Ask them to confirm. A project that detection misses can opt in with `--profiles site` or `--profiles store`.

## 2. Apply

Run the same command without `--dry-run`. It installs:
- **Site:** the rule `.claude/rules/growth/seo.md` (pages, layouts, routes, `robots.txt`, sitemap sources, framework
  configs), `.github/scripts/seo-check.mjs`, `search-opportunities.mjs`, `gsc-fetch.mjs`, `crawl-log.mjs` and `indexnow.mjs`,
  the settings `growth.site` and `growth.aiCrawlers`, a guarded command (`indexnow.mjs --send` asks first), and the `seo` step in `verify.full` when the root `package.json` has a `seo:check` script.
- **Store:** the rule `.claude/rules/growth/store-listing.md` (store metadata, fastlane, app config, screenshot flows),
  `.github/scripts/store-lint.mjs`, `deeplink-check.mjs` and `store-reviews.mjs`, the settings `growth.store` and `growth.deepLinks`, the
  `store-lint` step in `verify.fast` when store metadata exists, the `deeplinks` step in `verify.full` when a
  `deeplinks:check` script exists, and guarded commands: `fastlane deliver` / `supply` and `eas metadata:push` ask
  first.
- **UI (`ux`):** the rule `.claude/rules/growth/growth-ux.md` for UI files (honest onboarding, paywalls, cancellation,
  notifications, sharing).
- **Experiments (any profile):** `.github/scripts/experiment.mjs`, and the `experiments` step in `verify.fast` once
  `docs/growth/experiments/` has a record (re-run setup after the first one).

## 3. Settings (one question at a time; `.claude/ideal-agentic-env.json` is protected, so ask before each edit)

1. **Production address:** set `growth.site.baseUrl` (for example `https://example.com`). Without it, the canonical and
   sitemap host checks guess from the site itself.
2. **Build output:** set `growth.site.outDir` to the static export folder (`out` for Next.js `output: "export"`, `dist`
   for Astro and Vite, `build` for SvelteKit's static adapter). A server-rendered site has none; it uses `--url`.
3. **Locales:** list them in `growth.site.locales` if the site is translated.
4. **Store (apps):** list the store locales in `growth.store.locales`, the hosts that open the app in
   `growth.deepLinks.hosts`, and the routes links must open in `growth.deepLinks.paths` (for example `/invite/abc`).
5. **AI training crawlers (sites):** ask once whether AI vendors may use the site's content for **training** (GPTBot, ClaudeBot,
   Google-Extended, Applebot-Extended, CCBot). Search crawlers stay allowed either way, so the site keeps appearing in
   AI answers. Record `allow` or `block` in `growth.aiCrawlers.training`, or leave `decide` if the owner wants to
   decide later; `seo-check` warns until it is decided. Never choose for them.

## 4. Scripts in `package.json`

Propose these in the root `package.json` (ask first), then re-run setup to add the verify steps. For `seo:check`:
- static export: `"seo:check": "node .github/scripts/seo-check.mjs"` (reads `growth.site.outDir`; verify runs it after
  `build`);
- server-rendered: `"seo:check": "node .github/scripts/seo-check.mjs --url http://localhost:3000 --serve \"npm run start\""`
  (in a monorepo add `--workspace <site>` to the start command; use the port the start command listens on). If the
  pages need a backend, say that the step checks only what renders without it unless CI starts it.

For `deeplinks:check`, when the website that serves the association files is in this repository:
`npx expo config --type public --json > app-config.json && node .github/scripts/deeplink-check.mjs --app-config app-config.json --dir <site public folder>`
(add `--sha256 <fingerprint>` from Play Console, App signing). Otherwise run it with `--live` before a release.

Run each once and show the result. Fixing what they report is the `seo-audit` and `store-listing` skills' job.

## 5. Next

- Suggest the human steps `seo-audit` lists: Search Console and Bing Webmaster Tools verification, sitemap submitted,
  the Search Console "Search generative AI" setting checked.
- Search Console exports contain queries. Keep the raw files out of git (for example an `exports/` folder in
  `.gitignore`); the generated `docs/growth/opportunities-<date>.md` is the reviewed artifact.

## Optional: Search Console API

Only when the user wants more than the UI export's 1,000 rows, or monthly data without downloading it (ADR-0023).
`.github/scripts/gsc-fetch.mjs` is already installed for websites. Walk the user through it; do not create cloud resources yourself:
1. Set `growth.searchConsole.property` in `.claude/ideal-agentic-env.json` (`sc-domain:example.com` or
   `https://example.com/`).
2. A credential in the environment, never in the repository or the chat: a service account key
   (`GOOGLE_APPLICATION_CREDENTIALS` pointing to a file outside the repository, or `GSC_SERVICE_ACCOUNT_JSON` as a CI
   secret) whose email is a restricted user of the property, with the Search Console API enabled in its Google Cloud
   project; or a short-lived `GSC_ACCESS_TOKEN`. The plugin README has the steps.
3. Run `node .github/scripts/gsc-fetch.mjs --dry-run`, then without it. It writes
   `exports/search-console/<end date>/`, which `search-opportunities.mjs --history exports/search-console` reads.

## Optional: routines

Only when the user asks for scheduled growth reports. Add `--optional routines` to both runs in step 1. It writes
`docs/routines/growth.md` and five prompts (search opportunities, mentions digest, review digest, App Store watch,
facts refresh). Tell the user that each routine only reads and opens or comments on one issue, that they create the
schedule with `/schedule` or a desktop scheduled task, that a cloud run sees only committed exports, and that the App
Store watch uses Apple's iTunes Lookup API, whose terms describe promoting store content: whether internal monitoring
is covered is their call.

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It rewrites this plugin's rule file and updates managed scripts under
`.github/scripts/` that nobody edited (ADR-0008). A script edited by hand shows as `skip`:
1. Show the difference: `node "<this skill's directory>/scripts/setup.mjs" --target . --print <path>`.
2. Ask the user. Only on their yes, re-run with `--adopt <path>`.
