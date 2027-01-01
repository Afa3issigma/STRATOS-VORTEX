import assert from "node:assert/strict";
import test from "node:test";
import { elevation, getTerrainHeight, slopeAt } from "../src/stratos/terrain.ts";

test("the harbor channel stays navigable between level city blocks", () => {
  for (let x = 140; x <= 500; x += 10) {
    for (const z of [120, 200, 340, 400]) {
      assert.ok(Math.abs(elevation(x, z) - 4) < 1e-8);
      assert.ok(slopeAt(x, z) < 1e-8);
    }
    for (const z of [250, 268, 285]) {
      assert.ok(elevation(x, z) < -5);
      assert.equal(getTerrainHeight(x, z), 0);
    }
  }
});

test("adjacent tiles agree at the edges and collision stops at sea level", () => {
  for (let x = -3200; x <= 3200; x += 640) {
    for (let z = -2000; z <= 2000; z += 37) {
      const height = elevation(x, z);
      assert.ok(Number.isFinite(height));
      assert.equal(getTerrainHeight(x, z), Math.max(0, height));
      assert.ok(Math.abs(elevation(x - 0.001, z) - elevation(x + 0.001, z)) < 0.1);
      assert.ok(Math.abs(elevation(z, x - 0.001) - elevation(z, x + 0.001)) < 0.1);
    }
  }
});

test("the launch area and wider world both have more land than water", () => {
  for (const radius of [500, 2000, 20000]) {
    let land = 0;
    let hills = 0;
    for (let i = -50; i < 50; i++) {
      for (let j = -50; j < 50; j++) {
        const h = elevation(280 + i * radius / 50, 430 + j * radius / 50);
        if (h > 0) land++;
        if (h > 15) hills++;
      }
    }
    assert.ok(land > 5500 && land < 9000, `land coverage at radius ${radius}`);
    assert.ok(hills > 2000, `elevated terrain at radius ${radius}`);
  }
});
