# Framework lifecycle: React, Vue, Next and Nuxt

Animation code touches `window`, measures layout and registers listeners, so it runs on the client, after mount, and
is undone on unmount. Most motion bugs in single-page apps are lifecycle bugs: duplicated triggers after navigation,
leaks, hydration mismatches and content left hidden.

## React

- **GSAP:** `useGSAP` from `@gsap/react`. Everything created inside its callback (tweens, timelines, ScrollTriggers,
  `matchMedia`, SplitText) is reverted on unmount. Pass a `scope` ref so selector text only matches inside the
  component.

  ```tsx
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    gsap.from(".card", { y: motion.distance.sm, opacity: 0, stagger: motion.stagger });
  }, { scope: root, dependencies: [items.length] });
  ```

  Handlers created later (on click) are wrapped with `contextSafe` so they are reverted too. Without `@gsap/react`,
  use `useLayoutEffect` (or `useEffect`) with `const ctx = gsap.context(() => { … }, root); return () => ctx.revert();`.
- **Strict mode** runs effects twice in development. Correct cleanup makes that harmless; a duplicated animation in
  development means cleanup is missing.
- **Per-frame values** never go into React state. Use refs, GSAP's `quickSetter`/`quickTo`, or Motion's motion values.
- **Motion:** component-scoped; `AnimatePresence` needs a stable `key` on the child that leaves.

## Vue

- Create animations in `onMounted` (template refs exist then) and revert them in `onScopeDispose` or `onUnmounted`.
  A composable that uses `onScopeDispose` also cleans up when used inside `effectScope`.

  ```ts
  export function useReveal(root: Ref<HTMLElement | null>) {
    let ctx: gsap.Context | undefined;
    onMounted(() => {
      ctx = gsap.context(() => {
        gsap.from(".card", { y: motion.distance.sm, opacity: 0, stagger: motion.stagger });
      }, root.value!);
    });
    onScopeDispose(() => ctx?.revert());
  }
  ```

- Hold library instances (Lenis, Rive, a timeline) in `shallowRef` or a plain variable, never in a deep `ref`: Vue's
  proxies break them and cost performance.
- `<Transition>` and `<TransitionGroup>` cover simple enter and leave; their JavaScript hooks (`@enter`, `@leave` with
  `done`) can call GSAP. Never let a CSS transition class and GSAP animate the same property.
- `v-if` toggles mount and unmount: the composable's cleanup runs each time. `v-show` does not; refresh ScrollTrigger
  after it changes layout.

## Next.js (App Router)

- Animation components are client components (`"use client"`). Keep the page and its text in server components and
  wrap only the animated part.
- No `window`, `document` or `matchMedia` at module level or during render: only inside effects or `useGSAP`.
  Register GSAP plugins in a client module, guarded with `typeof window !== "undefined"` if the module can be imported
  on the server.
- The server HTML must equal the first client render. Do not read `prefers-reduced-motion` or the viewport during
  render; decide in an effect, or with CSS media queries.
- Route changes keep the layout mounted: triggers in a layout must refresh (`ScrollTrigger.refresh()`) after the page
  changes, and page-level triggers are reverted by the page's cleanup.
- Heavy animation code loads with `next/dynamic` (`ssr: false` only from a client component) or a dynamic `import()`
  inside the effect.

## Nuxt

- Wrap browser-only components in `<ClientOnly>` or name them `*.client.vue`; register plugins in a
  `plugins/*.client.ts` file.
- `import.meta.client` guards code that may run on the server.
- `motion-v` and `lenis` have Nuxt integrations (`motion-v/nuxt`; Lenis ships Vue and Nuxt entries, see its README); prefer them to hand wiring.
- Page transitions: Nuxt's `pageTransition` with JavaScript hooks, or a layout-level GSAP timeline; refresh
  ScrollTrigger in the `page:finish` hook.

## Content and SSR

- Main content is visible in the server HTML. Hide it for a reveal from JavaScript (`gsap.set`, `from` tweens) after
  hydration, or with a class the client adds (`html.js .reveal { opacity: 0 }`), so no script means visible content.
- **In a Vue SFC with `<style scoped>`, write `:global(html.js .reveal)`,** or put the rule in a global stylesheet.
  `:global(html.js) .reveal` compiles to a bare `html.js { … }` and hides the whole page (C7 Vue trial).
- Add a failsafe to any CSS that hides content for a script, so a late or failed script cannot leave it hidden:
  `animation: ev-show 0s 2.5s forwards` with `@keyframes ev-show { to { opacity: 1; } }`. experience-verify fails a
  first frame that is one flat colour.
- Measure after layout settles: after fonts (`document.fonts.ready`) and images with known sizes. Re-measure on resize
  through ScrollTrigger's own refresh, not a custom resize listener.
