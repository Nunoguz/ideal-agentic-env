// Moving in all directions and looking around: keys, a stick under the thumb, a gamepad, and dragging to turn the camera.
import type { createInput } from "./input.ts";

type Way = { x: number; y: number }; // -1 to 1, y is up on the screen
export type StickBits = { left: number; right: number; up: number; down: number; turnLeft: number; turnRight: number };

const REACH = 48; // pixels from the middle of the stick to its edge
const DEAD_ZONE = 0.2;
const KEYS_TURN = 2; // radians a second
const DRAG_TURNS = 0.006; // radians for a pixel

/** Nothing in the middle, because a worn stick never comes back to 0. From there it starts at 0 and not with a jump. */
export function withDeadZone(x: number, y: number): Way {
  const long = Math.hypot(x, y);
  if (long <= DEAD_ZONE) return { x: 0, y: 0 };
  const f = (Math.min(1, long) - DEAD_ZONE) / (1 - DEAD_ZONE) / long;
  return { x: x * f, y: y * f };
}

/** `picture` takes the fingers: the first one on the left half is the stick, every other one turns the camera. */
export function createStick(input: ReturnType<typeof createInput>, bits: StickBits, picture: HTMLElement, knob: HTMLElement) {
  let stick: { id: number; from: Way; x: number; y: number } | null = null;
  const lookers = new Map<number, Way>();
  let turned: Way = { x: 0, y: 0 };

  picture.addEventListener("pointerdown", (e) => {
    const box = picture.getBoundingClientRect();
    if (e.pointerType !== "mouse" && !stick && e.clientX < box.left + box.width / 2) {
      stick = { id: e.pointerId, from: { x: e.clientX, y: e.clientY }, x: 0, y: 0 };
      Object.assign(knob.style, { left: `${e.clientX - box.left}px`, top: `${e.clientY - box.top}px` });
      knob.hidden = false;
    } else lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    picture.setPointerCapture(e.pointerId); // or it is lost when the finger leaves the picture
  });
  picture.addEventListener("pointermove", (e) => {
    if (stick?.id === e.pointerId) {
      const [x, y] = [(e.clientX - stick.from.x) / REACH, (stick.from.y - e.clientY) / REACH];
      const f = 1 / Math.max(1, Math.hypot(x, y));
      Object.assign(stick, { x: x * f, y: y * f });
      knob.style.setProperty("--x", `${stick.x * REACH}px`);
      knob.style.setProperty("--y", `${-stick.y * REACH}px`);
    }
    const last = lookers.get(e.pointerId);
    if (!last) return;
    turned = { x: turned.x + (e.clientX - last.x) * DRAG_TURNS, y: turned.y + (e.clientY - last.y) * DRAG_TURNS };
    lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  const up = (e: PointerEvent) => {
    lookers.delete(e.pointerId);
    if (stick?.id === e.pointerId) letGo();
  };
  const letGo = () => {
    stick = null;
    knob.hidden = true;
    knob.style.removeProperty("--x");
    knob.style.removeProperty("--y");
  };
  for (const type of ["pointerup", "pointercancel"] as const) picture.addEventListener(type, up);
  const release = () => {
    letGo();
    lookers.clear();
    turned = { x: 0, y: 0 };
    input.release();
  };
  addEventListener("blur", release);

  const pad = () => navigator.getGamepads?.().find((p) => p?.connected);
  const axis = (held: number, less: number, more: number) => (held & more ? 1 : 0) - (held & less ? 1 : 0);
  return {
    release,
    /** Where to go, as seen on the screen. */
    move(held: number): Way {
      const keys = { x: axis(held, bits.left, bits.right), y: axis(held, bits.down, bits.up) };
      if (keys.x || keys.y) return keys;
      if (stick) return withDeadZone(stick.x, stick.y);
      const [x = 0, y = 0] = pad()?.axes ?? [];
      return withDeadZone(x, -y);
    },
    /** How far the camera turns in this picture. Dragging is a way, keys and the right stick are a speed. */
    look(ms: number): Way {
      const axes = pad()?.axes ?? [];
      const right = withDeadZone(axes[2] ?? 0, axes[3] ?? 0);
      const f = (KEYS_TURN * ms) / 1000;
      const way = { x: turned.x + (axis(input.held(), bits.turnLeft, bits.turnRight) + right.x) * f, y: turned.y + right.y * f };
      turned = { x: 0, y: 0 };
      return way;
    },
  };
}
