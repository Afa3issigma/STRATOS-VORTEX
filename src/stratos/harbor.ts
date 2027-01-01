import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A closed route with tangent arcs avoids snapping the vehicles at corners.
export function circuit(x: number, z: number, w: number, h: number, radius: number) {
  const path = new THREE.Path();
  const r = radius;
  path.moveTo(x + r, z);
  path.lineTo(x + w - r, z);
  path.absarc(x + w - r, z + r, r, -Math.PI / 2, 0);
  path.lineTo(x + w, z + h - r);
  path.absarc(x + w - r, z + h - r, r, 0, Math.PI / 2);
  path.lineTo(x + r, z + h);
  path.absarc(x + r, z + h - r, r, Math.PI / 2, Math.PI);
  path.lineTo(x, z + r);
  path.absarc(x + r, z + r, r, Math.PI, Math.PI * 1.5);
  return path;
}

export function harborTraffic(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.add(group);
  const surface = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lamps = new THREE.MeshBasicMaterial({ color: 0xffe6a3 });
  const parts: THREE.BufferGeometry[] = [];
  function box(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, tilt = 0) {
    const g = new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z);
    const c = new THREE.Color(hex);
    const colors = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute("color", colors);
    parts.push(g);
  }
  function assemble() {
    const geo = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    parts.length = 0;
    return geo;
  }
  const lights: THREE.Matrix4[] = [];
  // Match the ends of the existing bridge deck to the lower city streets.
  for (const s of [-1, 1]) {
    box(280, 5.52, 268 + s * 62, 13, 0.5, 32.3, 0x404959, s * Math.atan(3.28 / 32));
    box(280, 4.13, 268 + s * 115, 13, 0.16, 74, 0x374352);
    for (const side of [-1, 1]) {
      box(280 + side * 6, 6.1, 268 + s * 62, 0.38, 0.85, 32.3, 0xc4bbad, s * Math.atan(3.28 / 32));
    }
    for (let i = 0; i < 10; i++) {
      const t = 80 + i * 7;
      box(280, 4.25, 268 + s * t, 0.24, 0.04, 3, 0xffdf89);
    }
  }
  for (const z of [170, 370]) {
    for (const side of [-1, 1]) {
      const lane = z + side * 51;
      box(320, 4.18, lane, 376, 0.28, 10, 0x303946);
      for (let x = 142; x < 500; x += 7) {
        if (Math.abs(x - 280) > 8 && Math.abs((x - 171) / 42 - Math.round((x - 171) / 42)) > 0.11)
          box(x, 4.36, lane, 3.4, 0.04, 0.24, 0xe3dbbc);
      }
      for (let x = 151; x < 500; x += 32) {
        if (Math.abs(x - 280) < 9) continue;
        box(x, 7.1, lane + side * 6, 0.22, 6, 0.22, 0x404855);
        box(x, 10.1, lane + side * 5, 0.23, 0.23, 2.2, 0x556170);
        lights.push(new THREE.Matrix4().makeTranslation(x, 9.94, lane + side * 4));
      }
    }
    for (let lane = 0; lane < 8; lane++) {
      for (let i = -6; i <= 6; i++) box(171 + 42 * lane, 4.14, z + i * 7, 0.2, 0.04, 3, 0xd3ccad);
    }
  }
  for (let z = 335; z <= 405; z += 7) box(190, 4.34, z, 0.44, 0.04, 3.6, 0xfaf3da);
  for (const side of [-1, 1]) {
    box(190 + side * 6.4, 4.34, 370, 0.24, 0.04, 82, 0xfaf3da);
    for (let i = -5; i <= 5; i += 2) box(190 + i, 4.34, 370 + side * 39, 1.1, 0.04, 4, 0xfaf3da);
  }
  const roads = new THREE.Mesh(assemble(), surface);
  roads.receiveShadow = true;
  group.add(roads);
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.32, 1.38), lamps, lights.length);
  lights.forEach((m, i) => bulbs.setMatrixAt(i, m));
  group.add(bulbs);

  // Two levels of cabin glass and a low hull that fits beneath the bridge.
  box(0, 0.2, 0, 17, 2.35, 5.6, 0x164458);
  box(0, 1.5, 0, 17.4, 0.6, 5.9, 0xf9f0d5);
  box(0, 2.65, 0, 13, 1.9, 4.6, 0x24435a);
  box(0, 3.6, 0, 14, 0.45, 5.1, 0xf7efe2);
  box(3.6, 4.23, 0, 4.8, 1, 3.8, 0x2d4652);
  box(3.6, 4.84, 0, 5.4, 0.32, 4.1, 0xf6e7c3);
  box(-4, 4.25, 0, 1.6, 1.5, 2, 0xe56732);
  for (let x = -6; x < 7; x += 2) box(x, 2.6, 0, 0.23, 1.8, 4.75, 0xefefea);
  const hull = assemble();
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xc4faff,
    opacity: 0.43,
    transparent: true,
    depthWrite: false,
  });
  const wakeGeo = new THREE.PlaneGeometry(25, 1.4).rotateX(-Math.PI / 2);
  const ferryRoute = circuit(86, 258, 461, 20, 10);
  const ferries = [0, 0.48].map((offset) => {
    const boat = new THREE.Mesh(hull, surface);
    for (const side of [-1, 1]) {
      const wake = new THREE.Mesh(wakeGeo, wakeMat);
      wake.rotation.y = side * 0.2;
      wake.position.set(-19, 0.24, side * 4.5);
      boat.add(wake);
    }
    group.add(boat);
    return { boat, offset };
  });

  box(0, 0.56, 0, 4.45, 0.96, 1.94, 0xffffff);
  box(-0.12, 1.18, 0, 2.65, 0.59, 1.78, 0x2b4051);
  box(-0.12, 1.53, 0, 2.54, 0.15, 1.76, 0xffffff);
  for (const s of [-1, 1]) for (const t of [-1, 1]) box(s * 1.37, 0.31, t * 0.94, 0.67, 0.62, 0.24, 0x13181d);
  const carGeo = assemble();
  const routes = [170, 370].flatMap((z) =>
    [-1, 1].map((s) => {
      const d = s * 1.65;
      return {
        path: circuit(171 + d, z - 51 + d, 294 - 2 * d, 102 - 2 * d, 5 - d),
        s,
      };
    }),
  );
  const fleet = new THREE.InstancedMesh(carGeo, surface, routes.length * 12);
  const paint = [0xeae4d8, 0x3d80ab, 0xe7a033, 0xd44932, 0x909da6, 0xffffff];
  for (let i = 0; i < fleet.count; i++)
    fleet.setColorAt(i, new THREE.Color(paint[(i * 7 + Math.floor(i / 12)) % paint.length]));
  fleet.boundingSphere = new THREE.Sphere(new THREE.Vector3(320, 5, 270), 250);
  group.add(fleet);
  const pose = new THREE.Object3D();
  function drive(obj: THREE.Object3D, path: THREE.Path, progress: number, y: number, direction: number) {
    const t = THREE.MathUtils.euclideanModulo(progress, 1);
    const p = path.getPoint(t);
    const ahead = path.getPoint((t + 0.001) % 1);
    obj.position.set(p.x, y, p.y);
    obj.rotation.y = Math.atan2((p.y - ahead.y) * direction, (ahead.x - p.x) * direction);
  }
  return {
    update(time: number, night: number, position: THREE.Vector3) {
      group.visible = Math.hypot(position.x - 320, position.z - 270) < 1800;
      if (!group.visible) return;
      lamps.color.set(0xffe6a3).multiplyScalar(0.84 + night * 5);
      ferries.forEach(({ boat, offset }) => {
        drive(
          boat,
          ferryRoute,
          offset + (time * 6.7) / ferryRoute.getLength(),
          0.11 * Math.sin(time * 1.8 + offset * 8),
          1,
        );
        boat.rotation.x = 0.023 * Math.sin(time * 1.3 + offset * 9);
      });
      routes.forEach(({ path, s }, r) => {
        const phase = (time * s * (9 + r * 0.87)) / path.getLength();
        for (let i = 0; i < 12; i++) {
          drive(pose, path, phase + (i + 0.25 * Math.sin(i * 13 + r)) / 12, 4.31, s);
          pose.updateMatrix();
          fleet.setMatrixAt(r * 12 + i, pose.matrix);
        }
      });
      fleet.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(group);
      fleet.dispose();
      bulbs.dispose();
      for (const resource of [bulbs.geometry, roads.geometry, hull, carGeo, wakeGeo, lamps, wakeMat, surface])
        resource.dispose();
    },
  };
}
