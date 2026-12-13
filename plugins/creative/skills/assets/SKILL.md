---
name: assets
description: Bring images, textures, 3D models, fonts, Rive and Lottie files and AI-generated assets into a creative project the accountable way - check each one against DESIGN.md's Creative direction, record its source, author or model, licence and date in assets/PROVENANCE.json, and optimize it with free open-source CLIs (gltf-transform, KTX2, AVIF and WebP, font subsetting) until asset-budget passes. Use only when the user runs /creative:assets or explicitly asks to add, record or optimize creative assets.
disable-model-invocation: true
argument-hint: "[file or folder]"
---

# Add, record and optimize assets

The law layer is `.github/scripts/asset-budget.mjs` (installed by `/creative:setup`, run in `verify --full` and CI). It fails on any new asset without a complete provenance record, and on textures, models and fonts over `creative.budget.assets`. This skill gets an asset through it honestly: never by deleting a record requirement, inventing a licence or raising a budget silently.

If `.github/scripts/asset-budget.mjs` is missing, suggest `/creative:setup` first (it installs the script, `assets/PROVENANCE.json` and the thresholds).

## 1. Take stock

List the assets in scope (the argument, or the files `node .github/scripts/asset-budget.mjs` reports). For each one show: path, type, bytes, pixel size for images and textures, and whether `assets/PROVENANCE.json` already has a record (an exact path or a glob key).

## 2. Fit check against the art direction

Read DESIGN.md's "Creative direction" (visual keywords, imagery, texture and shape language, colour, typography, avoid list). If it has none, say so and suggest `/creative:art-direction`; do not judge fit against your own taste.

For each asset give one line: **fits**, **adjust** (what: crop, grade, colour toward the tokens, simplify) or **does not fit** (which line of the direction it contradicts). Look at images yourself with Read; for a 3D model, judge renders or screenshots the user provides and say what you could not see. The user decides; record the decision in the asset's `notes`.

## 3. Provenance

Ask the user for what you cannot know: where the asset came from, who made it, under which licence, and on which date it was obtained or generated. Never guess a licence from a file name or a website's look, and never write `unknown`: an asset without a known licence stays out of the repository.

Write or update the record in `assets/PROVENANCE.json` following `references/provenance.md` (schema, licence notes for fonts, stock, 3D marketplaces and CC licences, when a glob key fits). Fonts are assets too: record the foundry and the licence (OFL-1.1 for most open fonts; a commercial font's licence must cover web embedding). Fonts installed from npm (`@fontsource/*`) never pass through `asset-budget`; see the provenance reference.

**AI-generated assets:** the user generates them outside this plugin, with the tool of their choice. Follow `references/ai-assets.md`: record the model and version, the prompt (or where it is kept), the tool's terms that grant the rights, the date, and `ai: true`. Do not call a generation API or add an MCP server or a paid service.

## 4. Optimize

Follow `references/optimize.md`. Propose the command for each asset, say what it changes and its trade-off, and run it only after the user agrees. Every tool there is free and open source; if one is not installed, show the install command instead of picking a paid service.

- **glTF:** `gltf-transform optimize` with meshopt or Draco, textures as KTX2, sizes within `textureMaxPx`.
- **Textures:** KTX2 (ETC1S for colour, UASTC for normal and data maps) in 3D folders; no PNG or JPEG there.
- **Images:** AVIF with a WebP fallback, art-directed crops per breakpoint in `<picture>`, explicit `width` and `height`.
- **Fonts:** subset to the languages the site serves, WOFF2, `font-display` chosen per role, preload only the first-view face.
- **Rive and Lottie:** measure, prefer `.riv` and dotLottie (`.lottie`) over raw JSON, remove unused artboards, states and images.

Keep originals out of the shipped folders (a source folder that `creative.budget.assets.ignore` covers, or outside the repository), so the optimized file is what ships.

## 5. Prove it

Run `node .github/scripts/asset-budget.mjs` (and `--all` once when adopting the check in an existing project). Show the result.

- **Still over budget after optimizing:** show the numbers and the options (smaller texture, simpler mesh, a lazy-loaded high tier, a different asset). A real exception goes into `creative.budget.assets.allow` with the asset's glob, the rules it lifts and a reason. That file is protected: propose the change and ask; never add an exception yourself to make the check pass. Provenance has no exceptions.
- Re-run `experience-verify` when the asset changes a page: a lighter texture can still change how the scene looks.

Report: each asset's fit, its record, the bytes before and after, and the asset-budget result.
