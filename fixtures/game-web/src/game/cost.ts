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
