// A small room for an orthographic camera: real light and shadow, and the calm of a drawing, because nothing gets smaller with the
// distance. It knows nothing of the screen, so the website (WebGL) and the app (WebGPU) show the same one.
import * as THREE from "three";
import { palette } from "./tokens.ts";

const SIZE = 6.4; // the part of the world that must always be seen, in metres
const HOME = Math.PI / 4;
const SWING = Math.PI / 7; // farther round, the open side of the room would be seen

export function createRoom() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();

  // One geometry and one material for each colour, however many boxes there are.
  const block = new THREE.BoxGeometry(1, 1, 1);
  const paints = new Map<string, THREE.MeshLambertMaterial>();
  const paint = (colour: string) => paints.get(colour) ?? paints.set(colour, new THREE.MeshLambertMaterial({ color: colour })).get(colour)!;
  const box = (colour: string, [w, h, d]: [number, number, number], [x, y, z]: [number, number, number]) => {
    const mesh = new THREE.Mesh(block, paint(colour));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  box(palette.dusk, [4, 0.2, 4], [0, -0.2, 0]);
  box(palette.dusk, [4, 2.4, 0.15], [0, 0, -2]);
  box(palette.dusk, [0.15, 2.4, 4], [-2, 0, 0]);
  box(palette.wood, [1.6, 0.4, 2.6], [-0.9, 0, -0.5]);
  box(palette.paper, [1.5, 0.25, 2.5], [-0.9, 0.4, -0.5]);
  box(palette.wood, [0.7, 0.7, 0.7], [0.6, 0, -1.4]);
  const shade = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), new THREE.MeshBasicMaterial({ color: palette.light }));
  shade.position.set(0.6, 0.95, -1.4);
  const lamp = new THREE.PointLight(palette.light, 10, 8);
  lamp.position.set(0.6, 1.5, -1.1);
  // The shadow is the window's, not the lamp's: a point light looks in six directions and draws the room again for each of them.
  const sun = new THREE.DirectionalLight(palette.paper, 1.6);
  sun.position.set(4, 5, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 14 });
  sun.shadow.normalBias = 0.03;
  scene.add(shade, lamp, sun, new THREE.HemisphereLight(palette.paper, palette.night, 0.9));

  let angle = HOME;
  let aim = HOME;
  return {
    scene,
    camera,
    /** Fits the room into the picture, whatever its shape. */
    size(width: number, height: number): void {
      const [w, h] = width > height ? [(SIZE * width) / height, SIZE] : [SIZE, (SIZE * height) / width];
      Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: 1, far: 40 });
      camera.updateProjectionMatrix();
    },
    turn(by: number): void {
      aim = Math.max(HOME - SWING, Math.min(HOME + SWING, aim + by));
    },
    /** Moves the camera on. True while it still has a way to go: then another picture is needed, otherwise none. */
    move(ms: number, calm: boolean): boolean {
      angle = calm || Math.abs(aim - angle) < 0.001 ? aim : angle + (aim - angle) * (1 - Math.exp(-ms / 150));
      // Looking down by 35.26 degrees from a corner is the isometric view. The distance changes no size, only what is cut off.
      camera.position.setFromSphericalCoords(20, Math.PI / 2 - Math.atan(Math.SQRT1_2), angle);
      camera.lookAt(0, 0.9, 0);
      return angle !== aim;
    },
    dispose(): void {
      block.dispose();
      for (const p of paints.values()) p.dispose();
      shade.geometry.dispose();
      shade.material.dispose();
      sun.dispose(); // its shadow map is a texture
    },
  };
}
