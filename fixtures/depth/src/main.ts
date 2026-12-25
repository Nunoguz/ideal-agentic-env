import { createBox } from "./depth/box.ts";
import type { Diorama } from "./depth/diorama.ts";
import { createLayers } from "./depth/layers.ts";

const at = (id: string) => document.getElementById(id)!;
const ends = [createLayers(at("layers")), createBox(at("box").querySelector(".box")!, at("box").querySelector(".views")!)];

at("apart").addEventListener("click", (e) => {
  const apart = at("parts").toggleAttribute("data-apart");
  (e.currentTarget as HTMLElement).setAttribute("aria-pressed", String(apart));
});

// Three.js is loaded when the room comes near, and the page works without it.
let room: Diorama | null = null;
const near = new IntersectionObserver(async ([entry]) => {
  if (!entry!.isIntersecting) return;
  near.disconnect();
  room = (await import("./depth/diorama.ts")).createDiorama(at("diorama"));
  document.body.dataset.room = room ? "scene" : "still";
}, { rootMargin: "50%" });
near.observe(at("diorama"));
at("turn-left").addEventListener("click", () => room?.turn(-0.4));
at("turn-right").addEventListener("click", () => room?.turn(0.4));

// For the tests: what a page does when its component goes away.
Object.assign(globalThis, { __depth: { room: () => room, end: () => (ends.forEach((end) => end()), room?.destroy()) } });
