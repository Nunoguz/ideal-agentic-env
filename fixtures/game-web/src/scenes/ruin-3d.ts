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
