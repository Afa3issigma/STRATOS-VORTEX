import { houseTypes } from "./settlements.ts";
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

// Lumen places the designs side by side for editing. The exported vertices
// are already local to each lot, so omit the gallery translations.
export function neighborhoodModels(model: THREE.Object3D) {
  return houseTypes.map((name) => {
    const parts: THREE.BufferGeometry[] = [];
    model.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.startsWith(name + "_"))
        parts.push(painted(o.geometry.clone(), o.material.color));
    });
    if (!parts.length) throw new Error("Missing neighborhood model " + name);
    return mergeGeometries(parts);
  });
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

// Compare the aircraft center in building space so rotated homes don't
// block the corners of their lots. Match the waterfront's clearance.
export function houseCollider(site: Site, geometry: THREE.BufferGeometry) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!.clone().expandByScalar(1.5 / site.scale);
  const inverse = new THREE.Matrix4()
    .makeRotationY(site.yaw)
    .scale(new THREE.Vector3().setScalar(site.scale))
    .setPosition(site.x, site.y, site.z)
    .invert();
  const local = new THREE.Vector3();
  return (position: THREE.Vector3) => {
    if (Math.abs(position.x - site.x) > 24 || Math.abs(position.z - site.z) > 24) return false;
    return bounds.containsPoint(local.copy(position).applyMatrix4(inverse));
  };
}
