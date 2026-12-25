// A camera behind the player. It belongs to the drawing: the simulation gets directions on the map and never learns where it stands.
import { MathUtils, type PerspectiveCamera } from "three";

type Vec = { x: number; y: number; z: number };
type Way = { x: number; y: number };

const DISTANCE = 6;
const LOWEST = -0.2; // radians. Below that it looks out of the ground
const HIGHEST = 1.2;

/** `freeWay` tells how much of the way between two places is free of walls, 0 to 1. */
export function createFollowCamera(camera: PerspectiveCamera, face: { x: number; z: number }, freeWay: (from: Vec, to: Vec) => number) {
  let around = 0;
  let above = 0;
  let away = 0;
  let height = 0;
  const reset = () => {
    around = Math.atan2(-face.x, -face.z);
    above = 0.35;
    away = DISTANCE;
    height = NaN;
  };
  reset();
  return {
    reset,
    turn({ x, y }: Way): void {
      around -= x;
      above = MathUtils.clamp(above + y, LOWEST, HIGHEST);
    },
    /** A direction on the screen becomes one on the map: up is away from the camera. */
    onMap: ({ x, y }: Way) => ({ x: x * Math.cos(around) - y * Math.sin(around), z: -x * Math.sin(around) - y * Math.cos(around) }),
    /** Once for every picture. `head` is where it looks. */
    follow(head: Vec, ms: number): void {
      // Stairs shake the picture when the height follows at once. The time counts and not the pictures, as in the rules.
      height = Number.isNaN(height) || Math.abs(head.y - height) > 3 ? head.y : MathUtils.damp(height, head.y, 12, ms / 1000);
      const eye = { x: head.x, y: height, z: head.z };
      const level = Math.cos(above);
      const at = (d: number) => ({ x: eye.x + Math.sin(around) * level * d, y: eye.y + Math.sin(above) * d, z: eye.z + Math.cos(around) * level * d });
      // In front of a wall at once, or it is seen from inside. Back again slowly, or the picture jumps at every pillar.
      const free = DISTANCE * freeWay(eye, at(DISTANCE));
      away = free < away ? free : MathUtils.damp(away, free, 4, ms / 1000);
      const place = at(Math.max(0.3, away));
      camera.position.set(place.x, place.y, place.z);
      camera.lookAt(eye.x, eye.y, eye.z);
      camera.updateMatrixWorld();
    },
  };
}
