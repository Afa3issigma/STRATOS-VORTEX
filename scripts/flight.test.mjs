import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { rigMeridian } from "../src/stratos/airframe.ts";
import { advanceFlight, runwayContact, trimmedFlight, wheelHeight } from "../src/stratos/flight.ts";
import { getTerrainHeight, runway, slopeAt } from "../src/stratos/terrain.ts";

const start = (speed = 108) => ({ ...trimmedFlight(speed, 235), pos: { x: 280, y: 235, z: 6290 } });
const neutral = { rollI: 0, pitchI: 0, yawI: 0, burner: false, brake: false };
function fly(f, ticks, controls = {}) {
  for (let i = 0; i < ticks; i++) advanceFlight(f, { ...neutral, ...controls }, 1 / 60);
}

test("trimmed flight holds speed and altitude through the valley to the harbor", () => {
  const f = start();
  fly(f, 3300);
  assert.ok(Math.abs(f.pos.z - 350) < 0.01);
  assert.equal(f.pos.y, 235);
  assert.equal(f.speed, 108);
});

test("bank builds gradually and the wing keeps turning after stick release", () => {
  const left = start(),
    right = start();
  for (const [f, sign] of [
    [left, 1],
    [right, -1],
  ]) {
    fly(f, 1, { rollI: sign });
    assert.ok(Math.abs(f.roll) < 0.005);
    fly(f, 23, { rollI: sign });
    fly(f, 75);
    const bank = f.roll;
    const yaw = f.track;
    fly(f, 120);
    assert.ok(sign * bank > 0.44 && Math.abs(f.roll - bank) < 0.005);
    assert.ok(sign * (f.track - yaw) > 0.08 && sign * f.pos.x < sign * 280);
    assert.ok(f.pos.y < 235);
    fly(f, 24, { rollI: -sign });
    fly(f, 70);
    assert.ok(Math.abs(f.roll) < 0.002);
  }
  assert.ok(Math.abs(left.track + right.track) < 1e-6);
});

test("the nose leads the climb and altitude costs speed", () => {
  const f = start();
  fly(f, 17, { pitchI: 1 });
  assert.ok(f.pitch > f.path + 0.04 && f.path > 0);
  fly(f, 180);
  assert.ok(f.speed < 108 && f.pos.y > 250 && f.path > 0);
});

test("the throttle stays set and the engine takes time to spool up", () => {
  const f = start();
  fly(f, 30, { burner: true });
  const desired = f.throttle;
  assert.ok(f.spool < desired && f.speed < 109);
  fly(f, 240);
  assert.equal(f.throttle, desired);
  assert.ok(Math.abs(f.spool - desired) < 0.004 && f.speed > 111);
  fly(f, 120, { brake: true });
  assert.equal(f.throttle, 0);
  assert.ok(f.speed < 108);
});

test("excess angle of attack drops the nose and recovery restores airflow", () => {
  const f = start(50);
  f.pitch = 0.28;
  fly(f, 8);
  assert.ok(f.stalled && f.pitch < 0.28);
  fly(f, 180, { burner: true });
  assert.ok(!f.stalled && f.speed > 50);
});

test("land from Valley Flight, brake to a stop and rotate on the remaining runway", () => {
  const f = start();
  let contact;
  function simulate(ticks, input) {
    for (let i = 0; i < ticks; i++) {
      fly(f, 1, input);
      const { x, z } = f.pos;
      const event = runwayContact(f, getTerrainHeight(x, z), slopeAt(x, z));
      assert.notEqual(event, "crash");
      if (event) contact = { event, z };
    }
  }
  simulate(35, { brake: true, pitchI: -1 });
  simulate(750, { brake: true });
  assert.equal(f.extension, 1);
  simulate(25, { brake: true, pitchI: 1 });
  simulate(1100, { brake: true });
  assert.ok(f.onGround && contact && Math.abs(contact.z - runway.z) < runway.length / 2);
  assert.equal(f.pos.y, runway.altitude + wheelHeight);
  assert.equal(f.speed, 0);
  const stopped = f.pos.z;
  simulate(120, { yawI: 1 });
  assert.equal(f.pos.z, stopped);
  assert.equal(f.yaw, 0);
  simulate(1100, { burner: true, pitchI: 1 });
  assert.ok(!f.onGround && f.pos.y > 65 && f.pos.z > runway.z - runway.length / 2);
});

test("reject hard landings, unextended gear, excessive bank and water", () => {
  for (const override of [{ sink: 8 }, { extension: 0.6 }, { roll: 0.4 }, { speed: 125 }]) {
    const f = { ...start(72), gear: true, extension: 1, ...override };
    f.pos.y = runway.altitude + wheelHeight;
    assert.equal(runwayContact(f, runway.altitude, 0), "crash");
  }
  const f = start(70);
  f.pos.y = 1;
  assert.equal(runwayContact(f, 0, 0), "crash");
});

test("Lumen control surfaces use their hinges and all three gear assemblies retract", async () => {
  const file = await readFile(new URL("../src/stratos/assets/models/jet.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
    "",
  );
  const animate = rigMeridian(scene);
  const wheels = scene.children.filter((c) => c.name.startsWith("Rubber_Wheel"));
  assert.equal(wheels.length, 3);
  animate(0.1, 0, 1, 1, 1, 0, 0.5);
  assert.ok(wheels.every((w) => !w.visible));
  const part = (name) => scene.getObjectByName("Pearl_" + name);
  assert.ok(part("AileronL").rotation.x < 0 && part("AileronR").rotation.x > 0);
  assert.ok(part("ElevatorL").rotation.x < 0 && part("Rudder").rotation.y < 0);
  animate(0.1, 1, 0, 0, 0, 1, 0.5);
  assert.ok(wheels.every((w) => w.visible && w.rotation.z === 0 && w.rotation.x === 0));
});
