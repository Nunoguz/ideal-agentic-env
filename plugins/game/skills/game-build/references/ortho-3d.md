# 2.5D as a 3D scene: orthographic camera, flat figures

Checked with Three.js 0.187.0, about 134 KB (gzip). The game stays flat: the simulation of `references/isometric.md`, without physics. A game that moves freely in three dimensions is not covered yet.

## The camera

It shows the same 2:1 picture as `iso.ts`, so `pick` and the layout work for both. Then a test can compare them:

```ts file=game-web/src/game/ortho.ts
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
```

Set another angle only together with `TILE_W`, `TILE_H` and `LEVEL`.

## The scene

```ts file=game-web/src/scenes/courtyard-3d.ts
// Draws a courtyard as a 3D scene with flat figures: real light, and the graphics card finds out what is in front.
import * as THREE from "three";
import { createOrthoCamera, STANDS, UNIT, UP } from "../game/ortho.ts";
import type { Picture } from "../game/picture.ts";
import type { Session } from "../game/session.ts";
import { placeOf, placeOfDraught, type Courtyard, type Evening, type Place } from "../sim/courtyard.ts";
import { FIGURE, paint, type Figure } from "./figures.ts";

const TOP = [0x4e6b57, 0x5c7d63, 0x6d9170, 0x80a67f];

export function show(parent: HTMLElement, picture: Picture, yard: Courtyard, session: () => Session<Evening> | null): HTMLCanvasElement {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10201a);
  const camera = createOrthoCamera(picture);
  const still = (tile: number) => placeOf(yard, { from: tile, to: tile, part: 0 });
  const put = (o: THREE.Object3D, p: Place, above = 0) => o.position.set(p.x, p.z * UP + above, p.y);

  // One draw call for all tiles.
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), yard.heights.length);
  yard.heights.forEach((height, i) => {
    const tall = (height + 1) * UP;
    const size = new THREE.Matrix4().makeScale(0.98, tall, 0.98);
    tiles.setMatrixAt(i, size.setPosition((i % yard.size) + 0.5, height * UP - tall / 2, Math.floor(i / yard.size) + 0.5));
    tiles.setColorAt(i, new THREE.Color(TOP[height] ?? TOP.at(-1)));
  });
  tiles.castShadow = tiles.receiveShadow = true;
  scene.add(tiles);

  const texture = (name: Figure) => {
    const made = new THREE.CanvasTexture(paint(name));
    made.colorSpace = THREE.SRGBColorSpace; // without it every picture is too bright
    return made;
  };
  const textures: Record<Figure, THREE.Texture> = { lamplighter: texture("lamplighter"), draught: texture("draught"), lamp: texture("lamp"), lit: texture("lit") };
  // Upright and turned to the camera around the vertical axis only. A THREE.Sprite leans back and its head sinks into the
  // wall behind it. The factor makes up for looking from above.
  const flat = new THREE.PlaneGeometry(FIGURE.width / UNIT, FIGURE.height / UNIT / STANDS).translate(0, FIGURE.height / UNIT / STANDS / 2, 0).rotateY(Math.PI / 4);
  const shade = new THREE.CircleGeometry(0.28, 24).rotateX(-Math.PI / 2);
  const figure = (name: Figure) => {
    // alphaTest, not `transparent`: then figures need no sorting among each other.
    const mesh = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: textures[name], alphaTest: 0.5 }));
    const shadow = new THREE.Mesh(shade, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.position.y = 0.01;
    mesh.add(shadow);
    scene.add(mesh);
    return mesh;
  };

  const lamps = yard.lamps.map((tile) => {
    const mesh = figure("lamp");
    put(mesh, still(tile));
    // Always there, only dark: a light that is added later makes every material compile again, and the game stops for a moment.
    const light = new THREE.PointLight(0xffd27f, 0, 5);
    put(light, still(tile), 1);
    scene.add(light);
    return { mesh, light };
  });
  const player = figure("lamplighter");
  put(player, still(yard.start));
  const draughts = yard.lines.map((line) => {
    const mesh = figure("draught");
    put(mesh, still(line[0]!));
    return mesh;
  });
  const mark = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, z]) => new THREE.Vector3(x! - 0.5, 0.02, z! - 0.5))),
    new THREE.LineBasicMaterial({ color: 0xfff59d }),
  );
  mark.visible = false;
  scene.add(mark);

  scene.add(new THREE.HemisphereLight(0xb3d4ff, 0x33402f, 1.6));
  const moon = new THREE.DirectionalLight(0xdfe9ff, 2);
  const middle = yard.size / 2;
  moon.position.set(middle - 4, 9, middle + 2);
  moon.target.position.set(middle, 0, middle);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  // The default covers 10 units around the target. Shadows outside end at a hard edge.
  Object.assign(moon.shadow.camera, { left: -yard.size, right: yard.size, top: yard.size, bottom: -yard.size, far: 40 });
  moon.shadow.normalBias = 0.03;
  moon.shadow.autoUpdate = false; // only the tiles throw shadows, and they never move: drawn once, not in every picture
  moon.shadow.needsUpdate = true;
  scene.add(moon, moon.target);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  parent.append(renderer.domElement);
  renderer.domElement.addEventListener("webglcontextrestored", () => (moon.shadow.needsUpdate = true));
  new ResizeObserver(() => {
    const scale = Math.min(parent.clientWidth / picture.width, parent.clientHeight / picture.height);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); // three times as sharp costs more than twice the work, and nobody sees it
    renderer.setSize(Math.floor(picture.width * scale), Math.floor(picture.height * scale));
    renderer.render(scene, camera); // a new size empties the canvas
  }).observe(parent);

  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const run = session();
    if (run) {
      const part = run.frame(now - last);
      const { before, world } = run;
      const move = (o: THREE.Object3D, a: Place, b: Place) => put(o, { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, z: a.z + (b.z - a.z) * part });
      move(player, placeOf(yard, before.player), placeOf(yard, world.player));
      world.draughts.forEach((d, i) => move(draughts[i]!, placeOfDraught(yard, before.draughts[i]!), placeOfDraught(yard, d)));
      lamps.forEach(({ mesh, light }, i) => {
        const lit = world.lit.includes(yard.lamps[i]!);
        mesh.material.map = textures[lit ? "lit" : "lamp"];
        light.intensity = lit ? 6 : 0;
      });
      mark.visible = world.target >= 0;
      if (mark.visible) put(mark, still(world.target));
    }
    last = now;
    renderer.render(scene, camera);
  });
  return renderer.domElement;
}
```

## What goes wrong

| Seen | Reason |
| --- | --- |
| The head of a figure disappears in the wall behind it | `THREE.Sprite` leans back with the camera. Use an upright plane that turns around the vertical axis only |
| The figure looks squat | Seen from above, upright things are shorter. Divide the height by `STANDS` |
| A dark or white edge around figures, or figures that hide each other wrongly | `transparent` without sorting. `alphaTest` for hard edges |
| Pictures are too bright | `texture.colorSpace` is missing |
| The game stops for a moment when a lamp goes on | A light was added. Keep all lights in the scene and change `intensity`. Each one costs in every pixel: some ten at most |
| Shadows end at a hard edge, or stripes on the ground | The box of the shadow camera is too small; `normalBias` is missing |
| Slow although nothing moves | The shadow map is drawn in every picture. `shadow.autoUpdate = false` when only still things throw shadows |
| Slow with many tiles | One mesh per tile. Use `InstancedMesh`: one draw call |
| Blurred, or hot on a phone | The pixel ratio: `Math.min(devicePixelRatio, 2)` |

A place in the scene is `(x, level * UP, y)`: the y of the ground is the z of Three.js. Convert in one function only.
