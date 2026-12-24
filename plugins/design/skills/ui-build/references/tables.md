# Tables

A table is for comparing values across rows. For reading one item after the other use a list; for one item a list of names and
values (`<dl>`).

## Decide

| Question | Default |
| --- | --- |
| Alignment | Text at the start, numbers at the end with `tabular-nums` and the same number of decimals. Headers like their column |
| Unit | Once, in the header or the total, not in every cell |
| First column | What the row is, as `<th scope="row">`. It stays readable when the rest scrolls |
| Order | The one people need first (newest, largest, open), visible in the header, and kept in the address |
| Lines | Thin rows between lines. No boxes around cells, no stripes and lines together |
| Narrow screens | 1. Leave out columns that matter less. 2. Scroll inside its own frame. 3. A list of cards, when rows are read one by one |
| Actions | One or two visible per row; more in a menu. Name the row in the hidden part of the label |
| Many rows | Pages or "load more" with real links, 20 to 50 rows. Say how many there are |
| Selecting rows | A check box per row with a name, "all on this page", and a bar that says how many are selected and what can be done |

## Pitfalls

- **Text for screen readers only** is positioned, and leaves the scrolling frame: the page gets a sideways scroll of 170 pixels. The frame
  needs `position: relative`.
- **A frame that scrolls but cannot be reached with the keyboard.** Give it `tabindex="0"`, `role="region"` and a name.
- **A sortable header that is only an arrow.** Put a `<button>` in the `<th>` and `aria-sort` on the `<th>` that is in use.
- **`display: block` or `flex` on table parts** takes the table's meaning away from screen readers.
- **Cutting off text with "…"** hides the difference between two long names. Let it wrap; cut off only what can be opened.
- **Empty cells:** "0", "unknown" and "does not apply" are different. Write which one.
- **The four states belong to the table:** headers stay while loading, "no orders yet" and "no orders for this filter" are two texts, and an
  error does not remove rows that are there.

## Example

The example is a file of the marketplace repository (`fixtures/design-patterns/`). It was opened in Chromium and WebKit from 320 to 1280
pixels, light and dark, without an axe finding or sideways scrolling. Take the structure, not the look.

```html file=design-patterns/table.html
<section class="table-block" aria-labelledby="orders-title">
  <h2 id="orders-title">Orders this week</h2>
  <div class="scroll" role="region" aria-labelledby="orders-title" tabindex="0">
    <table>
      <thead>
        <tr>
          <th scope="col">Customer</th>
          <th scope="col">Status</th>
          <th scope="col" aria-sort="descending" class="number"><button>Amount <span aria-hidden="true">▼</span></button></th>
          <th scope="col"><button>Ordered</button></th>
          <th scope="col"><span class="visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Harbour Bakery and Tea Room of the Lower Town</th>
          <td>Sent</td>
          <td class="number">1,240.00</td>
          <td><time datetime="2026-12-22">22 Dec</time></td>
          <td><button>Cancel <span class="visually-hidden">the order of Harbour Bakery</span></button></td>
        </tr>
        <tr>
          <th scope="row">Mill Street School</th>
          <td>Open</td>
          <td class="number">86.50</td>
          <td><time datetime="2026-12-23">23 Dec</time></td>
          <td><button>Cancel <span class="visually-hidden">the order of Mill Street School</span></button></td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colspan="2">Total of 2 orders, in EUR</th>
          <td class="number">1,326.50</td>
          <td colspan="2"></td>
        </tr>
      </tfoot>
    </table>
  </div>
</section>
<style>
  .scroll { position: relative; overflow-x: auto; border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); }
  .scroll table { border-collapse: collapse; width: 100%; }
  .scroll :is(th, td) { padding: var(--space-3) var(--space-4); text-align: start; vertical-align: top; border-block-end: var(--border-width) solid var(--color-border); }
  .scroll thead th { background: var(--color-surface); white-space: nowrap; }
  .scroll tbody th { font-weight: var(--weight-regular); min-width: 14ch; }
  .scroll .number { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .scroll tfoot :is(th, td) { font-weight: var(--weight-bold); border-block-end: 0; }
  .scroll button { font: inherit; color: var(--color-accent); background: none; border: 0; padding: 0; min-height: var(--space-5); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; } /* token-lint: allow the usual way to hide text from the eye only */
</style>
```
