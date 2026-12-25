// Shows the room on a web page. It is drawn when something changed, and never otherwise.
import { WebGLRenderer } from "three";
import { createRoom } from "../scene/room.ts";

export type Diorama = { turn(by: number): void; info(): { calls: number; drawn: number }; destroy(): void };

/** Null when there is no WebGL 2. The still picture under the canvas then stays, as it does when WebGL is lost later. */
export function createDiorama(stage: HTMLElement): Diorama | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  const { domElement: canvas } = renderer;
  canvas.setAttribute("aria-hidden", "true"); // the sentence under it says the same
  renderer.shadowMap.enabled = true;
  const room = createRoom();
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let asked = 0;
  let last = 0;
  let drawn = 0;
  let seen = true;
  const ask = () => {
    if (!asked && seen) asked = requestAnimationFrame(draw);
  };
  function draw(at: number): void {
    asked = 0;
    const goesOn = room.move(last ? Math.min(50, at - last) : 16, calm.matches);
    renderer.render(room.scene, room.camera);
    drawn++;
    last = goesOn ? at : 0;
    if (goesOn) ask();
  }

  const size = new ResizeObserver(([entry]) => {
    const { width, height } = entry!.contentRect;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    room.size(width, height);
    ask();
  });
  const eye = new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    ask();
  });
  const destroy = () => {
    canvas.removeEventListener("webglcontextlost", destroy);
    cancelAnimationFrame(asked);
    size.disconnect();
    eye.disconnect();
    room.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
  canvas.addEventListener("webglcontextlost", destroy); // back to the still picture
  stage.append(canvas);
  size.observe(stage);
  eye.observe(stage);
  return {
    turn(by) {
      room.turn(by);
      ask();
    },
    info: () => ({ calls: renderer.info.render.calls, drawn }),
    destroy,
  };
}
