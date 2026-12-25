// Stands in for Blender: builds the model of the level and writes art/ruin.glb. A real project has a model made by a person and
// not this file. The names of the objects follow the list in tools/level.mjs.
//   node art/ruin.mjs
import { Document, NodeIO } from "@gltf-transform/core";
import sharp from "sharp";

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene("ruin");
let seed = 7;
const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000);

// ---- a stone texture that repeats
const SIZE = 512;
const waves = Array.from({ length: 40 }, () => [1 + Math.floor(random() * 12), 1 + Math.floor(random() * 12), random() * 6.3, random()]);
const pixels = Buffer.alloc(SIZE * SIZE * 3);
for (let i = 0; i < SIZE * SIZE; i++) {
  const [x, y] = [((i % SIZE) / SIZE) * 2 * Math.PI, (Math.floor(i / SIZE) / SIZE) * 2 * Math.PI];
  const joint = (i % SIZE) % 128 < 4 || Math.floor(i / SIZE) % 128 < 4 ? -45 : 0;
  const light = 150 + joint + waves.reduce((sum, [a, b, c, d]) => sum + Math.sin(a * x + b * y + c) * d * 5, 0) + random() * 14;
  pixels.set([light * 0.86, light, light * 0.88].map((v) => Math.max(0, Math.min(255, v))), i * 3);
}
const png = await sharp(pixels, { raw: { width: SIZE, height: SIZE, channels: 3 } }).png({ palette: true, colours: 64 }).toBuffer();
const texture = doc.createTexture("stone").setImage(png).setMimeType("image/png");

const ground = doc.createMaterial("ground").setBaseColorTexture(texture).setRoughnessFactor(1).setMetallicFactor(0);
const paint = doc.createMaterial("paint").setRoughnessFactor(0.9).setMetallicFactor(0);
const glow = doc.createMaterial("glow").setBaseColorFactor([1, 0.55, 0.15, 1]).setEmissiveFactor([1, 0.5, 0.1]).setMetallicFactor(0);

// ---- shapes: [points, normals, uvs, colours, triangles]
const empty = () => ({ p: [], n: [], t: [], c: [], i: [] });
function quad(s, corners, normal, colour, uv) {
  const first = s.p.length / 3;
  corners.forEach((c, k) => (s.p.push(...c), s.n.push(...normal), s.t.push(...(uv?.[k] ?? [0, 0])), s.c.push(...colour, 1)));
  s.i.push(first, first + 1, first + 2, first, first + 2, first + 3);
}
function box([hx, hy, hz], colour = [1, 1, 1], tile = 4) {
  const s = empty();
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const half = [hx, hy, hz];
    const normal = [0, 0, 0];
    normal[axis] = sign;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const c = [0, 0, 0];
      c[axis] = sign * half[axis];
      c[u] = a * half[u] * sign;
      c[v] = b * half[v];
      return c;
    });
    quad(s, corners, normal, colour, corners.map((c) => [c[u] / tile, c[v] / tile]));
  }
  return s;
}
/** Turned around the vertical axis: rings of [radius, height]. */
function turned(rings, sides, colour, into = empty()) {
  for (let r = 0; r + 1 < rings.length; r++)
    for (let k = 0; k < sides; k++) {
      const at = ([radius, y], a) => [Math.cos((a / sides) * 2 * Math.PI) * radius, y, -Math.sin((a / sides) * 2 * Math.PI) * radius];
      const [lean, a] = [rings[r][0] - rings[r + 1][0], ((k + 0.5) / sides) * 2 * Math.PI];
      const rise = rings[r + 1][1] - rings[r][1];
      const long = Math.hypot(lean, rise) || 1;
      quad(into, [at(rings[r], k), at(rings[r], k + 1), at(rings[r + 1], k + 1), at(rings[r + 1], k)], [(Math.cos(a) * rise) / long, lean / long, (-Math.sin(a) * rise) / long], colour);
    }
  return into;
}
/** A field of height(x, z) on a grid. */
function field(half, cells, height, tile) {
  const s = empty();
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      const [x, z, e] = [(i / cells) * 2 * half - half, (j / cells) * 2 * half - half, 0.05];
      const [dx, dz] = [(height(x + e, z) - height(x - e, z)) / (2 * e), (height(x, z + e) - height(x, z - e)) / (2 * e)];
      const long = Math.hypot(dx, 1, dz);
      s.p.push(x, height(x, z), z);
      s.n.push(-dx / long, 1 / long, -dz / long);
      s.t.push(x / tile, z / tile);
      s.c.push(1, 1, 1, 1);
      if (i < cells && j < cells) {
        const a = j * (cells + 1) + i;
        s.i.push(a, a + cells + 1, a + 1, a + 1, a + cells + 1, a + cells + 2);
      }
    }
  return s;
}
function mesh(name, shape, material) {
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const part = doc.createPrimitive().setMaterial(material).setIndices(accessor("SCALAR", new Uint16Array(shape.i)));
  part.setAttribute("POSITION", accessor("VEC3", new Float32Array(shape.p))).setAttribute("NORMAL", accessor("VEC3", new Float32Array(shape.n)));
  if (material === ground) part.setAttribute("TEXCOORD_0", accessor("VEC2", new Float32Array(shape.t)));
  if (material === paint) part.setAttribute("COLOR_0", accessor("VEC4", new Float32Array(shape.c)));
  return doc.createMesh(name).addPrimitive(part);
}
function put(name, at, what, turn = 0, size = 1) {
  const node = doc.createNode(name).setTranslation(at).setRotation([0, Math.sin(turn / 2), 0, Math.cos(turn / 2)]).setScale([size, size, size]);
  if (what) node.setMesh(what);
  scene.addChild(node);
  return node;
}
const STONE = [0.42, 0.46, 0.4];
const block = (name, at, half, material = ground, turn = 0) => put(name, at, mesh(name, box(half, STONE), material), turn);

