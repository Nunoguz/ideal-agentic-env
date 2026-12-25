// Turns the box to a side with buttons. Dragging is an extra: everything can be seen without it.
const SIDES = { front: 0, right: -90, back: -180, left: -270 } as const;
type Side = keyof typeof SIDES;

export function createBox(box: HTMLElement, controls: HTMLElement): () => void {
  const body = box.querySelector<HTMLElement>(".box-body")!;
  const all = new AbortController();
  const { signal } = all;
  let turn = 0;
  let from: { x: number; turn: number } | null = null;

  /** `degrees` may be more than one round: the box takes the short way. */
  function put(degrees: number): void {
    turn = degrees;
    body.style.setProperty("--turn", `${turn}deg`);
  }
  function show(side: Side): void {
    const way = (((SIDES[side] - turn) % 360) + 540) % 360 - 180;
    put(turn + way);
    box.dataset.view = side;
    // A link on a side that is turned away cannot be seen, so it must not get the focus either.
    for (const name of Object.keys(SIDES)) body.querySelector<HTMLElement>(`.${name}`)!.inert = name !== side;
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === side));
  }
  const nearest = (): Side => {
    const far = (side: Side) => Math.abs((((SIDES[side] - turn) % 360) + 540) % 360 - 180);
    return (Object.keys(SIDES) as Side[]).sort((a, b) => far(a) - far(b))[0]!;
  };

  const buttons = (Object.keys(SIDES) as Side[]).map((side) => {
    const button = document.createElement("button");
    Object.assign(button, { type: "button", value: side, textContent: side[0]!.toUpperCase() + side.slice(1) });
    button.addEventListener("click", () => show(side), { signal });
    controls.append(button);
    return button;
  });
  box.style.touchAction = "pan-y"; // a finger still scrolls the page
  box.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest("a, button")) return;
    from = { x: e.clientX, turn };
    box.setPointerCapture(e.pointerId);
    body.style.transition = "none"; // it follows the finger at once
  }, { signal });
  box.addEventListener("pointermove", (e) => from && put(from.turn + (e.clientX - from.x) / 2), { signal });
  for (const type of ["pointerup", "pointercancel"] as const)
    box.addEventListener(type, () => {
      if (!from) return;
      from = null;
      body.style.transition = "";
      show(nearest());
    }, { signal });
  show("front");
  return () => {
    all.abort();
    for (const b of buttons) b.remove();
  };
}
