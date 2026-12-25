# 3D: drawing within a budget

A picture costs draw calls (work for the processor), triangles and pixels (work for the graphics card) and texture memory (a phone closes the page when it is full). `game-check` compares the first, second and last with `game.check.budget` along every recording, looking in four directions once a second. Pixels it cannot judge: that needs a real phone.

| Budget | A start for phones | The example |
| --- | --- | --- |
| `drawCalls` | 100 | 15 |
| `triangles` | 200 000 | 20 000 |
| `textureMb` | 64 | 16, nearly all of it the shadow map |

These are starting points and not measured limits. Set the budget a little above what the level needs today, and raise it only with a look at a real phone.

## The scene

```ts file=game-web/src/scenes/ruin-3d.ts
// Draws the ruin: the model from tools/level.mjs, with everything that moves put where the simulation says.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { costOf, type Cost } from "../game/cost.ts";
import { createCrowd } from "../game/crowd.ts";
import { createSharpness } from "../game/sharpness.ts";
import { FEET } from "../sim/physics.ts";
import { placeOfLift, type Climb, type Ruin } from "../sim/ruin.ts";

const DETAIL = 32; // metres. Farther away a tree is a few pixels high

export type View = Awaited<ReturnType<typeof createView>>;
export async function createView(ruin: Ruin, url: string) {
  const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 2, powerPreference: "high-performance" }); // dense pixels need no smoothing
  const textures = new KTX2Loader().detectSupport(renderer);
  const model = (await new GLTFLoader().setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder).loadAsync(url)).scene;
  textures.dispose(); // its workers are only needed for loading

  const scene = new THREE.Scene();
  const sky = 0xa9c4c9;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 30, 95); // hides where the world ends, and with it `far` can be near
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  scene.add(model);
  scene.updateMatrixWorld();
  const thing = <T extends THREE.Object3D>(name: string): T => {
    const found = model.getObjectByName(name);
    if (!found) throw new Error(`${url} has no "${name}"`);
    return found as T;
  };
  const crowd = createCrowd(thing<THREE.InstancedMesh>("many-pine"), thing<THREE.InstancedMesh>("many-pine-far"), DETAIL);
  const crates = ruin.crates.map((_, i) => thing(`crate-${i}`));
  const lifts = ["lift-bridge", "lift-tower"].map((name) => thing(name));
  const embers = ruin.embers.map((_, i) => thing(`ember-${i}`));

  // The size of a crate and of a lift is in the model: only place and turn come from the rules.
  const paint = (color: number) => new THREE.MeshLambertMaterial({ color });
  const player = new THREE.Group();
  const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.55, 4, 12), paint(0x35506b));
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8).translate(0, 0.36, 0.2), paint(0xf2d3a8));
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.5, 12).translate(0, 0.78, 0), paint(0xb5472f));
  player.add(coat, face, hat);
  // A round shadow straight below. In a jump it is the only thing that shows where the player will land.
  const shade = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false }));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.1, 10).translate(0, 1.4, 0), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  flame.position.set(ruin.beacon.x, ruin.beacon.y, ruin.beacon.z);
  scene.add(player, shade, flame);

  scene.add(new THREE.HemisphereLight(0xdcefff, 0x4d5a45, 1.8));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.position.set(18, 30, 6);
  sun.target.position.set(0, 0, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 5, far: 70 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const made = new Map<THREE.Material, THREE.Material>();
  const matt = (from: THREE.MeshStandardMaterial) => {
    const { map, color, emissive, vertexColors, side } = from;
    const to = made.get(from) ?? new THREE.MeshLambertMaterial({ map, color, emissive, vertexColors, side });
    made.set(from, to);
    return to;
  };
  // Only what never moves throws a shadow, so the shadow map is drawn once and not in every picture. The forest is too far below.
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    // The loader makes materials for metal and gloss. Stone and leaves look the same without, for a good part of the time.
    if (o.material instanceof THREE.MeshStandardMaterial) o.material = matt(o.material);
    o.receiveShadow = true;
    o.castShadow = !(o instanceof THREE.InstancedMesh) && ![...crates, ...lifts, ...embers].includes(o);
  });
  renderer.shadowMap.enabled = true;
  sun.shadow.autoUpdate = false;
  const shadows = () => (sun.shadow.needsUpdate = true);
  renderer.domElement.addEventListener("webglcontextrestored", shadows);

  const mix = (a: number, b: number, part: number) => a + (b - a) * part;
  const [from, to] = [new THREE.Quaternion(), new THREE.Quaternion()];
  let facing = Math.atan2(ruin.face.x, ruin.face.z);

  /** Everything between two states. Without a run it shows the start. */
  function put(before: Readonly<Climb> | null, now: Readonly<Climb> | null, part: number, groundUnder: (at: THREE.Vector3) => number | null): void {
    const p = now?.player ?? { ...ruin.start, y: ruin.start.y + FEET, vx: 0, vz: 0 };
    const q = before?.player ?? p;
    // After a fall the player is somewhere else: no flight between the two places.
    const f = Math.abs(p.y - q.y) + Math.abs(p.z - q.z) + Math.abs(p.x - q.x) > 1 ? 1 : part;
    player.position.set(mix(q.x, p.x, f), mix(q.y, p.y, f), mix(q.z, p.z, f));
    if (p.vx * p.vx + p.vz * p.vz > 0.2) facing = Math.atan2(p.vx, p.vz);
    player.rotation.y = facing;
    const ground = groundUnder(player.position);
    shade.visible = ground !== null;
    shade.position.set(player.position.x, (ground ?? 0) + 0.03, player.position.z);
    crates.forEach((o, i) => {
      const b = now?.crates[i];
      const a = before?.crates[i] ?? b;
      if (!a || !b) return;
      o.position.set(mix(a.x, b.x, f), mix(a.y, b.y, f), mix(a.z, b.z, f));
      o.quaternion.slerpQuaternions(from.fromArray(a.turn), to.fromArray(b.turn), f);
    });
    if (now && before)
      lifts.forEach((o, i) => {
        const [a, b] = [placeOfLift(ruin, i, before.lifts[i]!), placeOfLift(ruin, i, now.lifts[i]!)];
        o.position.set(mix(a.x, b.x, part), mix(a.y, b.y, part), mix(a.z, b.z, part));
      });
    embers.forEach((o, i) => (o.visible = !now?.taken[i]));
    flame.visible = Boolean(now?.won);
  }

  return {
    canvas: renderer.domElement,
    camera,
    put,
    player: player.position as Readonly<THREE.Vector3>,
    /** The first picture compiles the shaders. Done here it does not stop the first second of the game. */
    async prepare(): Promise<void> {
      shadows();
      await renderer.compileAsync(scene, camera);
    },
    size(width: number, height: number): void {
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.fov = width < height ? 75 : 60; // the angle is the upright one: a phone held upright would see a slit
      camera.updateProjectionMatrix();
    },
    /** After a picture of the running game, with the time since the one before. */
    pace: createSharpness(Math.min(devicePixelRatio, 2), (ratio) => renderer.setPixelRatio(ratio)).picture,
    draw(): Cost {
      crowd.update(camera);
      renderer.render(scene, camera);
      return costOf(renderer, scene);
    },
    loop: (each: (now: number) => void) => renderer.setAnimationLoop(each),
  };
}
```

