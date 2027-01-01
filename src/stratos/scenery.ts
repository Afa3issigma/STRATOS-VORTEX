import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A single vertex-colored geometry keeps a whole stand of trees in one draw.
function painted(geometry: THREE.BufferGeometry, color: THREE.Color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const colors = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, color.r, color.g, color.b);
  g.setAttribute("color", colors);
  g.deleteAttribute("uv");
  return g;
}

export function pineGeometry(model: THREE.Object3D) {
  const parts: THREE.BufferGeometry[] = [];
  model.updateMatrixWorld(true);
  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      parts.push(painted(obj.geometry.clone().applyMatrix4(obj.matrixWorld), obj.material.color));
    }
  });
  return mergeGeometries(parts);
}

export function distantPine() {
  return painted(new THREE.ConeGeometry(1.34, 4, 5).translate(0, 2, 0), new THREE.Color("#204834"));
}

export function cottage() {
  const parts: THREE.BufferGeometry[] = [];
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, tilt = 0) {
    parts.push(painted(new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z), new THREE.Color(color)));
  }
  // Deep foundations extend into sloping lots.
  box(0, 0.6, 0, 8, 7, 11, "#e7ddbd");
  for (const side of [-1, 1]) {
    box(side * 2.16, 5.05, 0, 5.13, 0.42, 12, "#954e37", -side * 0.49);
    for (const offset of [-3, 0, 3]) box(side * 4, 2.4, offset, 0.18, 1.4, 1.5, "#284451");
  }
  box(0, 4.65, 0, 4.2, 1.2, 11, "#ddcfac");
  box(2.4, 5.6, 3.4, 0.95, 2.9, 1.12, "#564741");
  return mergeGeometries(parts);
}

export type Site = {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  shade: number;
};

export function batch(sites: Site[], geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.InstancedMesh(geometry, material, sites.length);
  const pose = new THREE.Object3D();
  const tint = new THREE.Color();
  sites.forEach((s, i) => {
    pose.position.set(s.x, s.y, s.z);
    pose.rotation.y = s.yaw;
    pose.scale.setScalar(s.scale);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    mesh.setColorAt(i, tint.setRGB(s.shade, 0.68 + s.shade * 0.3, 1.3 - s.shade * 0.5));
  });
  return mesh;
}
