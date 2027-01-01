import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BoxGeometry, Vector3 } from "three";
import { houseCollider, neighborhoodModels } from "../src/stratos/scenery.ts";
import { Settlements, houseTypes } from "../src/stratos/settlements.ts";
import { regions, elevation, biomeAt, runwayDistance, slopeAt } from "../src/stratos/terrain.ts";

test("all eight Lumen designs have local foundations and individual roofs", async () => {
  const file = await readFile(new URL("../src/stratos/assets/models/neighborhood.glb", import.meta.url));
  const scene = (
    await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "")
  ).scene;
  const models = neighborhoodModels(scene);
  assert.equal(models.length, 8);
  for (const model of models) {
    model.computeBoundingBox();
    const { min, max } = model.boundingBox;
    assert.ok(min.y < 0 && max.y > 4 && min.x < 0 && max.x > 0 && max.x < 10);
    assert.equal(model.attributes.color.count, model.attributes.position.count);
  }
});

test("house fronts face their street and reserve independent buildable plots", () => {
  const settlement = new Settlements();
  for (const [x, z, size] of [
    [-400, -400, 1300],
    [-400, 3400, 3300],
  ]) {
    const { lots, roads } = settlement.tile(x, z, size);
    assert.ok(lots.length > 110);
    assert.ok(new Set(lots.map((l) => l.type)).size >= 5);
    for (const [i, l] of lots.entries()) {
      assert.ok(houseTypes[l.type]);
      assert.ok(slopeAt(l.x, l.z) <= 0.14 && runwayDistance(l.x, l.z) >= 82);
      assert.equal(l.yaw, Math.atan2(l.front[0] - l.x, l.front[1] - l.z));
      for (const b of lots.slice(i + 1)) assert.ok(Math.hypot(b.x - l.x, b.z - l.z) > l.radius + b.radius);
    }
    for (const road of roads)
      for (const point of road.points) {
        assert.ok(elevation(...point) > 0 && runwayDistance(...point) > 65);
      }
  }
});

test("tile seams preserve the same road and lot layout regardless of load order", () => {
  const a = new Settlements(),
    b = new Settlements();
  const west = a.tile(-640, 0, 640),
    east = a.tile(0, 0, 640);
  assert.ok(west.roads.some((r) => east.roads.includes(r)));
  assert.deepEqual(east, b.tile(0, 0, 640));
  assert.deepEqual(west, b.tile(-640, 0, 640));
});

test("regional starts clear their approach and have distinct relief", () => {
  for (const r of regions) {
    assert.equal(biomeAt(r.x, r.z + 1100), r.name);
    for (let dz = 1100; dz >= -1800; dz -= 10) assert.ok(elevation(r.x, r.z + dz) + 25 < r.altitude);
    const heights = [];
    for (let x = -1200; x <= 1200; x += 40)
      for (let z = -1200; z <= 1200; z += 40) heights.push(elevation(r.x + x, r.z + z));
    const low = Math.min(...heights),
      high = Math.max(...heights);
    if (r.name === "Glacier Range") assert.ok(high > 800 && low > 100);
    if (r.name === "Copper Mesas") assert.ok(high > 240 && low > 0);
    if (r.name === "Boreal Lakes") assert.ok(heights.filter((v) => v < 0).length > 300);
    if (r.name === "Autumn Vale") assert.ok(low < 0 && high > 125);
  }
});

test("a rotated house blocks its footprint but leaves the side yard and air above clear", () => {
  const hit = houseCollider({ x: 100, y: 10, z: 30, scale: 1.2, yaw: Math.PI / 2 }, new BoxGeometry(16, 10, 6));
  assert.ok(hit(new Vector3(100, 10, 38)));
  assert.ok(!hit(new Vector3(108, 10, 30)));
  assert.ok(!hit(new Vector3(100, 20, 30)));
});
