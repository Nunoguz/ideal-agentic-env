# Plan: ui-audit measured on real pages

Follow-up to [the quality plan](2026-12-ui-audit-quality.md). The clean corpus holds pages we wrote, so it can only
contain the traps we thought of. This plan runs the engine over pages other people wrote, and fixes what it gets
wrong. The owner asked for the plugin to be as good as it can be before the trial on a real application (U9).

## Method

34 pages of MIT-licensed admin and landing templates (Start Bootstrap, Gentelella) were installed from npm outside the
repository, without running their scripts, and audited as they are. Every rule's findings were read, and the doubtful
ones checked in the browser. The pages are not vendored (admission policy): each trap is rebuilt by hand in our own
fixtures.

A template is not a clean page. Missing link names, low contrast and lorem ipsum there are real findings, so the goal
is not zero findings but no wrong ones.

## Baseline and result (desktop, Chromium, light)

All findings went from 1824 to 1179, with three new rules added. The rules that changed most:

| Rule | 0.14.0 | 0.15.0 | What was wrong |
| --- | --- | --- | --- |
| `font-scale` | 172 | 0 | a closed drawer, parked outside or still sliding |
| `covered` | 154 | 0 | entries of collapsed and scrolled menus |
| `off-token` | 176 | 101 | tints, and paddings on pages without a spacing scale (still "to confirm") |
| `duplicate-content` | 57 | 8 | rows that share a city, a job or a date |
| `small-target` | 51 | 8 | slivers of collapsed entries |
| `text-spill` | 36 | 0 | the font's box, not the letters, past a tight line |
| `text-overlap` | 21 | 0 | avatar stacks and font boxes |
| `format` | 20 | 2 | one finding per cell of a column |
| `focus-visible` | 31 | 25 | a ring that fades in |
| `states` | 8 | 0 | a header still growing back, a colour mid-transition |
| `axe` name and target-size checks | 78 | 1 | the element `sr-text` or `small-target` already reported |

The mobile run found the same patterns, and the dark run too. `text-over-image` (22), `off-token` and `dead-link` (24)
stay "to confirm": they never fail the gate.

## Phases

| Phase | Content | State |
| --- | --- | --- |
| F1 | the false alarms above, a fixture for each, `fixtures/clean/patterns.html` | done, 0.15.0 |
| F2 | `placeholder-label`, `dead-link`, `page-title` | done, 0.15.0 |

## Decisions

- **Transitions are finished, not waited for.** Endless and scroll-driven animations are left alone. A fixed wait is
  either too short for some page or slow on every page.
- **A tight line-height hides small overflows.** `text-spill` needs half a line of overflow downwards; sideways the
  tolerance is unchanged. A box that cuts a few pixels off its last line is no longer reported unless it clips.
- **`dead-link` stays "to confirm".** A script can listen for a click on `href="#"`, and the page does not show it.
- **`page-title` needs three screens that all agree,** because two audited screens may be one page in two states.

## Not in scope

Native rules (the field pages are web), the owner's trial (U9), and vendoring third-party pages.
