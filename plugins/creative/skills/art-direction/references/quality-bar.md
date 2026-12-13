# Creative quality bar

Judge a significant experience against these before calling it done. The `experience-build` skill checks them at the
end; the `creative-critic` agent scores ten of them 1–5 with evidence. Accessibility is tested instead of scored, by
`design:ui-verify` and `experience-verify`.

| Area | Question | Evidence |
| --- | --- | --- |
| Identity | Does the experience have a distinctive identity that matches the Creative direction? | Screenshots next to the concept and keywords |
| Composition | Are the layouts intentional and balanced, and do sections vary without losing coherence? | Desktop and mobile screenshots of every section |
| Typography | Does type carry hierarchy and character, and stay readable at every size? | Screenshots at 375 and 1280 px; long words |
| Motion | Are animations smooth, purposeful and coherent with the motion language? Is nothing moving while people read? | A recording or frames at scroll steps |
| Interaction | Is interacting rewarding, discoverable, and available on touch and keyboard? | Tried with mouse, touch emulation and keyboard |
| Originality | Does it avoid template aesthetics and the clichés in `creative-cliches.md`? | The clichés list, item by item |
| Consistency | Do all sections belong to the same visual world? | A strip of all sections side by side |
| Responsiveness | Does it work and feel designed on mobile, tablet, laptop and large desktop? | Screenshots per breakpoint |
| Performance | Does it stay efficient: bundle, lazy loading, frame rate, no layout shift, no leaks? | Build output, Lighthouse or Playwright numbers |
| Accessibility | Semantic HTML, keyboard, focus, contrast, reduced motion with the same content, nothing only in motion or hover | axe scan, a reduced-motion run, a keyboard run |
| Engineering | Is it maintainable: layers separated, resources cleaned up, existing architecture respected? | The diff |

A visually impressive but unusable experience is incomplete. A technically excellent but generic experience is
incomplete too. Both dimensions matter.

## Honesty

- Never claim visual verification that did not happen. If no browser tool was available, say so and say what was
  checked instead.
- A still screenshot cannot judge motion quality, frame rate, gestures or sound. Say which areas were judged from what.
- Report what was inspected, what was improved, what was verified and what remains.
