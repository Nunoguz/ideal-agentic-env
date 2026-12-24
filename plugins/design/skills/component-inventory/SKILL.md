---
name: component-inventory
description: List the UI components a project has, with props, variants and uses, find duplicates and native elements beside a component made for them, and keep a local gallery page of every variant and state. Use when asked what components exist, to clean up or merge duplicate components, to start or check a design system, or for a component gallery or storybook-like page.
---

# Component inventory

Screens invent new variants when nobody knows what is there. This skill writes down what exists, decides what to keep, and shows it on
one page.

## 1. Take the inventory

Run `node "<this skill's directory>/scripts/inventory.mjs" <folder>` in the project (the folder of one app in a monorepo; without it,
everything). It writes `docs/design/components.md`: shared components with props, variants and uses, and four lists of candidates. Only
the part between its markers is written again; the "Decisions" table above it is kept.

It reads text, not types. Before you call a component unused, search for its name: a framework, a dynamic import, a re-export under
another name or another package may use it.

## 2. Judge the candidates

Open the files. For each candidate, one of these, with the reason:

- **Really the same:** keep the one that is used most and covers the states, give it the missing variant, and replace the others.
- **Alike, but for different jobs** (a delete button that asks, a link that looks like a button): keep both, and say in the table when
  to use which.
- **A native element beside a component made for it:** replace it, unless it needs behaviour the component does not have.
- **One class list in many places:** a component is missing. Extract it only when the places change together.
- **Unused:** propose to delete it.

Write the result into the "Decisions" table: job, component to use, what it replaces, date.

## 3. Change code only after a yes

Show the table and ask which merges to do. One component per pull request: first the kept component with its new variant, then the
places, then the deletion of the old one. The look must not change by accident: compare `ui-verify` screenshots from before and after. A
change of looks that is wanted is named in the pull request.

## 4. The gallery page

`references/gallery.md` has the page and where it lives in each framework. It shows every shared component in every variant and state,
with invented data and with a very long text, and it is never part of the production build.

- Check it: `node "<this skill's directory>/scripts/inventory.mjs" <folder> --gallery <gallery file>` fails while a shared component is
  missing on the page. One that cannot be shown alone gets the comment `gallery: skip <Name> <reason>`.
- Run `ui-verify` on its address: one run then covers all components, light and dark.
- A new shared component goes into the gallery in the same pull request.

If the project has Storybook or a similar tool, keep that and skip this page.

## 5. Report

What exists, what was merged, what is waiting for a decision, and what the script could not see.