## Many of the same thing

```ts file=game-web/src/game/crowd.ts
// Hundreds of the same thing in two draw calls: the near ones with all triangles, the far ones with few, and those outside the
// picture not at all.
import { Frustum, Matrix4, Sphere, Vector3, type Camera, type InstancedMesh } from "three";

export function createCrowd(near: InstancedMesh, far: InstancedMesh, distance: number) {
  const places = Array.from({ length: near.count }, (_, i) => {
    const place = new Matrix4();
    near.getMatrixAt(i, place);
    return place;
  });
  near.geometry.computeBoundingSphere();
  const balls = places.map((place) => new Sphere().copy(near.geometry.boundingSphere!).applyMatrix4(place).applyMatrix4(near.matrixWorld));
  // Three.js asks for the whole crowd whether it is in the picture. Here every single one is asked.
  near.frustumCulled = far.frustumCulled = false;
  const frustum = new Frustum();
  const view = new Matrix4();
  const eye = new Vector3();
  return {
    update(camera: Camera): void {
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      eye.setFromMatrixPosition(camera.matrixWorld);
      near.count = far.count = 0;
      balls.forEach((ball, i) => {
        if (!frustum.intersectsSphere(ball)) return;
        const mesh = ball.center.distanceTo(eye) < distance ? near : far;
        mesh.setMatrixAt(mesh.count++, places[i]!);
      });
      near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
    },
  };
}
```

For a single large thing `THREE.LOD` is enough. For things that never change their distance leave it out.

## A device that cannot keep up

Pixels are the cost that differs most between devices, and a phone gets slower when it is hot. So the game watches its own pictures and draws fewer pixels when they take too long. It goes back when that does not help: a phone that saves power shows 30 pictures a second whatever is drawn. Texts are HTML and stay sharp.

