import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { harborTraffic } from "../src/stratos/harbor.ts";
import { district, roadDistance } from "../src/stratos/countryside.ts";
import { elevation } from "../src/stratos/terrain.ts";

test("roads stay continuous across tile boundaries in every quadrant", () => {
  for (let edge = -3200; edge <= 3200; edge += 640) {
    for (let z = -2000; z < 2000; z += 51) {
      const a = district(edge - 0.01, z);
      const b = district(edge + 0.01, z);
      assert.ok(Math.abs(roadDistance(a.u, a.v) - roadDistance(b.u, b.v)) < 0.04);
    }
  }
});

test("harbor traffic moves on the streets and stays in the channel", () => {
  const scene = new THREE.Scene();
  const traffic = harborTraffic(scene);
  const port = scene.children[0];
  const origin = new THREE.Vector3(280, 150, 430);
  const transform = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const ferries = port.children.filter((o) => o.children.length > 0);
  const cars = port.children.find((o) => o.isInstancedMesh && o.count === 48);
  assert.equal(ferries.length, 2);
  assert.ok(cars);
  let previous;
  for (let second = 0; second <= 150; second++) {
    traffic.update(second, 0, origin);
    for (const boat of ferries) {
      const { x, z } = boat.position;
      assert.ok(elevation(x, z) < -1);
      if (Math.abs(x - 280) < 12) assert.ok(Math.abs(z - 268) < 14);
    }
    for (let i = 0; i < cars.count; i++) {
      cars.getMatrixAt(i, transform);
      point.setFromMatrixPosition(transform);
      const { x, z } = point;
      const along = Math.min(Math.abs(x - 171), Math.abs(x - 465));
      const across = Math.min(...[119, 221, 319, 421].map((v) => Math.abs(z - v)));
      assert.ok(along < 3.5 || across < 5);
      if (i === 0) {
        if (previous) assert.ok(point.distanceTo(previous) > 6 && point.distanceTo(previous) < 10);
        previous = point.clone();
      }
    }
  }
  traffic.dispose();
  assert.equal(scene.children.length, 0);
});

test("the free flight approach clears the northern ridge at cruise altitude", () => {
  for (let z = 430; z >= -2300; z -= 5) {
    for (let x = 260; x <= 300; x += 10) {
      assert.ok(elevation(x, z) < 140, `approach blocked at ${x}, ${z}`);
    }
  }
});
