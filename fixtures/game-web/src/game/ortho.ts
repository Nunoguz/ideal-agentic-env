// A camera for 3D scenes that shows exactly the picture of iso.ts: 2:1 tiles, no perspective. Then picking and layout are
// the same for a drawn and for a 3D view, and a test can compare the two.
import { OrthographicCamera } from "three";
import { LEVEL, TILE_H, TILE_W } from "./iso.ts";

const SLOPE = Math.asin(TILE_H / TILE_W); // 30 degrees for 2:1. True isometry has 35.3 and tiles that are not 2:1
/** Pixels of the picture for one unit of the scene. */
export const UNIT = TILE_W / Math.SQRT2;
/** The height of one level in the scene. */
export const UP = LEVEL / (UNIT * Math.cos(SLOPE));
/** An upright flat figure looks shorter from above by this factor. */
export const STANDS = Math.cos(SLOPE);

/** Ground x, y and level z become x, z and y of the scene. */
export function createOrthoCamera({ width, height, origin }: { width: number; height: number; origin: { x: number; y: number } }): OrthographicCamera {
  const camera = new OrthographicCamera(-origin.x / UNIT, (width - origin.x) / UNIT, origin.y / UNIT, (origin.y - height) / UNIT, 1, 100);
  const across = Math.cos(SLOPE) / Math.SQRT2;
  camera.position.set(across, Math.sin(SLOPE), across).multiplyScalar(50);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}
