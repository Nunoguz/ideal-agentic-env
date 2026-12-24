// Isometric drawing without an engine: where a place is on the screen, which tile is under a finger, and what is drawn first.
// Ground: x runs down to the right, y down to the left, z up. All in tiles and levels; the screen is in pixels.

export const TILE_W = 32;
export const TILE_H = 16; // half the width: the usual 2:1 picture
export const LEVEL = 10; // one level of height
export const RISE = LEVEL / TILE_H; // what one level hides, in tiles

export const project = (x: number, y: number, z = 0) => ({ x: ((x - y) * TILE_W) / 2, y: ((x + y) * TILE_H) / 2 - z * LEVEL });

/**
 * The tile under a point of the screen, also when a high tile covers the ones behind it. A wall counts as its tile.
 * `heightAt` gives undefined where there is no ground, `top` is the highest level of the map.
 */
export function pick(px: number, py: number, heightAt: (x: number, y: number) => number | undefined, top: number): { x: number; y: number } | null {
  // The line of sight starts in front, above everything, and sinks to the back: x and y shrink by RISE per level.
  const across = px / (TILE_W / 2);
  const down = py / (TILE_H / 2);
  const x0 = (down + across) / 2;
  const y0 = (down - across) / 2;
  let x = Math.floor(x0 + RISE * top);
  let y = Math.floor(y0 + RISE * top);
  for (let z = top; z >= 0; ) {
    const height = heightAt(x, y);
    const leavesX = (x - x0) / RISE; // the level at which the line leaves this tile
    const leavesY = (y - y0) / RISE;
    if (height !== undefined && height >= Math.max(leavesX, leavesY)) return { x, y };
    z = Math.max(leavesX, leavesY);
    if (leavesX >= leavesY) x--;
    else y--;
  }
  return null;
}

/** Something with a place and a size. x, y, z is the corner at the back and at the bottom. */
export type Box = { x: number; y: number; z: number; w: number; d: number; h: number };

/** Whether `a` has to be drawn before `b`: they meet on the screen, and `a` is farther back or below. */
export function isBehind(a: Box, b: Box): boolean {
  const meet = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
  if (
    !meet(a.x - a.y - a.d, a.x + a.w - a.y, b.x - b.y - b.d, b.x + b.w - b.y) ||
    !meet(a.x - RISE * (a.z + a.h), a.x + a.w - RISE * a.z, b.x - RISE * (b.z + b.h), b.x + b.w - RISE * b.z) ||
    !meet(a.y - RISE * (a.z + a.h), a.y + a.d - RISE * a.z, b.y - RISE * (b.z + b.h), b.y + b.d - RISE * b.z)
  )
    return false;
  return a.x + a.w <= b.x || a.y + a.d <= b.y || a.z + a.h <= b.z;
}

/**
 * Sorting by x + y alone is wrong as soon as something stands between two tiles or tiles have heights. This order follows
 * who hides whom. What never moves is compared once; only what moves is compared in every picture.
 */
export function createDrawOrder<T extends Box>(fixed: readonly T[]): (moving: readonly T[]) => T[] {
  const behindFixed = fixed.map((b) => fixed.flatMap((a, i) => (isBehind(a, b) ? [i] : [])));
  return (moving) => {
    const all = [...fixed, ...moving];
    const order: T[] = [];
    const seen = new Uint8Array(all.length);
    const visit = (i: number): void => {
      if (seen[i]) return;
      seen[i] = 1;
      const box = all[i]!;
      for (const j of behindFixed[i] ?? []) visit(j);
      for (let j = i < fixed.length ? fixed.length : 0; j < all.length; j++) if (j !== i && isBehind(all[j]!, box)) visit(j);
      order.push(box);
    };
    for (let i = 0; i < all.length; i++) visit(i);
    return order;
  };
}
