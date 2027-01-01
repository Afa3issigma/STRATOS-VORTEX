import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { placeBuildings, prototypes } from "../src/stratos/city.ts";

async function load(asset) {
  const file = await readFile(new URL("../src/stratos/assets/models/" + asset + ".glb", import.meta.url));
  return (await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), ""))
    .scene;
}

const box = (obj) => new THREE.Box3().setFromObject(obj, true);
const dimensions = (obj) => box(obj).getSize(new THREE.Vector3());
const jet = await load("jet");
const buildings = prototypes(
  await load("waterfront"),
  Array.from({ length: 4 }, () => new THREE.MeshBasicMaterial()),
);

test("Lumen models arrive in metres and fit the 42 m street grid", () => {
  const aircraft = dimensions(jet);
  assert.ok(aircraft.x > 12 && aircraft.x < 13 && aircraft.z > 14 && aircraft.z < 15);
  for (const building of buildings) {
    const size = dimensions(building);
    assert.ok(size.x > 2 * aircraft.x && size.x < 33);
    assert.ok(size.z < 24);
    assert.ok(size.y > 40 && size.y < 200);
    assert.ok(Math.abs(box(building).min.y) < 0.01);
  }
});
test("all 35 buildings stay separated and leave room for the jet on the bridge approach", () => {
  const group = new THREE.Group();
  placeBuildings(group, buildings);
  const blocks = group.children.map(box);
  assert.equal(blocks.length, 35);
  for (const [i, block] of blocks.entries()) {
    assert.ok(block.max.x < 260 || block.min.x > 300);
    for (const other of blocks.slice(i + 1)) assert.ok(!block.intersectsBox(other));
  }
});
