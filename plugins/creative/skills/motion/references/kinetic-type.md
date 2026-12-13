# Kinetic typography

Type that moves is the most over-used effect on expressive sites. Use it where the words are the experience: a
headline that assembles at the signature moment, a manifesto read line by line, a word that changes to make a point.

## Before animating type

- The Creative direction names kinetic type in its motion language, with the moments it belongs to. One or two moments
  per page, not every heading (`art-direction`'s `references/creative-cliches.md`).
- The text is real text in the DOM, selectable and readable by screen readers and search engines, with its final
  composition styled in CSS. The animation only travels to that composition.
- Fonts are loaded before splitting or measuring (`document.fonts.ready`), or line breaks change under the animation.

## Techniques, lightest first

1. **CSS on whole lines or words** wrapped by hand in the markup (`<span class="line">`), with `transform` and
   `opacity`, staggered with `--motion-stagger` and `calc(var(--i) * var(--motion-stagger))`.
2. **Clip reveals:** a line wrapper with `overflow: hidden` (or `clip-path: inset()`) and the inner line moving up from
   `yPercent: 100`. Reads as editorial, costs little.
3. **GSAP SplitText** for characters or words computed at runtime (responsive line breaks). It is free since GSAP 3.13;
   revert the split on cleanup and keep its accessibility attributes.
4. **Variable-font axes** (`font-variation-settings` or `font-weight` on a variable font) for weight or width that
   responds to scroll or pointer; animate the registered axis, not `font-size`.
5. **SVG or canvas text** only when the effect cannot be done with DOM text; then the same words are in the DOM
   (visually hidden or as the fallback) and the canvas is `aria-hidden`.

## Rules

- **Readable before and after.** The first and last frames are readable; mid-animation unreadability lasts under a
  second and never on body text.
- **Never while reading.** Paragraphs do not animate per word as the user reads them; reveal the block, then hold
  still. No looping marquee of essential content.
- **Screen readers hear the sentence once.** A split element has the full text as its accessible name and the pieces
  hidden from assistive technology; check it in the accessibility tree.
- **Reduced motion.** The text appears in its final composition, with a short fade at most.
- **Layout stays still.** Reserve the final size so the reveal causes no layout shift; animate `font-size` or
  `letter-spacing` never, `transform: scale` sparingly.
- **Language.** Splitting by character breaks scripts that join letters (Arabic) and some emoji; split by word or line
  there. Turkish dotted and dotless i must survive any `text-transform`; test with the real copy.
