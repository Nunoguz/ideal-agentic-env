# Charts

First ask what the reader decides with it. One number that matters is a large number with its change, not a chart. Up to about ten exact values
are a table.

## Which form

| The question | Form |
| --- | --- |
| How did it change? | Line; one point per period, the last one possibly unfinished and marked as such |
| Which is larger? | Bars, sorted by value, horizontal when names are long. The axis starts at 0 |
| What is it made of? | One stacked bar; for two or three parts. Not a pie with many slices |
| Does one depend on the other? | Points |
| How is it spread? | Bars per range, or points; an average alone hides it |
| Is it on target? | A bar with a mark at the target |

No second axis with another unit: the crossing of two lines then means nothing. Two charts under each other show the same.

## Rules

- **The title says what there is to see** ("Deliveries got slower in November"), the line below what is measured, the unit and the period.
- **Names at the lines,** not in a legend, up to about six series. More: gray all but one, or small charts side by side.
- **Colors:** `--chart-1` to `--chart-6`, always in this order, and the same series has the same color on every page. Success, warning and danger
  keep their own tokens. `contrast-check` compares the chart colors with the surface (list them in `DESIGN.md` with minimum 3) and with each
  other as people with color blindness see them.
- **Never color alone:** a dash, a shape at the point, or the name at the line.
- **Text has the color of text,** not of the line.
- **Quiet lines behind:** a few horizontal ones, no frame, no 3D, no shadow.
- **Numbers** in the reader's language (`Intl.NumberFormat`), rounded to what matters.
- **Gaps** in the data are gaps, not zeros and not a line drawn across.

## Pitfalls

- **Text in an SVG shrinks with the picture.** Drawn for a desktop, the labels were 7 pixels high on a phone, and no automatic check says so. Draw it
  for the narrow width, limit `max-width`, and look at the small screenshot.
- **A picture without its numbers.** `role="img"` with a name for the whole, and the data as a table below or behind a button.
- **Values only in a tooltip** do not exist on a touch screen, with a keyboard or on paper.
- **Animation of values** delays reading, and must stop with reduced motion.
- **A library for one small chart** costs more than the page. SVG by hand is enough for a line or some bars; for zooming, many points or many
  charts take the library the project has.

## Example

The example is a file of the marketplace repository (`fixtures/design-patterns/`). It was opened in Chromium and WebKit from 320 to 1280
pixels, light and dark, without an axe finding or sideways scrolling. Take the structure, not the look.

```html file=design-patterns/chart.html
<figure class="chart">
  <figcaption>
    <h2 id="chart-title">Deliveries got slower in November, repairs did not</h2>
    <p id="chart-text">Average days until done, per month, 2026</p>
  </figcaption>
  <svg viewBox="0 0 360 240" role="img" aria-labelledby="chart-title chart-text">
    <g class="grid">
      <path d="M24 210H270M24 150H270M24 90H270M24 30H270" />
      <text x="16" y="214" text-anchor="end">0</text>
      <text x="16" y="154" text-anchor="end">2</text>
      <text x="16" y="94" text-anchor="end">4</text>
      <text x="16" y="34" text-anchor="end">6</text>
      <text x="0" y="12">days</text>
      <text x="40" y="232" text-anchor="middle">Sep</text>
      <text x="115" y="232" text-anchor="middle">Oct</text>
      <text x="190" y="232" text-anchor="middle">Nov</text>
      <text x="265" y="232" text-anchor="middle">Dec</text>
    </g>
    <path class="line one" d="M40 150L115 147L190 60L265 69" />
    <path class="line two" d="M40 120L115 123L190 117L265 120" />
    <circle class="dot one" cx="265" cy="69" r="4" />
    <rect class="dot two" x="261" y="116" width="8" height="8" />
    <text class="label" x="276" y="73">Deliveries</text>
    <text class="label" x="276" y="124">Repairs</text>
  </svg>
  <details>
    <summary>The same numbers as a table</summary>
    <table>
      <thead><tr><th scope="col">Days</th><th scope="col">Sep</th><th scope="col">Oct</th><th scope="col">Nov</th><th scope="col">Dec</th></tr></thead>
      <tbody>
        <tr><th scope="row">Deliveries</th><td>2.0</td><td>2.1</td><td>5.0</td><td>4.7</td></tr>
        <tr><th scope="row">Repairs</th><td>3.0</td><td>2.9</td><td>3.1</td><td>3.0</td></tr>
      </tbody>
    </table>
  </details>
</figure>
<style>
  .chart { margin: 0; max-width: var(--content-narrow); }
  .chart :is(h2, p) { margin: 0; }
  .chart figcaption p { color: var(--color-text-muted); margin-block-end: var(--space-3); }
  .chart svg { display: block; width: 100%; max-width: 28rem; height: auto; font: var(--weight-regular) var(--text-sm) var(--font-sans); } /* token-lint: allow drawn for a phone; text in an SVG shrinks and grows with it */
  .chart text { fill: var(--color-text-muted); }
  .chart .label { fill: var(--color-text); font-weight: var(--weight-medium); } /* text has the color of text; the line has the color */
  .chart .grid path { stroke: var(--color-border); fill: none; }
  .chart .line { fill: none; stroke-width: 2.5; stroke-linejoin: round; }
  .chart .line.one { stroke: var(--chart-1); }
  .chart .line.two { stroke: var(--chart-2); stroke-dasharray: 6 4; } /* a second sign besides the color */
  .chart .dot.one { fill: var(--chart-1); }
  .chart .dot.two { fill: var(--chart-2); }
  .chart :is(th, td) { padding: var(--space-1) var(--space-3); text-align: end; font-variant-numeric: tabular-nums; }
  .chart :is(th:first-child) { text-align: start; }
</style>
```
