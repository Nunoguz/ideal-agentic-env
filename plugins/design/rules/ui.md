# UI rules (design)

Read `DESIGN.md` before building or changing UI. It holds the design direction, the tokens and the clichés to avoid. If it does not exist, stop and suggest `/design:design-direction`.

- **Tokens only.** Colors, spacing, font sizes, letter spacing, radii, shadows and durations come from the token file (CSS custom properties such as `var(--color-surface)`, `var(--space-3)` on the web; the theme module in React Native). No literal hex/rgb/hsl colors or px/rem sizes in components, and no bare numbers in React Native styles (`padding: 16`). Media queries cannot read `var()`, so their lengths repeat a breakpoint token (`--bp-md`). `token-lint` enforces all of this in verify and CI; a justified exception is `token-lint: allow <reason>` on that line.
- **Every data view has four states:** loading (skeleton or spinner with a label), empty (what it means plus the next action), error (what happened plus a retry), and populated. Partial data and long content (long names, many items) must not break the layout.
- **Keyboard and focus:** everything works with a keyboard alone, the focus indicator is visible and uses the focus token, the tab order follows the visual order, and dialogs trap and restore focus.
- **Contrast:** text against its background meets WCAG 2.2 AA (4.5:1 for body text, 3:1 for large text and UI components) in light and dark mode.
- **Responsive:** layouts work from 320 px wide up; no horizontal scroll at 375 px; touch targets are at least 24×24 px (44×44 preferred).
- **Dark mode** is designed, not inverted: use the semantic tokens that switch with the color scheme.
- **Copy:** labels say what happens ("Save loan", not "Submit"); errors say how to fix the problem; no lorem ipsum in shipped UI.
- **Microinteractions:** pending buttons show progress and cannot double-submit; destructive actions confirm or offer undo.

## Motion and touch feedback

- **Motion tokens only:** durations and easings come from the tokens. Animation explains a change (where something came from or went); it never delays input or hides the result.
- **Reduced motion:** honor the system setting (`prefers-reduced-motion` on the web, `useReducedMotion` or `AccessibilityInfo.isReduceMotionEnabled` in React Native) by removing non-essential animation and shortening the rest. The end state is the same with and without motion.
- **Feedback within 100 ms:** every press, click or touch shows a visible response (a pressed state, a ripple, a selected item) within 100 ms, before any network round trip. Anything slower than about a second shows progress.
- **Haptics and sound are options:** use them for meaningful moments (a confirmed action, an error), never on every touch, never as the only signal, and give each a setting to turn it off. Sound is off by default outside games and media.
