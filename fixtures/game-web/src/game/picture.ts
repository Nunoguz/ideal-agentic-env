// The picture of a courtyard: how large it is, where the ground starts in it, and which tile is under a finger. The same for
// the drawn and for the 3D view, because both show the same projection.
import type { Courtyard } from "../sim/courtyard.ts";
import { LEVEL, pick, project, RISE, TILE_H, TILE_W } from "./iso.ts";

const MARGIN = 8;
const HEAD = 20; // what stands on the farthest tile
type Rect = { left: number; top: number; width: number; height: number };

export function createPicture({ size, heights }: Courtyard) {
  const top = Math.max(...heights);
  const width = size * TILE_W + 2 * MARGIN;
  const above = MARGIN + HEAD + top * LEVEL;
  const height = above + size * TILE_H + LEVEL + MARGIN;
  /** Where project(0, 0) lands in the picture. */
  const origin = { x: width / 2, y: above };
  const heightAt = (x: number, y: number) => (x >= 0 && y >= 0 && x < size && y < size ? heights[y * size + x] : undefined);
  const tileUnder = (px: number, py: number) => {
    const found = pick(px, py, heightAt, top);
    return found ? found.y * size + found.x : -1;
  };
  const middle = (tile: number) => project((tile % size) + 0.5, Math.floor(tile / size) + 0.5, heights[tile]);
  /**
   * Whether the middle of a tile can be seen and tapped. Not asked from `pick` on purpose: game-check taps these tiles to
   * find out whether `pick` is right.
   */
  const isVisible = (tile: number) =>
    [-0.1, 0, 0.1].every((aside) => {
      for (let up = 0.05; heights[tile]! + up < top; up += 0.05) {
        const x = Math.floor((tile % size) + 0.5 + aside + RISE * up);
        const y = Math.floor(Math.floor(tile / size) + 0.5 - aside + RISE * up);
        if ((heightAt(x, y) ?? -1) > heights[tile]! + up) return false;
      }
      return true;
    });
  return {
    width,
    height,
    origin,
    visible: heights.flatMap((_, tile) => (isVisible(tile) ? [tile] : [])),
    /** `rect` is the canvas in the window. Its own width and height are other numbers: it is scaled and has denser pixels. */
    tileAt: (rect: Rect, clientX: number, clientY: number) => tileUnder(((clientX - rect.left) / rect.width) * width - origin.x, ((clientY - rect.top) / rect.height) * height - origin.y),
    windowPoint(rect: Rect, tile: number) {
      const { x, y } = middle(tile);
      return { x: rect.left + ((x + origin.x) / width) * rect.width, y: rect.top + ((y + origin.y) / height) * rect.height };
    },
  };
}
export type Picture = ReturnType<typeof createPicture>;
