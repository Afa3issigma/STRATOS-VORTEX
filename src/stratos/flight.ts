// Assisted point-mass flight. SI units, positive pitch up and positive bank left.
// The nose and velocity have distinct angles. Lift changes the flight path,
// while rolling the lift vector produces the turn and reduces vertical lift.
const gravity = 9.81;
const wingLoading = 1780; // N/m²
const liftSlope = 5.2;
const liftAtZero = 0.1;
const maxThrust = 4.35; // acceleration at sea level
export const wheelHeight = 1.71;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const lag = (v: number, target: number, rate: number, dt: number) => v + (target - v) * (1 - Math.exp(-rate * dt));
const dynamicPressure = (speed: number, altitude: number) =>
  (0.6125 * Math.exp(-Math.max(0, altitude) / 9000) * speed * speed) / wingLoading;
const drag = (q: number, cl: number, gear: number, brake: boolean) =>
  gravity * q * (0.024 + 0.052 * cl * cl + 0.021 * gear + (brake ? 0.075 : 0));

export function trimmedFlight(speed: number, altitude: number) {
  const q = dynamicPressure(speed, altitude);
  const cl = 1 / Math.max(0.8, q);
  const throttle = clamp(drag(q, cl, 0, false) / maxThrust, 0, 1);
  return {
    speed,
    throttle,
    spool: throttle,
    path: 0,
    pitch: (cl - liftAtZero) / liftSlope,
    yaw: 0,
    track: 0,
    roll: 0,
    pitchVel: 0,
    rollVel: 0,
    slip: 0,
    sink: 0,
    g: 1,
    gear: false,
    extension: 0,
    manualGear: false,
    onGround: false,
    stalled: false,
  };
}

type Flight = ReturnType<typeof trimmedFlight> & { pos: { x: number; y: number; z: number } };
type Controls = { rollI: number; pitchI: number; yawI: number; burner: boolean; brake: boolean };

export function advanceFlight(f: Flight, input: Controls, dt: number) {
  // Holding either key moves the throttle lever. Release leaves it in place.
  f.throttle = clamp(f.throttle + (input.brake ? -0.66 : input.burner ? 0.48 : 0) * dt, 0, 1);
  f.spool = lag(f.spool, f.throttle, 1.35, dt);
  f.extension = clamp(f.extension + ((f.gear ? 1 : -1) * dt) / 1.65, 0, 1);
  const q = dynamicPressure(f.speed, f.pos.y);
  const thrust = f.spool * maxThrust;
  if (f.onGround) {
    const steer = clamp(input.yawI + input.rollI, -1, 1);
    const steeringRate = Math.min(0.52, f.speed * 0.075, 3.2 / Math.max(f.speed, 1));
    f.track += steer * steeringRate * dt;
    f.yaw = f.track;
    const decel = input.brake ? 5.5 : 0.18;
    f.speed = Math.max(0, f.speed + (thrust - drag(q, 0.1, 1, false) - decel) * dt);
    f.pitch = lag(f.pitch, f.speed > 46 ? Math.max(0, input.pitchI) * 0.16 : 0, 3, dt);
    if (f.speed >= 55 && f.pitch > 0.104) {
      f.onGround = false;
      f.path = 0.04;
      f.pitch = 0.18;
      f.manualGear = false;
    }
  } else {
    const control = clamp(q / 0.95, 0.2, 1);
    f.rollVel = lag(f.rollVel, input.rollI * 1.21 * control, 5.7, dt);
    f.roll = clamp(f.roll + f.rollVel * dt, -1.28, 1.28);
    if (Math.abs(f.roll) >= 1.28) f.rollVel = 0;

    // Pitch trim gives a neutral stick a steady flight path. A stall drops
    // the nose until the wing has airflow again.
    const alpha = f.pitch - f.path;
    const limit = 0.23 + 0.035 * f.extension;
    const excess = Math.max(0, alpha - limit);
    f.stalled = alpha > limit || (f.stalled && alpha > limit - 0.05);
    const pitchRate = f.stalled
      ? -0.34
      : input.pitchI * control * (input.pitchI > 0 ? Math.min(0.32, 35 / Math.max(1, f.speed)) : 0.225);
    f.pitchVel = lag(f.pitchVel, pitchRate, 6.5, dt);
    f.pitch = clamp(f.pitch + f.pitchVel * dt, -0.81, 0.84);
    const cl = clamp(liftAtZero + liftSlope * Math.min(alpha, limit), -0.78, 1.5) * Math.max(0.35, 1 - 3 * excess);
    f.g = clamp(q * cl, -1.3, 3.8);
    const lift = gravity * f.g;
    const speed = Math.max(23, f.speed);
    const horizontal = Math.max(15, speed * Math.cos(f.path));
    f.slip = lag(f.slip, input.yawI * 0.088 * control, 4.7, dt);
    f.track += ((lift * Math.sin(f.roll) + f.slip * 31) / horizontal) * dt;
    f.yaw = f.track + f.slip;
    f.path = clamp(f.path + ((lift * Math.cos(f.roll) - gravity * Math.cos(f.path)) * dt) / speed, -1.23, 1.18);
    const resistance = drag(q, cl, f.extension, input.brake) + 2.4 * excess + Math.abs(f.slip) * 4;
    f.speed = Math.max(0, f.speed + (thrust - resistance - gravity * Math.sin(f.path)) * dt);
  }
  const groundSpeed = f.speed * Math.cos(f.path);
  f.pos.x -= Math.sin(f.track) * groundSpeed * dt;
  f.pos.z -= Math.cos(f.track) * groundSpeed * dt;
  f.sink = -f.speed * Math.sin(f.path);
  f.pos.y -= f.sink * dt;
}

export function runwayContact(f: Flight, ground: number, slope: number) {
  const agl = f.pos.y - ground;
  if (!f.manualGear && !f.onGround) {
    if (agl < 85 && f.speed < 102 && f.sink > 0.5) f.gear = true;
    if (agl > 100 && f.speed > 105) f.gear = false;
  }
  if (!f.onGround && f.pos.y > ground + wheelHeight) return;
  if (ground <= 0 || slope > 0.21 || f.extension < 0.98 || Math.abs(f.roll) > 0.16 || f.sink > 6.5 || f.speed > 110)
    return "crash";
  f.pos.y = ground + wheelHeight;
  if (f.onGround) return;
  const firm = f.sink > 3.5;
  Object.assign(f, {
    onGround: true,
    stalled: false,
    path: 0,
    roll: 0,
    rollVel: 0,
    pitchVel: 0,
    slip: 0,
    sink: 0,
    g: 1,
    throttle: 0,
  });
  return firm ? "FIRM" : "GREASED";
}
