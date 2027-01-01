import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { elevation, runway, runwayDistance, slopeAt } from "../src/stratos/terrain.ts";
import { woodland } from "../src/stratos/valley.ts";
import { Horizon, SIZE, SEGS } from "../src/stratos/horizon.ts";

test("Runway 36 has level pavement, clear ends and no trees on the shoulders", () => {
  assert.equal(runway.length, 1400);
  assert.equal(runway.width, 45);
  for (let dx = -50; dx <= 50; dx += 5) {
    for (let dz = -735; dz <= 735; dz += 5) {
      const x = runway.x + dx,
        z = runway.z + dz;
      assert.equal(elevation(x, z), runway.altitude);
      assert.equal(slopeAt(x, z), 0);
      assert.equal(woodland(x, z, runway.altitude, 0, 0), 0);
      assert.equal(runwayDistance(x, z) <= 0, Math.abs(dx) <= 22.5 && Math.abs(dz) <= 700);
    }
  }
});

test("a level flight from the valley continues over the harbor", () => {
  for (let z = 6290; z >= 430; z -= 5) {
    for (let x = 270; x <= 290; x += 5) assert.ok(elevation(x, z) + 20 < 235);
  }
});

test("coarse tiles meet detailed ones at every boundary vertex and move with the player", () => {
  const material = new THREE.MeshBasicMaterial();
  const horizon = new Horizon(material);
  const detailed = new Map([["0:9", true]]);
  horizon.sync(0, 9, detailed);
  const count = horizon.children.length;
  const east = horizon.children.find((m) => m.position.x === 1.5 * SIZE && m.position.z === 9.5 * SIZE);
  const pos = east.geometry.attributes.position;
  const edge = new Set();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + east.position.x;
    const z = pos.getZ(i) + east.position.z;
    if (x !== SIZE) continue;
    edge.add(z);
    assert.equal(pos.getY(i), Math.fround(elevation(x, z)));
  }
  assert.equal(edge.size, SEGS + 1);
  horizon.sync(1, 9, new Map([["1:9", true]]));
  assert.equal(horizon.children.length, count);
  assert.equal(east.parent, null);
  horizon.dispose();
  material.dispose();
  assert.equal(horizon.children.length, 0);
});
