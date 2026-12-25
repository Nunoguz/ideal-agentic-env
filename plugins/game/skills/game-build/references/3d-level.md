# 3D: a level from a model

The level is made in Blender or a similar program and exported as one `.glb`. A tool in the project turns it into two files: numbers for the rules (`src/sim/…-level.json`) and a small model for drawing (`public/….glb`). Both are committed. So a wall that is seen is the wall that stops the player, tests need no 3D loader, and a diff shows when the rules' part of the level changed.

Names say what an object is, because names survive every export; Blender's custom properties do not unless somebody ticks a box. Write the list into `docs/game/design.md` for whoever builds levels.

```js file=game-web/tools/level.mjs
// Makes a level out of a model: what the rules need goes into src/sim as numbers, what is drawn goes small beside the scene.
// Both come from one file, so a wall is never drawn in one place and solid in another.
//
//   node tools/level.mjs art/ruin.glb src/sim/ruin-level.json src/scenes/ruin.glb
//
// The name of an object in the model says what it is. The part before the first "-" or "." counts, so Blender's ".001" is fine:
//   solid-…     drawn and solid                        collide-…   solid, not drawn
//   many-NAME   the same thing many times, not solid   crate       a box that can be pushed
//   lift-NAME   a slab that moves to lift-NAME-end     ember       to collect
//   start       where the player begins, facing -z     beacon      the goal
//   everything else is only drawn
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshGPUInstancing, KHRONOS_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { cloneDocument, dedup, flatten, join, meshopt, prune, simplifyPrimitive, weld, weldPrimitive } from "@gltf-transform/functions";
import { ktx2 } from "ktx2-encoder/gltf-transform";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const FAR = 0.12; // the part of the triangles that is left in the distance
const round = (n) => Math.round(n * 1e4) / 1e4 + 0;
const vec = ([x, y, z]) => ({ x: round(x), y: round(y), z: round(z) });
const kind = (node) => node.getName().split(/[-.]/)[0];
const apply = (m, [x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);

/** The points and triangles of a mesh, equal points only once. */
function shapeOf(node) {
  const points = [];
  const triangles = [];
  const known = new Map();
  for (const part of node.getMesh().listPrimitives()) {
    const position = part.getAttribute("POSITION");
    const index = part.getIndices();
    for (let i = 0; i < (index ?? position).getCount(); i++) {
      const point = position.getElement(index ? index.getScalar(i) : i, []);
      const key = point.map(round).join();
      if (!known.has(key)) known.set(key, points.push(point) - 1);
      triangles.push(known.get(key));
    }
  }
  return { points, triangles };
}

/** { at, turn, half } when the mesh is a box in any position, or null. A box is solid inside; a mesh is only a skin. */
function boxOf(node) {
  const { points } = shapeOf(node);
  const low = [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i])));
  const high = [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i])));
  if (points.length !== 8 || !points.every((p) => p.every((v, i) => Math.min(v - low[i], high[i] - v) < 1e-4))) return null;
  const size = node.getWorldScale();
  const [x, y, z, w] = node.getWorldRotation();
  return { at: vec(apply(node.getWorldMatrix(), low.map((v, i) => (v + high[i]) / 2))), turn: { ...vec([x, y, z]), w: round(w) }, half: vec(low.map((v, i) => Math.abs(((high[i] - v) / 2) * size[i]))) };
}

/** What the rules need. Throws with everything that is wrong, so that a mistake stops the build and not the player. */
export function rulesOf(doc, name) {
  const wrong = [];
  const nodes = doc.getRoot().listNodes();
  // By name, not by the order in the file: that changes from export to export, and with it every recording.
  const all = (what) => nodes.filter((n) => kind(n) === what).sort((a, b) => (a.getName() < b.getName() ? -1 : 1));
  const one = (what) => {
    const found = all(what);
    if (found.length !== 1) wrong.push(`needs exactly one "${what}", has ${found.length}`);
    return found[0];
  };
  const box = (node) => {
    const found = node.getMesh() && boxOf(node);
    if (!found) wrong.push(`"${node.getName()}" has to be a box`);
    return found || { at: vec([0, 0, 0]), half: vec([0, 0, 0]) };
  };
  for (const n of nodes) if (!n.getMesh() && !n.listChildren().length && !["start", "ember", "beacon"].includes(kind(n)) && !/^lift-.+-end$/.test(n.getName())) wrong.push(`"${n.getName()}" has no mesh and no known name`);

  const level = { name, start: null, face: null, beacon: null, bottom: 0, embers: [], lifts: [], crates: [], blocks: [], meshes: [] };
  const start = one("start");
  const beacon = one("beacon");
  if (start) {
    level.start = vec(start.getWorldTranslation());
    const m = start.getWorldMatrix();
    level.face = { x: round(-m[8]), z: round(-m[10]) };
  }
  if (beacon) level.beacon = vec(beacon.getWorldTranslation());
  level.embers = all("ember").map((n) => vec(n.getWorldTranslation()));
  level.crates = all("crate").map(box);
  for (const n of all("lift").filter((l) => l.getMesh())) {
    const end = nodes.find((e) => e.getName() === `${n.getName()}-end`);
    if (!end) wrong.push(`"${n.getName()}" has no "${n.getName()}-end"`);
    const { at, half } = box(n);
    level.lifts.push({ at, to: end ? vec(end.getWorldTranslation()) : at, half });
  }
  for (const n of [...all("solid"), ...all("collide")]) {
    if (!n.getMesh()) continue;
    const found = boxOf(n);
    if (found) level.blocks.push(found);
    else {
      const { points, triangles } = shapeOf(n);
      level.meshes.push({ points: points.flatMap((p) => apply(n.getWorldMatrix(), p).map(round)), triangles });
    }
  }
  if (!level.blocks.length && !level.meshes.length) wrong.push('nothing is solid: name the ground "solid-…"');
  if (wrong.length) throw new Error(`${name}:\n  ${wrong.join("\n  ")}`);
  const lowest = [...level.blocks.map((b) => b.at.y - b.half.y), ...level.meshes.flatMap((m) => m.points.filter((_, i) => i % 3 === 1))];
  level.bottom = round(Math.min(...lowest) - 5);
  return level;
}

/** What is drawn: one mesh for each material, one for all copies of a thing, and textures that stay small in the graphics card. */
async function drawnOf(source) {
  const doc = cloneDocument(source);
  const scene = doc.getRoot().listScenes()[0];
  const many = new Map();
  const count = {};
  for (const node of doc.getRoot().listNodes()) {
    const what = kind(node);
    if (what === "collide" || (!node.getMesh() && !node.listChildren().length)) node.dispose();
    else if (what === "many") {
      const name = node.getName().split(".")[0];
      many.set(name, [...(many.get(name) ?? []), node]);
    } else if (what === "ember" || what === "crate") node.setName(`${what}-${(count[what] = (count[what] ?? -1) + 1)}`); // Three.js drops the "." of "crate.001"
    else if (what !== "lift" && what !== "beacon") {
      node.setName(""); // what has a name is left alone by join()
      node.getMesh()?.setName("");
    }
  }

  // The copies: every place once, as a list. The game draws the near ones with all triangles and the rest with few.
  const instancing = doc.createExtension(EXTMeshGPUInstancing);
  await MeshoptSimplifier.ready;
  for (const [name, nodes] of many) {
    const list = (type, get) => doc.createAccessor().setType(type).setArray(new Float32Array(nodes.flatMap(get)));
    const places = { TRANSLATION: list("VEC3", (n) => n.getWorldTranslation()), ROTATION: list("VEC4", (n) => n.getWorldRotation()), SCALE: list("VEC3", (n) => n.getWorldScale()) };
    const near = nodes[0].getMesh();
    const far = doc.createMesh(`${name}-far`);
    for (const part of near.listPrimitives()) {
      const small = part.clone();
      // Points at one place with other normals are one point for the simplifier only when the normals are left out.
      small.setAttribute("NORMAL", null);
      weldPrimitive(small, {});
      far.addPrimitive(simplifyPrimitive(small, { simplifier: MeshoptSimplifier, ratio: FAR, error: 1 }));
    }
    for (const [title, mesh] of [[name, near], [`${name}-far`, far]]) {
      const batch = instancing.createInstancedMesh();
      for (const [key, value] of Object.entries(places)) batch.setAttribute(key, value);
      scene.addChild(doc.createNode(title).setMesh(mesh).setExtension("EXT_mesh_gpu_instancing", batch));
    }
    for (const node of nodes) node.dispose();
  }

  const imageDecoder = async (png) => {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data: new Uint8Array(data), width: info.width, height: info.height };
  };
  await MeshoptEncoder.ready;
  await doc.transform(dedup(), flatten(), join({ keepNamed: true }), weld(), prune(), ktx2({ isUASTC: false, generateMipmap: true, enableDebug: false, imageDecoder }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  return doc;
}

export const createIO = () => new NodeIO().registerExtensions([...KHRONOS_EXTENSIONS, EXTMeshGPUInstancing, EXTMeshoptCompression]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
export async function bake(model, rules, drawn) {
  const io = createIO();
  const source = await io.read(model);
  writeFileSync(rules, `${JSON.stringify(rulesOf(source, basename(model, ".glb")))}\n`);
  if (drawn) {
    await io.write(drawn, await drawnOf(source));
    console.log(`${basename(model)}: ${Math.round(readFileSync(model).length / 1024)} KB, ${basename(drawn)}: ${Math.round(readFileSync(drawn).length / 1024)} KB`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [model, rules, drawn] = process.argv.slice(2);
  await bake(model, rules, drawn);
}
```

Run it with an npm script (`"level": "node tools/level.mjs art/ruin.glb src/sim/ruin-level.json public/ruin.glb"`) and let a test compare the numbers with the model, so that nobody forgets it. Needed as dev dependencies: `@gltf-transform/core`, `-extensions`, `-functions`, `meshoptimizer`, `ktx2-encoder`, `sharp`. Ask before adding them.

## Rules for the model

- 1 unit is 1 metre, y is up in the file (Blender's exporter turns it), scales are applied.
- What stops the player is simple: boxes, or a `collide-…` object in front of something detailed. Never let the player walk on a drawn mesh with thousands of triangles.
- A box is solid all through. A mesh is a thin skin: whoever is behind it stays there.
- Stairs may be stairs up to the height the character climbs by itself (0.35 m here). Higher ones get a `collide-…` ramp.
- Few materials: every material is at least one draw call. Many small things share one texture.
- What stands around often is `many-…`: one mesh, a list of places.
- A texture is as large as it is seen. 2048² without compression takes 21 MB on the graphics card, as KTX2 about 3 to 5 MB. A PNG or JPEG is small only while it is downloaded.

Record source and licence of every model you did not make.