// ---- what is solid
block("solid-south", [0, -1, 9], [11, 1, 9]);
block("solid-north", [0, -1, -16], [11, 1, 10]);
for (let i = 0; i < 6; i++) block(`solid-stair.00${i}`, [-5.25 - 0.5 * i, 0.15 * (i + 1), 6], [0.25, 0.15 * (i + 1), 1.5]);
block("solid-terrace", [-9.5, 0.9, 6], [1.5, 0.9, 2.5]);
block("solid-ledge", [8.5, 0.95, 5], [2.5, 0.95, 2]);
block("solid-tower", [0, 2.4, -23.7], [2.2, 2.4, 2.1]);
for (const x of [-2, 2]) block("solid-gate", [x, 1.6, 11], [0.4, 1.6, 0.4], paint);
block("solid-gate-top", [0, 3.5, 11], [2.8, 0.3, 0.5], paint);
block("solid-wall", [4.5, 1.2, -12], [3, 1.2, 0.35], paint, 0.3);
block("solid-wall.001", [7.5, 0.9, -19], [2.4, 0.9, 0.35], paint, -0.7);
const MOUND = 4.4;
const mound = (x, z) => (Math.hypot(x, z) < MOUND ? 1 + Math.cos((Math.hypot(x, z) / MOUND) * Math.PI) : 0) - 0.02;
put("solid-mound", [-6, 0, -12], mesh("mound", field(4.6, 24, mound, 4), ground));
// A fence that nobody sees, at the back of the tower.
block("collide-fence", [0, 5.6, -25.7], [2.2, 0.8, 0.1], paint);

// ---- what moves or is found
put("start", [0, 0, 15]);
block("crate", [3.4, 0.5, 5], [0.5, 0.5, 0.5], paint);
block("lift-bridge", [0, -0.2, -1.6], [1.4, 0.2, 1.4], paint);
put("lift-bridge-end", [0, -0.2, -4.4]);
block("lift-tower", [0, -0.15, -20], [1.4, 0.2, 1.4], paint);
put("lift-tower-end", [0, 4.6, -20]);
const ember = mesh("ember", turned([[0, -0.28], [0.2, 0], [0, 0.28]], 6, [1, 1, 1]), glow);
[[-9.5, 2.7, 6], [8.5, 2.8, 5], [-6, 2.9, -12]].forEach((at, i) => put(`ember.00${i}`, at, ember));
put("beacon", [0, 4.8, -24.2], mesh("beacon", turned([[0.5, 0], [0.25, 0.5], [0.6, 0.9], [0.45, 0.9], [0, 0.7]], 16, STONE), paint));

// ---- only to look at: a valley with a forest
const valley = (x, z) => -13 + Math.sin(x / 9) * 1.2 + Math.cos(z / 7) * 1.2 + Math.max(0, Math.hypot(x, z) - 45) * 0.35;
put("valley", [0, 0, 0], mesh("valley", field(80, 40, valley, 6), ground));
const pine = turned([[0.22, 0], [0.16, 1.4]], 10, [0.25, 0.16, 0.1]);
for (const [radius, low, high] of [[1.5, 1, 3], [1.15, 2.2, 4], [0.8, 3.4, 5]]) turned([[0, low + 0.15], [radius, low], [radius * 0.62, low + (high - low) * 0.4], [radius * 0.25, low + (high - low) * 0.8], [0, high]], 18, [0.13, 0.3, 0.2], pine);
const tree = mesh("pine", pine, paint);
for (let i = 0; i < 420; ) {
  const [x, z] = [(random() - 0.5) * 130, (random() - 0.5) * 130];
  if (Math.abs(x) < 13 && z > -28 && z < 20) continue; // nobody sees the ground under the ruin
  put(`many-pine.${String(i++).padStart(3, "0")}`, [x, valley(x, z), z], tree, random() * 6.3, 0.8 + random() * 0.7);
}

await new NodeIO().write(new URL("ruin.glb", import.meta.url).pathname, doc);
