---
name: ui-verify
description: Verify UI visually and for accessibility - Playwright screenshots at mobile, tablet and desktop width in light and dark mode, in Chromium and WebKit (Safari's engine), an axe WCAG 2.2 AA scan with zero violations, horizontal overflow and keyboard checks, then a design-critic review of the screenshots. Use after building or changing UI, before saying UI work is done, or when the user asks to check, screenshot or audit a page.
---

# Verify UI

The UI is not done until it has been seen. Tests that pass while the page looks broken still count as broken.

## 1. Set up once per app

Add `@playwright/test` and `@axe-core/playwright` as devDependencies (ask first; pick versions past the 14-day cooldown). Copy `references/ui-verify.spec.ts` into the app's e2e folder. Copy `references/playwright.config.ts` to the app's root as `playwright.config.ts` and keep the `webServer` command for its framework, so the spec builds and starts the app itself. Install the browsers once per machine: `npx playwright install chromium webkit` (ask first: a download of a few hundred MB).

Then wire it into `verify --full` and CI: add `"test:e2e": "playwright test"` to the root `package.json` and run `/stack-web:setup` and `/design:setup` again (and `/creative:setup` when creative is installed). They add the `test:e2e` verify step, the CI step that installs Chromium and WebKit and the CI steps that upload the evidence, which they skip while `@playwright/test` is missing.

## 2. Run

1. List the routes to check in `UI_VERIFY_ROUTES`, for example `UI_VERIFY_ROUTES=/,/loans,/loans/new`.
2. Include each data state you built. Use the app's test seed or route mocking, for example `/loans?fixture=empty` and `?fixture=error`, or a Playwright `route` handler in a dedicated test.
3. Run `npx playwright test ui-verify`.

The spec:
- takes a full-page screenshot per route × {mobile 375, tablet 768, desktop 1280} × {light, dark} × {Chromium, WebKit} into `artifacts/ui/`,
- runs axe with WCAG 2.0/2.1/2.2 A and AA tags and fails on any violation,
- fails on horizontal overflow,
- checks that Tab moves focus to a visible element.

## 3. Look at the screenshots

Read each PNG in `artifacts/ui/` (the Read tool shows images). Of the WebKit ones, look at forms, fonts, sticky parts and dates first: that is where the engines differ. A failure in one engine only is a real failure. Then delegate to the `design-critic` agent with the screenshot paths and `DESIGN.md`. Fix every "must fix" finding, and run the spec again.

## 4. Report

Report:
- the routes and states checked,
- the axe result,
- the critic's findings and what you changed.

Name what was not verified, for example a state you could not reach, a real device or the real Safari (WebKit is its engine, not the browser). Keep `artifacts/` out of git, or upload it as a CI artifact.
