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
