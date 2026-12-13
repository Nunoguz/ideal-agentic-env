# Typography and composition

Typography is one of the main visual tools. Treat it as a design element, not only as readable text. It must stay
readable and intentional.

## Typography

- **Explore:** variable fonts (weight, width, optical size on scroll or hover), expressive type scales, oversized
  display type, kinetic typography, editorial pairings, custom font combinations, text masking, controlled distortion,
  responsive type compositions, asymmetric text arrangements.
- **Hierarchy from contrast:** contrast of size, weight, width, style and family makes the hierarchy. Oversized type is
  an accent: when everything is big, nothing is.
- **Real text.** Headlines stay text in the DOM (selectable, translatable, read by screen readers), even when they are
  masked, split or distorted. A canvas or SVG rendition is decoration on top, with the text still present.
- **Responsive type** is composed per breakpoint, not only scaled: line breaks, measure and alignment change on purpose.
  Use `clamp()` tokens for fluid sizes and check long words (Turkish, German) at 320 px.
- **Fonts cost performance:** subset, `font-display`, preload only what the first view needs, and limit the number of
  families and axes.

## Composition

- **Vary the sections.** Never repeat the same section composition down the page. Explore asymmetric layouts,
  overlapping and layered elements, full-bleed visuals, split screens, experimental grids, unusual alignments,
  controlled negative space, full-viewport scenes.
- **Coherence while varying.** One grid, one spacing scale and one type system underneath, so variation reads as
  intent, not as noise.
- **Rhythm.** Alternate dense and calm moments. Give the important moments room to breathe; never make the whole page
  shout at once.
- **Mobile is composed, not shrunk.** Different type scales, alternative compositions, touch interaction, image crops
  per breakpoint, a usable navigation.
- **Visual quality checklist:** composition, hierarchy, typography, colour relationships, negative space, contrast,
  depth, texture, lighting, shape language, material, alignment, rhythm, proportion, balance. Complexity is not quality:
  a minimal composition executed precisely can be extraordinary.
