---
name: setup
description: Wire the growth plugin into the current project - path-scoped search rules for the website packages it detects, the seo-check verify step, the search-opportunities script and the growth settings, including the AI training crawler decision. Add-only. Use only when the user runs /growth:setup or explicitly asks to set up growth, SEO or search checks.
disable-model-invocation: true
argument-hint: "[--refresh] [--adopt a,b] [--profiles site]"
---

# Set up growth checks

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract. It never overwrites a file
you own. Run `/core:init` first.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`. Show the user:
- the detected website packages (profile `site`; React Native and Expo apps are not sites),
- every `create`, `merge`, `update` and `skip` line,
- the notes.

Ask them to confirm. A project whose site uses a framework setup does not detect can opt in with `--profiles site`.

## 2. Apply

Run the same command without `--dry-run`. It installs:
- **Rules:** `.claude/rules/growth/seo.md`, loaded only for pages, layouts, routes, `robots.txt`, sitemap sources and
  framework configs of the detected packages.
- **Scripts:** `.github/scripts/seo-check.mjs` and `.github/scripts/search-opportunities.mjs`.
- **Settings:** `growth.site` and `growth.aiCrawlers` in `.claude/ideal-agentic-env.json`.
- **Verify step:** `seo` in `verify.full`, added only when the root `package.json` has a `seo:check` script.

## 3. Settings (one question at a time; `.claude/ideal-agentic-env.json` is protected, so ask before each edit)

1. **Production address:** set `growth.site.baseUrl` (for example `https://example.com`). Without it, the canonical and
   sitemap host checks guess from the site itself.
2. **Build output:** set `growth.site.outDir` to the static export folder (`out` for Next.js `output: "export"`, `dist`
   for Astro and Vite, `build` for SvelteKit's static adapter). A server-rendered site has none; it uses `--url`.
3. **Locales:** list them in `growth.site.locales` if the site is translated.
4. **AI training crawlers:** ask once whether AI vendors may use the site's content for **training** (GPTBot, ClaudeBot,
   Google-Extended, Applebot-Extended, CCBot). Search crawlers stay allowed either way, so the site keeps appearing in
   AI answers. Record `allow` or `block` in `growth.aiCrawlers.training`, or leave `decide` if the owner wants to
   decide later; `seo-check` warns until it is decided. Never choose for them.

## 4. The `seo:check` script

Propose this script in the root `package.json` (ask first), then re-run setup to add the verify step:
- static export: `"seo:check": "node .github/scripts/seo-check.mjs"` (reads `growth.site.outDir`; verify runs it after
  `build`);
- server-rendered: `"seo:check": "node .github/scripts/seo-check.mjs --url http://localhost:3000 --serve \"npm run start\""`.

Run it once and show the result. Fixing what it reports is the `seo-audit` skill's job.

## 5. Next

- Suggest the human steps `seo-audit` lists: Search Console and Bing Webmaster Tools verification, sitemap submitted,
  the Search Console "Search generative AI" setting checked.
- Search Console exports contain queries. Keep the raw files out of git (for example an `exports/` folder in
  `.gitignore`); the generated `docs/growth/opportunities-<date>.md` is the reviewed artifact.

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It rewrites this plugin's rule file and updates managed scripts under
`.github/scripts/` that nobody edited (ADR-0008). A script edited by hand shows as `skip`:
1. Show the difference: `node "<this skill's directory>/scripts/setup.mjs" --target . --print <path>`.
2. Ask the user. Only on their yes, re-run with `--adopt <path>`.
