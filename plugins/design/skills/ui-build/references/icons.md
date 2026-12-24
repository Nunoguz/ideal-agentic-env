# Icons

- **A word is clearer than an icon.** Use an icon beside a word to find it again faster, and alone only where everybody knows it (search,
  close, menu) or space is really missing.
- **One set** for the whole product: the same grid, line width and corners. Look what is there before you add a second one. Check its
  license, and write it down with the other licenses.
- **Only the icons in use** go into the bundle: single imports, or an SVG sprite. An icon font shows letters or boxes when it fails to load, and
  screen readers read them.
- **Size and color come from the text:** `1.25em`, `currentColor`. Then they fit every size, both schemes and forced colors.
- **Beside a word:** `aria-hidden="true"`. **Alone:** a name on the button (`aria-label`), a visible tooltip with the same words, and the full
  touch target. `title` alone is not enough: it never shows on touch.
- **An icon that carries information** (a warning sign without text) needs 3:1 to its background and a text for screen readers.
- **Direction:** arrows and "back" turn around in right-to-left languages; clocks, check marks and logos do not.
- **No emoji as icons:** they look different on every system and are read aloud by name.
- Logos of other companies are used as their owner publishes them, not redrawn or recolored.

## Example

The example is a file of the marketplace repository (`fixtures/design-patterns/`). It was opened in Chromium and WebKit from 320 to 1280
pixels, light and dark, without an axe finding or sideways scrolling. Take the structure, not the look.

```html file=design-patterns/icons.html
<svg width="0" height="0" hidden>
  <symbol id="icon-download" viewBox="0 0 24 24"><path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" /></symbol>
  <symbol id="icon-bin" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2m-7 0 1 12h8l1-12" /></symbol>
</svg>
<div class="toolbar">
  <button><svg class="icon" aria-hidden="true"><use href="#icon-download" /></svg> Download</button>
  <button class="icon-only" aria-label="Delete the report" title="Delete the report"><svg class="icon" aria-hidden="true"><use href="#icon-bin" /></svg></button>
</div>
<style>
  .toolbar { display: flex; gap: var(--space-3); }
  .toolbar button { display: inline-flex; gap: var(--space-2); align-items: center; font: inherit; min-height: var(--touch-target); padding: 0 var(--space-4); color: var(--color-text); background: var(--color-surface); border: var(--border-width) solid var(--color-text-muted); border-radius: var(--radius-sm); }
  .toolbar .icon-only { padding: 0; min-width: var(--touch-target); justify-content: center; }
  .icon { width: 1.25em; height: 1.25em; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; } /* token-lint: allow an icon grows with its text */
</style>
```