```ts file=game-web/src/game/sharpness.ts
// Fewer pixels when a device cannot keep up: a weak phone, or a good one that got hot. The rules never notice.
const SLOW = 24; // milliseconds for a picture. 60 a second are 17, 30 are 33
const LEAST = 0.5; // pixels of the picture for one of the page
const WATCH = 700; // milliseconds

/** `use` gets the pixel ratio, at once and at every change. Call `picture` with the time between two pictures of a running game. */
export function createSharpness(best: number, use: (ratio: number) => void) {
  let ratio = best;
  let before: { ratio: number; ms: number } | null = null;
  let done = false;
  let times: number[] = [];
  use(ratio);
  const change = (to: number) => use((ratio = to));
  return {
    picture(ms: number): void {
      if (done || ms > 1000) return; // a pause, not a picture
      times.push(ms);
      if (times.length < 5 || times.reduce((a, b) => a + b, 0) < WATCH) return;
      // The mean without the longest, so that a single stumble does not count. Not the middle one: a device that is too slow often shows
      // a short and a long picture in turn, and then the middle one looks fine.
      const mean = (times.reduce((a, b) => a + b, 0) - Math.max(...times)) / (times.length - 1);
      times = [];
      if (before && mean > before.ms * 0.9) {
        // Fewer pixels did not help: the screen shows only 30 pictures (a phone that saves power), or something else is slow.
        done = true;
        change(before.ratio);
      } else if (mean > SLOW && ratio > LEAST) {
        before = { ratio, ms: mean };
        change(Math.max(LEAST, ratio * 0.7));
      } else before = null;
    },
  };
}
```

## What it costs

```ts file=game-web/src/game/cost.ts
// What one picture costs the graphics card. game-check compares it with game.check.budget along every recording.
import { Texture, type CompressedTexture, type Mesh, type Scene, type WebGLRenderer } from "three";

export type Cost = { drawCalls: number; triangles: number; textureMb: number };

/** Right after renderer.render(). The size of a texture is what it takes on the card, not what was downloaded. */
export function costOf(renderer: WebGLRenderer, scene: Scene): Cost {
  const textures = new Set<Texture>();
  let bytes = 0;
  scene.traverse((o) => {
    for (const material of [(o as Mesh).material ?? []].flat()) for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    const map = (o as { shadow?: { map?: { width: number; height: number } | null } }).shadow?.map;
    if (map) bytes += map.width * map.height * 4;
  });
  for (const t of textures) {
    if ((t as CompressedTexture).isCompressedTexture) for (const level of (t as CompressedTexture).mipmaps ?? []) bytes += level.data.byteLength;
    else {
      const { width = 0, height = 0 } = (t.image ?? {}) as { width?: number; height?: number };
      bytes += width * height * 4 * (t.generateMipmaps ? 4 / 3 : 1);
    }
  }
  return { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textureMb: bytes / 1048576 };
}
export const most = (a: Cost, b: Cost): Cost => ({ drawCalls: Math.max(a.drawCalls, b.drawCalls), triangles: Math.max(a.triangles, b.triangles), textureMb: Math.max(a.textureMb, b.textureMb) });
```

The hook gives it to the check as `cost(recording)`, see `games/ruin.ts` in `3d-camera.md`.

## What goes wrong

| Seen | Reason |
| --- | --- |
| Hundreds of draw calls | One mesh for each object. Join by material (the level tool does), use instances for copies |
| Copies disappear at the edge of the picture, or are drawn although nobody sees them | Three.js asks once for all instances. Ask for each one, as above |
| Slow although nothing moves | The shadow map is drawn in every picture. Only still things throw shadows: `shadow.autoUpdate = false` and draw it once |
| Slow in a large window, fast in a small one | Too many pixels: pixel ratio at most 2, no smoothing on dense screens, simpler materials (`MeshLambertMaterial` for stone and leaves), no full-screen effects |
| The game stops when something is seen for the first time | Its shader is compiled now. `compileAsync` before the start |
| The page is closed on a phone | Texture memory. KTX2, smaller sizes, and `dispose()` for what is gone |
| Everything is black after coming back to the tab | The context was lost. Three.js brings its own things back, a shadow map that is drawn once has to be asked for again |
| The far ground flickers | `near` is too small for `far`. Fog hides the end of the world and lets `far` be nearer |
| Things move in jerks on a fast screen | Draw between the last two states. After a jump to another place do not |

Characters with a skeleton: `AnimationMixer` runs with the time of the drawing and only shows what the state says (stands, runs, jumps, falls). A hit is decided in the rules, never by a frame of an animation. The example has no skinned character: this part is not tested here.
