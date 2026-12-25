// Moves the layers of a stage with the pointer and the scroll position. Only three numbers are written, once for each picture;
// CSS does the rest, so there is one place for the distances and no library.

/** Returns the clean-up. In React: useEffect(() => createLayers(ref.current!), []). In Vue: call it in onMounted, and the result in onBeforeUnmount. */
export function createLayers(stage: HTMLElement): () => void {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const all = new AbortController();
  const { signal } = all;
  const to = { x: 0, y: 0 };
  const now = { x: 0, y: 0 };
  let seen = false;
  let asked = 0;
  let last = 0;

  const ask = () => {
    if (!asked && seen && !calm.matches) asked = requestAnimationFrame(draw);
  };
  function draw(at: number): void {
    const ms = Math.min(50, at - (last || at - 16));
    asked = 0;
    // Counted in time, so that it is as fast at 120 pictures a second as at 60.
    const part = 1 - Math.exp(-ms / 120);
    now.x += (to.x - now.x) * part;
    now.y += (to.y - now.y) * part;
    const box = stage.getBoundingClientRect(); // read before anything is written
    stage.style.setProperty("--x", now.x.toFixed(4));
    stage.style.setProperty("--y", now.y.toFixed(4));
    stage.style.setProperty("--scroll", Math.max(-1, Math.min(1, -box.top / box.height)).toFixed(4));
    const moves = Math.abs(to.x - now.x) + Math.abs(to.y - now.y) > 0.002;
    last = moves ? at : 0;
    if (moves) ask(); // otherwise it stands still, and nothing runs
  }
  const still = () => {
    cancelAnimationFrame(asked);
    asked = 0;
    for (const name of ["--x", "--y", "--scroll"]) stage.style.removeProperty(name);
  };

  // A finger scrolls: only a mouse or a pen moves the layers directly.
  stage.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const box = stage.getBoundingClientRect();
    to.x = 1 - ((e.clientX - box.left) / box.width) * 2;
    to.y = 1 - ((e.clientY - box.top) / box.height) * 2;
    ask();
  }, { signal });
  stage.addEventListener("pointerleave", () => {
    to.x = to.y = 0;
    ask();
  }, { signal });
  addEventListener("scroll", ask, { signal, passive: true });
  calm.addEventListener("change", () => (calm.matches ? still() : ask()), { signal });
  const eye = new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    ask();
  });
  eye.observe(stage);
  return () => {
    all.abort();
    eye.disconnect();
    still();
  };
}
