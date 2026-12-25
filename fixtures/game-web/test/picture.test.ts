import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3 } from "three";
import { project } from "../src/game/iso.ts";
import { createOrthoCamera, UP } from "../src/game/ortho.ts";
import { createPicture } from "../src/game/picture.ts";
import { courtyards } from "../src/sim/courtyards.ts";

const yard = courtyards[0]!;
const picture = createPicture(yard);

test("the 3D camera shows every place where the drawn picture has it", () => {
  const camera = createOrthoCamera(picture);
  for (let x = 0; x <= yard.size; x++)
    for (let y = 0; y <= yard.size; y++)
      for (const z of [-1, 0, 1, 3]) {
        const p = new Vector3(x, z * UP, y).project(camera);
        const drawn = project(x, y, z);
        assert.ok(Math.abs(((p.x + 1) / 2) * picture.width - picture.origin.x - drawn.x) < 1e-6, `x at ${x}, ${y}, ${z}`);
        assert.ok(Math.abs(((1 - p.y) / 2) * picture.height - picture.origin.y - drawn.y) < 1e-6, `y at ${x}, ${y}, ${z}`);
        assert.ok(Math.abs(p.z) < 1, "between near and far");
      }
});

test("a tap finds its tile, however large the canvas is shown", () => {
  assert.ok(picture.visible.length > 40 && !picture.visible.includes(27), "tile 27 is behind the high middle");
  for (const rect of [{ left: 0, top: 0, width: picture.width, height: picture.height }, { left: 31, top: 212, width: 328, height: (328 * picture.height) / picture.width }])
    for (const tile of picture.visible) {
      const { x, y } = picture.windowPoint(rect, tile);
      assert.equal(picture.tileAt(rect, x, y), tile);
    }
  assert.equal(picture.tileAt({ left: 0, top: 0, width: 100, height: 100 }, 1, 99), -1);
});
