// The flat figures of the courtyard, drawn once with shapes. A game with artwork loads images here.

/** In pixels of the picture, feet in the middle of the lower edge. The canvas has DENSITY pixels for each of them. */
export const DENSITY = 6;
export type Figure = "lamplighter" | "draught" | "lamp" | "lit";
export const FIGURE = { width: 20, height: 24 };

const PAINT: Record<Figure, (c: CanvasRenderingContext2D) => void> = {
  lamplighter(c) {
    shape(c, "#8d6e63", [[4, 0], [10, -14], [16, 0]]);
    round(c, "#ffe0b2", 10, -14, 3);
    shape(c, "#5d4037", [[6, -15], [14, -15], [10, -20]]);
    shape(c, "#bcaaa4", [[15.5, 0], [16.5, 0], [16.5, -18], [15.5, -18]]);
  },
  draught(c) {
    c.strokeStyle = "#e1f5fe";
    c.lineWidth = 1.5;
    for (const [y, r] of [[-3, 3], [-8, 5], [-13, 7]] as const) {
      c.beginPath();
      c.ellipse(10, y, r, 2, 0, 0.4, Math.PI * 1.8);
      c.stroke();
    }
  },
  lamp(c) {
    shape(c, "#90a4ae", [[9, 0], [11, 0], [11, -11], [9, -11]]);
    shape(c, "#455a64", [[6.5, -11], [13.5, -11], [12.5, -18], [7.5, -18]]);
  },
  lit(c) {
    // Not only another colour: the flame and its rays are another shape.
    PAINT.lamp(c);
    shape(c, "#fff59d", [[7.5, -11.5], [12.5, -11.5], [10, -18]]);
    c.strokeStyle = "#fff59d";
    c.lineWidth = 1;
    for (const [x0, y0, x1, y1] of [[4.5, -15, 1.5, -15], [15.5, -15, 18.5, -15], [6, -20, 4, -22.5], [14, -20, 16, -22.5], [10, -20, 10, -23.5]] as const) {
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
  },
};

export function paint(figure: Figure): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = FIGURE.width * DENSITY;
  canvas.height = FIGURE.height * DENSITY;
  const c = canvas.getContext("2d")!;
  c.scale(DENSITY, DENSITY);
  c.translate(0, FIGURE.height);
  PAINT[figure](c);
  return canvas;
}
function shape(c: CanvasRenderingContext2D, colour: string, points: [number, number][]): void {
  c.fillStyle = colour;
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.fill();
}
function round(c: CanvasRenderingContext2D, colour: string, x: number, y: number, r: number): void {
  c.fillStyle = colour;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fill();
}
