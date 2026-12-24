// A level is text: every character is one tile. A mistake in it stops the start, not the player.
//   #  solid   =  one-way: stands from above, lets through from below   o  a seed to collect
//   ^  thorns  P  the start                                              G  the lantern, the goal

export type Level = { name: string; width: number; height: number; rows: readonly string[]; start: { x: number; y: number }; seeds: number };

const TILES = new Set("#=o^PG. ");

export function parseLevel(name: string, text: string): Level {
  const rows = text.split("\n").filter((r) => r.trim() !== "");
  const width = rows[0]?.length ?? 0;
  const fail = (why: string): never => {
    throw new Error(`level ${name}: ${why}`);
  };
  if (width < 4 || rows.length < 4) fail("needs at least 4 by 4 tiles");
  const count = { P: 0, G: 0, o: 0 };
  const start = { x: 0, y: 0 };
  rows.forEach((row, y) => {
    if (row.length !== width) fail(`row ${y + 1} has ${row.length} tiles, not ${width}`);
    [...row].forEach((tile, x) => {
      if (!TILES.has(tile)) fail(`row ${y + 1} has an unknown tile "${tile}"`);
      if (tile === "P" || tile === "G" || tile === "o") count[tile]++;
      if (tile === "P") Object.assign(start, { x, y });
    });
  });
  if (count.P !== 1 || count.G !== 1) fail("needs exactly one P and one G");
  return { name, width, height: rows.length, rows, start, seeds: count.o };
}
