import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      getRoll: () => number;
      isAlive: () => boolean;
      setKeys: (codes: string[]) => void;
    };
  }
}

const SAVE_KEY = "stratos-vortex-v1";
const WORLD = 1800;
const SEGS = 128;
const STEP = 1 / 60;

type Mode = "menu" | "free" | "gates" | "intercept";

const held = new Set<string>();
let scripted: string[] | null = null;
const stick = { x: 0, y: 0, burner: false, brake: false, fire: false };

function pressed(code: string) {
  if (scripted?.includes(code)) return true;
  return held.has(code);
}

function hash(ix: number, iz: number) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridged(x: number, z: number) {
  let amp = 0.55;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < 5; i++) {
    let n = vnoise(x * f, z * f) * 2 - 1;
    n = 1 - Math.abs(n);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.07;
  }
  return sum / norm;
}

function smooth(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function heightAt(x: number, z: number) {
  const r = Math.hypot(x, z) / (WORLD * 0.92);
  let mask = smooth(1.08 - r);
  mask = Math.max(mask, Math.exp(-((x + 780) ** 2 + (z - 520) ** 2) / (280 * 280)) * 0.9);
  mask = Math.max(mask, Math.exp(-((x - 980) ** 2 + (z + 640) ** 2) / (220 * 220)) * 0.75);
  const warpX = x * 0.0016 + vnoise(x * 0.0004, z * 0.0004) * 1.4;
  const warpZ = z * 0.0016 + vnoise(x * 0.0004 + 8, z * 0.0004) * 1.4;
  let h = ridged(warpX, warpZ);
  const bay = Math.exp(-((x - 280) ** 2) / (260 * 260) - ((z + 10) ** 2) / (200 * 200));
  h = h * (1 - bay * 0.9) + 0.05 * bay;
  const along = smooth((x - 80) / 80) * (1 - smooth((x - 430) / 80));
  const across = Math.exp(-((z + 40) ** 2) / (58 * 58));
  h *= 1 - across * along * 0.97;
  return (h * 1.2 - 0.22) * mask * 250;
}

function slopeAt(x: number, z: number) {
  const e = 6;
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (e * 2);
}

const TODS = [
  {
    id: "Golden Hour",
    elev: 0.32,
    az: 0.9,
    zenith: new THREE.Color("#16325c"),
    horizon: new THREE.Color("#e4a15a"),
    sun: new THREE.Color("#ffe0b0"),
    intensity: 2.5,
    storm: 0,
    night: 0,
    fog: 0.00032,
    exposure: 1.08,
  },
  {
    id: "Alpine Storm",
    elev: 0.55,
    az: 2.4,
    zenith: new THREE.Color("#1a222c"),
    horizon: new THREE.Color("#5c6168"),
    sun: new THREE.Color("#c5d0da"),
    intensity: 0.7,
    storm: 1,
    night: 0,
    fog: 0.00085,
    exposure: 0.92,
  },
  {
    id: "Midnight Neon",
    elev: -0.08,
    az: 3.6,
    zenith: new THREE.Color("#050712"),
    horizon: new THREE.Color("#1a1030"),
    sun: new THREE.Color("#8ea0b3"),
    intensity: 0.22,
    storm: 0,
    night: 1,
    fog: 0.00042,
    exposure: 1.15,
  },
];

export function mountStratos(root: HTMLElement) {
  root.replaceChildren();
  const canvas = document.createElement("canvas");
  canvas.className = "view";
  root.append(canvas);

  const ui = document.createElement("div");
  ui.innerHTML = `
    <div class="menu" id="menu">
      <p class="sub">COASTAL INTERCEPT</p>
      <h1>STRATOS</h1>
      <p class="sub">// VORTEX</p>
      <p class="lede">A twin-tail over fjords, a neon bay, and weather you can switch mid-flight. Models built in Lumen. The rest of the archipelago is procedural.</p>
      <div class="modes">
        <button class="primary" id="go-free" type="button">Start</button>
        <button id="go-gates" type="button">Gate Run</button>
        <button id="go-hunt" type="button">Intercept</button>
      </div>
      <div class="row">
        <label><input id="mouse" type="checkbox" /> Mouse steer</label>
        <span id="best"></span>
      </div>
      <p class="keys">W S pitch · A D roll · Q E yaw · Shift burner · Ctrl brake · Space fire · C camera · T time · M mute · R respawn</p>
    </div>
    <div class="hud hidden" id="hud">
      <button class="icon-btn" id="gfx" type="button">Graphics</button>
      <div class="drawer" id="drawer">
        <button type="button" data-k="refl">Reflections</button>
        <button type="button" data-k="clouds">Clouds</button>
        <button type="button" data-k="glow">Sun glow</button>
        <button type="button" data-k="lens">Lens streak</button>
        <button type="button" data-k="vapor">Vapor</button>
        <button type="button" data-k="trees">Foliage</button>
        <p class="fps" id="fps">FPS</p>
      </div>
      <div class="cluster tl">
        <span class="k" id="mode-label">Free Flight</span>
        <span class="v" id="score">0</span>
        <span class="k" id="combo">combo 1</span>
      </div>
      <div class="cluster tr">
        <span class="k" id="tod">Golden Hour</span>
        <span class="k" id="cam-label">Chase</span>
        <span class="k" id="lock">No lock</span>
      </div>
      <div class="banner" id="banner"></div>
      <div class="cluster bl">
        <div><span class="k">Speed</span><div class="v" id="spd">0<em>kt</em></div></div>
        <div><span class="k">Mach</span><div class="v" id="mach">0</div></div>
        <div><span class="k">Alt</span><div class="v" id="alt">0<em>m</em></div></div>
        <div><span class="k">G</span><div class="v" id="g">1</div></div>
        <div><span class="k">Burner</span><div class="ab"><i id="ab"></i></div></div>
      </div>
      <div class="cluster br">
        <canvas class="radar" id="radar" width="160" height="160"></canvas>
        <button class="icon-btn static" id="to-menu" type="button">Menu</button>
      </div>
      <div class="touch">
        <div class="stick" id="stick"><i id="knob"></i></div>
        <div class="pad">
          <button type="button" id="t-burn">Burn</button>
          <button type="button" id="t-brake">Brake</button>
          <button type="button" id="t-fire">Fire</button>
        </div>
      </div>
    </div>`;
  root.append(ui);

  const menu = root.querySelector<HTMLElement>("#menu")!;
  const hud = root.querySelector<HTMLElement>("#hud")!;
  const banner = root.querySelector<HTMLElement>("#banner")!;
  const radar = root.querySelector<HTMLCanvasElement>("#radar")!;
  const rctx = radar.getContext("2d")!;
  const bestEl = root.querySelector<HTMLElement>("#best")!;

  const settings = {
    refl: true,
    clouds: true,
    glow: true,
    lens: true,
    vapor: true,
    trees: true,
    mouse: false,
    muted: false,
  };

  let best = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}") as { best?: number };
    best = saved.best || 0;
  } catch {
    best = 0;
  }
  bestEl.textContent = best ? `Best ${best}` : "";

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x071018, 1);
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.35, 9000);
  const reflCam = new THREE.PerspectiveCamera(70, 1, 0.35, 9000);
  const reflTarget = new THREE.WebGLRenderTarget(512, 512);
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.2);

  const sunDir = new THREE.Vector3(0.4, 0.5, 0.2).normalize();
  const hemi = new THREE.HemisphereLight(0x8ea0b3, 0x1a2420, 0.55);
  const sun = new THREE.DirectionalLight(0xffe0b0, 2.4);
  scene.add(hemi, sun, sun.target);
  scene.add(new THREE.AmbientLight(0x203040, 0.25));

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sunDir: { value: sunDir },
      zenith: { value: TODS[0].zenith.clone() },
      horizon: { value: TODS[0].horizon.clone() },
      sunColor: { value: TODS[0].sun.clone() },
      storm: { value: 0 },
      clouds: { value: 1 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vDir = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 sunDir;
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 sunColor;
      uniform float storm;
      uniform float clouds;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        float a = hash(i), b = hash(i+vec2(1.0,0.0)), c = hash(i+vec2(0.0,1.0)), d = hash(i+vec2(1.0,1.0));
        vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
      }
      void main() {
        vec3 dir = normalize(vDir - cameraPosition);
        float t = smoothstep(-0.05, 0.65, dir.y);
        vec3 col = mix(horizon, zenith, t);
        float nd = noise(dir.xz / max(dir.y, 0.15) * 3.0);
        float cl = smoothstep(0.45, 0.75, nd) * smoothstep(0.05, 0.35, dir.y) * clouds;
        col = mix(col, mix(horizon, vec3(1.0), 0.35), cl * 0.55);
        float mu = max(dot(dir, normalize(sunDir)), 0.0);
        col += sunColor * (pow(mu, 1200.0) * 3.5 + pow(mu, 6.0) * 0.45);
        col = mix(col, col * vec3(0.45, 0.5, 0.58), storm * 0.65);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 16), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const oceanMat = new THREE.ShaderMaterial({
    transparent: false,
    uniforms: {
      time: { value: 0 },
      sunDir: { value: sunDir },
      sunColor: { value: new THREE.Color("#ffe0b0") },
      horizon: { value: new THREE.Color("#e4a15a") },
      deep: { value: new THREE.Color("#062028") },
      shallow: { value: new THREE.Color("#1a7a86") },
      refl: { value: reflTarget.texture },
      reflAmt: { value: 0.45 },
      res: { value: new THREE.Vector2(1, 1) },
      storm: { value: 0 },
    },
    vertexShader: `
      uniform float time;
      uniform float storm;
      varying vec3 vWorld;
      varying vec3 vNormal;
      void wave(vec2 dir, float amp, float freq, float speed, inout float h, inout float dx, inout float dz, vec2 xz) {
        float p = dot(dir, xz) * freq + time * speed;
        h += amp * sin(p);
        float c = amp * freq * cos(p);
        dx += dir.x * c;
        dz += dir.y * c;
      }
      void main() {
        vec2 xz = position.xz;
        float amp = mix(1.0, 2.4, storm);
        float h = 0.0; float dx = 0.0; float dz = 0.0;
        wave(normalize(vec2(1.0, 0.3)), 0.55 * amp, 0.045, 1.1, h, dx, dz, xz);
        wave(normalize(vec2(-0.4, 1.0)), 0.35 * amp, 0.08, 1.6, h, dx, dz, xz);
        wave(normalize(vec2(0.8, -0.6)), 0.22 * amp, 0.13, 2.0, h, dx, dz, xz);
        wave(normalize(vec2(-1.0, -0.2)), 0.12 * amp, 0.22, 2.6, h, dx, dz, xz);
        vec3 p = position + vec3(dx * 0.35, h, dz * 0.35);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * vec3(-dx, 1.0, -dz));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform vec3 horizon;
      uniform vec3 deep;
      uniform vec3 shallow;
      uniform sampler2D refl;
      uniform float reflAmt;
      uniform vec2 res;
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, view), 0.0), 4.0);
        vec3 col = mix(deep, shallow, fres);
        vec3 halfv = normalize(normalize(sunDir) + view);
        float spec = pow(max(dot(n, halfv), 0.0), 90.0);
        col += sunColor * spec;
        float foam = smoothstep(0.35, 0.9, length(n.xz));
        col = mix(col, vec3(0.85, 0.9, 0.92), foam * 0.45);
        vec2 uv = gl_FragCoord.xy / res;
        vec3 mirror = texture2D(refl, vec2(uv.x, 1.0 - uv.y)).rgb;
        col = mix(col, mirror, fres * reflAmt);
        float dist = distance(vWorld.xz, cameraPosition.xz);
        col = mix(col, horizon, smoothstep(500.0, 2400.0, dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(WORLD * 2.4, WORLD * 2.4, 180, 180), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = 0;
  scene.add(ocean);

  const flareScene = new THREE.Scene();
  const flareCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const flareMat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      sunUV: { value: new THREE.Vector2(0.5, 0.5) },
      color: { value: new THREE.Color("#ffe0b0") },
      glow: { value: 1 },
      lens: { value: 1 },
      res: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform vec2 sunUV;
      uniform vec3 color;
      uniform float glow;
      uniform float lens;
      uniform vec2 res;
      void main() {
        vec2 uv = gl_FragCoord.xy / res;
        vec2 d = uv - sunUV;
        d.x *= res.x / res.y;
        float r = length(d);
        float g = pow(max(0.0, 1.0 - r * 1.15), 2.2) * glow;
        float streak = exp(-abs(d.y) * 28.0) * exp(-d.x * d.x * 1.6) * lens;
        float a = (g + streak) * 0.55;
        if (sunUV.x < -0.2 || sunUV.x > 1.2 || sunUV.y < -0.2 || sunUV.y > 1.2) a = 0.0;
        gl_FragColor = vec4(color, a);
      }`,
  });
  flareScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flareMat));

  // --- TERRAIN ---
  const tGeo = new THREE.PlaneGeometry(WORLD * 2, WORLD * 2, SEGS, SEGS);
  tGeo.rotateX(-Math.PI / 2);
  const tPos = tGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(tPos.count * 3);
  const sand = new THREE.Color("#b7a07a");
  const grass = new THREE.Color("#3d6a45");
  const rock = new THREE.Color("#5c636c");
  const snow = new THREE.Color("#e7eef4");
  const wet = new THREE.Color("#1c3a44");
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const h = heightAt(x, z);
    tPos.setY(i, h);
    const s = slopeAt(x, z);
    const col = wet.clone();
    if (h > 1.5) col.lerp(sand, smooth(h / 6));
    if (h > 4) col.lerp(grass, smooth((h - 4) / 10) * (1 - smooth(s / 0.85)));
    if (s > 0.45) col.lerp(rock, smooth((s - 0.45) / 0.5));
    if (h > 145) col.lerp(snow, smooth((h - 145) / 40));
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  tGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  tGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    tGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02 }),
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xd5dde6,
    roughness: 1,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), puffMat, 40);
  const puffDummy = new THREE.Object3D();
  for (let i = 0; i < 40; i++) {
    const a = hash(i, 3) * Math.PI * 2;
    const rad = 200 + hash(i, 9) * 1100;
    puffDummy.position.set(Math.cos(a) * rad, 260 + hash(i, 4) * 220, Math.sin(a) * rad);
    const s = 40 + hash(i, 5) * 70;
    puffDummy.scale.set(s, s * 0.45, s);
    puffDummy.updateMatrix();
    puffs.setMatrixAt(i, puffDummy.matrix);
  }
  scene.add(puffs);

  const loader = new GLTFLoader();
  const emissives: THREE.MeshStandardMaterial[] = [];

  function strip(obj: THREE.Object3D) {
    const kill: THREE.Object3D[] = [];
    obj.traverse((o) => {
      const any = o as THREE.Light & THREE.Camera;
      if (any.isLight || any.isCamera) kill.push(o);
    });
    for (const o of kill) o.parent?.remove(o);
  }

  function tagEmissive(obj: THREE.Object3D) {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const sm = m as THREE.MeshStandardMaterial;
        if (sm.emissive && sm.emissiveIntensity > 0.05 && sm.userData.baseEm == null) {
          sm.userData.baseEm = sm.emissiveIntensity;
          emissives.push(sm);
        }
      }
    });
  }

  const craft = new THREE.Group();
  craft.rotation.order = "YXZ";
  scene.add(craft);

  const state = {
    mode: "menu" as Mode,
    camMode: 0,
    tod: 0,
    pos: new THREE.Vector3(280, 180, 360),
    yaw: 0,
    pitch: 0.04,
    roll: 0,
    rollVel: 0,
    pitchVel: 0,
    speed: 0,
    ab: 1,
    score: 0,
    combo: 1,
    gate: 0,
    message: "",
    messageT: 0,
    cool: 0,
    boom: 0,
    wasSuper: false,
    g: 1,
    alive: true,
    crashT: 0,
    mouse: false,
  };

  const gates: THREE.Mesh[] = [];
  const gatePos = [
    [280, 120, 200],
    [280, 70, 40],
    [280, 26, -40],
    [160, 36, -40],
    [40, 70, -120],
    [-120, 110, -40],
    [-40, 48, 80],
    [80, 20, 200],
    [200, 22, 280],
    [340, 80, 120],
    [400, 120, -20],
    [300, 90, -160],
  ];
  const gateMat = new THREE.MeshBasicMaterial({
    color: 0x3ddcff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const gateMatNext = gateMat.clone();
  gateMatNext.color.set(0xe4a15a);
  for (let i = 0; i < gatePos.length; i++) {
    const g = new THREE.Mesh(new THREE.TorusGeometry(16, 0.45, 8, 28), i === 0 ? gateMatNext : gateMat);
    const p = gatePos[i];
    const ground = heightAt(p[0], p[2]);
    g.position.set(p[0], Math.max(p[1], ground + 24), p[2]);
    const n = gatePos[i + 1] || [p[0], p[1], p[2] - 80];
    g.lookAt(n[0], g.position.y, n[2]);
    g.visible = false;
    scene.add(g);
    gates.push(g);
  }

  type Drone = {
    obj: THREE.Object3D;
    rotors: THREE.Object3D[];
    cx: number;
    cz: number;
    r: number;
    ang: number;
    alive: boolean;
    hide: number;
  };
  const drones: Drone[] = [];

  type Missile = { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; alive: boolean };
  const missiles: Missile[] = [];
  const missileGeo = new THREE.ConeGeometry(0.25, 2.2, 8);
  missileGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 16; i++) {
    const mesh = new THREE.Mesh(
      missileGeo,
      new THREE.MeshBasicMaterial({ color: 0xe7eef4 }),
    );
    mesh.visible = false;
    scene.add(mesh);
    missiles.push({ mesh, vel: new THREE.Vector3(), life: 0, alive: false });
  }

  const boomTex = glowTexture("rgba(255,220,180,1)");
  const explosions: { sprite: THREE.Sprite; life: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: boomTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    sprite.visible = false;
    sprite.scale.setScalar(8);
    scene.add(sprite);
    explosions.push({ sprite, life: 0 });
  }

  const trees = new THREE.Group();
  scene.add(trees);
  const buildings = new THREE.Group();
  scene.add(buildings);

  const m4 = new THREE.Matrix4();
  const treeInst: THREE.InstancedMesh[] = [];
  let jetParts: Record<string, THREE.Object3D | undefined> = {};
  const flames: THREE.Mesh[] = [];
  const burnerLight = new THREE.PointLight(0xff6a2c, 0, 30);
  craft.add(burnerLight);

  const machRing = new THREE.Mesh(
    new THREE.TorusGeometry(7, 0.12, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xe7eef4, transparent: true, opacity: 0, depthWrite: false }),
  );
  craft.add(machRing);

  const trailLen = 36;
  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(trailLen * 2 * 3);
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  const trailIdx: number[] = [];
  for (let i = 0; i < trailLen - 1; i++) {
    const a = i * 2;
    trailIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  trailGeo.setIndex(trailIdx);
  const trail = new THREE.Mesh(
    trailGeo,
    new THREE.MeshBasicMaterial({
      color: 0xd5e6ee,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  scene.add(trail);
  const trailL: THREE.Vector3[] = [];
  const trailR: THREE.Vector3[] = [];

  const runway = new THREE.Mesh(
    new THREE.BoxGeometry(90, 0.3, 14),
    new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.45, metalness: 0.4 }),
  );
  runway.position.set(200, Math.max(0.4, heightAt(200, 70) + 0.2), 70);
  scene.add(runway);

  const audio = makeAudio();

  function say(text: string) {
    state.message = text;
    state.messageT = 1.6;
  }

  function saveBest() {
    if (state.score > best) {
      best = Math.floor(state.score);
      bestEl.textContent = `Best ${best}`;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, best }));
      } catch {
        /* ignore quota */
      }
    }
  }

  function respawn() {
    const ground = heightAt(280, 360);
    state.pos.set(280, Math.max(ground + 90, 170), 360);
    state.yaw = 0;
    state.pitch = 0.02;
    state.roll = 0;
    state.rollVel = 0;
    state.pitchVel = 0;
    state.speed = state.mode === "menu" ? 0 : 180;
    state.ab = 1;
    state.alive = true;
    state.crashT = 0;
    state.wasSuper = false;
    trailL.length = 0;
    trailR.length = 0;
    craft.position.copy(state.pos);
  }

  function crash() {
    if (!state.alive || state.mode === "menu") return;
    state.alive = false;
    state.crashT = 1.5;
    state.combo = 1;
    spawnBoom(state.pos, 28);
    audio.boom(0.4);
    say("TERRAIN");
  }

  function spawnBoom(pos: THREE.Vector3, scale: number) {
    const slot = explosions.find((e) => e.life <= 0) ?? explosions[0];
    slot.life = 0.8;
    slot.sprite.visible = true;
    slot.sprite.position.copy(pos);
    slot.sprite.scale.setScalar(scale);
    (slot.sprite.material as THREE.SpriteMaterial).opacity = 1;
  }

  function fire() {
    if (state.cool > 0 || state.mode === "menu" || !state.alive) return;
    const slot = missiles.find((m) => !m.alive);
    if (!slot) return;
    state.cool = 0.28;
    slot.alive = true;
    slot.life = 4.5;
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(craft.quaternion);
    slot.mesh.position.copy(state.pos).addScaledVector(nose, 10);
    slot.vel.copy(nose).multiplyScalar(state.speed + 220);
    slot.mesh.visible = true;
    slot.mesh.quaternion.copy(craft.quaternion);
    audio.shot();
  }

  function applyTOD() {
    const t = TODS[state.tod];
    sunDir.set(Math.cos(t.elev) * Math.sin(t.az), Math.sin(t.elev), Math.cos(t.elev) * Math.cos(t.az)).normalize();
    sun.position.copy(sunDir).multiplyScalar(2000);
    sun.color.copy(t.sun);
    sun.intensity = t.intensity;
    hemi.intensity = 0.35 + (1 - t.night) * 0.35;
    renderer.toneMappingExposure = t.exposure;
    (skyMat.uniforms.zenith.value as THREE.Color).copy(t.zenith);
    (skyMat.uniforms.horizon.value as THREE.Color).copy(t.horizon);
    (skyMat.uniforms.sunColor.value as THREE.Color).copy(t.sun);
    skyMat.uniforms.storm.value = t.storm;
    (oceanMat.uniforms.sunColor.value as THREE.Color).copy(t.sun);
    (oceanMat.uniforms.horizon.value as THREE.Color).copy(t.horizon);
    oceanMat.uniforms.storm.value = t.storm;
    (flareMat.uniforms.color.value as THREE.Color).copy(t.sun);
    scene.fog = new THREE.FogExp2(t.horizon.getHex(), t.fog);
    const night = 1 + t.night * 2.8;
    for (const m of emissives) m.emissiveIntensity = (m.userData.baseEm as number) * night * (t.storm ? 0.65 : 1);
    const todEl = root.querySelector("#tod");
    if (todEl) todEl.textContent = t.id;
  }

  function showMode(mode: Mode) {
    state.mode = mode;
    state.score = 0;
    state.combo = 1;
    state.gate = 0;
    menu.classList.toggle("hidden", mode !== "menu");
    hud.classList.toggle("hidden", mode === "menu");
    for (let i = 0; i < gates.length; i++) {
      gates[i].visible = mode === "gates";
      (gates[i].material as THREE.MeshBasicMaterial).color.set(i === 0 ? 0xe4a15a : 0x3ddcff);
    }
    const label = mode === "gates" ? "Gate Run" : mode === "intercept" ? "Intercept" : "Free Flight";
    const ml = root.querySelector("#mode-label");
    if (ml) ml.textContent = label;
    if (mode !== "menu") {
      audio.unlock();
      respawn();
      say(label.toUpperCase());
    } else {
      state.speed = 0;
    }
  }

  root.querySelector("#go-free")?.addEventListener("click", () => showMode("free"));
  root.querySelector("#go-gates")?.addEventListener("click", () => showMode("gates"));
  root.querySelector("#go-hunt")?.addEventListener("click", () => showMode("intercept"));
  root.querySelector("#to-menu")?.addEventListener("click", () => {
    saveBest();
    showMode("menu");
  });
  root.querySelector("#mouse")?.addEventListener("change", (e) => {
    settings.mouse = (e.target as HTMLInputElement).checked;
  });
  root.querySelector("#gfx")?.addEventListener("click", () => {
    root.querySelector("#drawer")?.classList.toggle("open");
  });
  root.querySelectorAll<HTMLButtonElement>("#drawer button").forEach((btn) => {
    const k = btn.dataset.k as keyof typeof settings;
    const sync = () => btn.classList.toggle("on", Boolean(settings[k]));
    sync();
    btn.addEventListener("click", () => {
      if (k === "trees" || k === "refl" || k === "clouds" || k === "glow" || k === "lens" || k === "vapor") {
        (settings[k] as boolean) = !settings[k];
        sync();
      }
    });
  });

  const stickEl = root.querySelector<HTMLElement>("#stick")!;
  const knob = root.querySelector<HTMLElement>("#knob")!;
  function setStick(cx: number, cy: number, on: boolean) {
    const rect = stickEl.getBoundingClientRect();
    const x = (cx - (rect.left + rect.width / 2)) / (rect.width / 2);
    const y = -((cy - (rect.top + rect.height / 2)) / (rect.height / 2));
    stick.x = on ? Math.max(-1, Math.min(1, x)) : 0;
    stick.y = on ? Math.max(-1, Math.min(1, y)) : 0;
    knob.style.transform = `translate(${stick.x * 28}px, ${-stick.y * 28}px)`;
  }
  stickEl.addEventListener("pointerdown", (e) => {
    stickEl.setPointerCapture(e.pointerId);
    setStick(e.clientX, e.clientY, true);
  });
  stickEl.addEventListener("pointermove", (e) => {
    if (e.pressure === 0 && e.buttons === 0) return;
    setStick(e.clientX, e.clientY, true);
  });
  stickEl.addEventListener("pointerup", () => setStick(0, 0, false));
  const bindHold = (id: string, key: "burner" | "brake" | "fire") => {
    const el = root.querySelector(id);
    el?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      stick[key] = true;
    });
    const up = () => {
      stick[key] = false;
    };
    el?.addEventListener("pointerup", up);
    el?.addEventListener("pointerleave", up);
  };
  bindHold("#t-burn", "burner");
  bindHold("#t-brake", "brake");
  bindHold("#t-fire", "fire");

  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (down) {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      held.add(e.code);
      if (e.code === "KeyC") state.camMode = (state.camMode + 1) % 3;
      if (e.code === "KeyT" && state.mode !== "menu") {
        state.tod = (state.tod + 1) % TODS.length;
        applyTOD();
      }
      if (e.code === "KeyM") settings.muted = !settings.muted;
      if (e.code === "KeyR") respawn();
    } else held.delete(e.code);
  };
  const down = (e: KeyboardEvent) => onKey(e, true);
  const up = (e: KeyboardEvent) => onKey(e, false);
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", () => held.clear());

  let pointer = { x: 0, y: 0 };
  const move = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
  };
  root.addEventListener("pointermove", move);

  window.__controlsTest = {
    getYaw: () => state.yaw,
    getSpeed: () => state.speed,
    getRoll: () => state.roll,
    isAlive: () => state.alive,
    setKeys: (codes: string[]) => {
      scripted = codes.slice();
    },
  };

  let running = true;
  let acc = 0;
  let last = performance.now();
  let fpsS = 0;
  let fpsN = 0;
  let fps = 60;
  let fireWas = false;
  const clock = new THREE.Timer();
  clock.connect(document);

  const tmp = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const upV = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const camUp = new THREE.Vector3(0, 1, 0);
  const sunProj = new THREE.Vector3();

  function readInput() {
    let rollI = 0;
    let pitchI = 0;
    let yawI = 0;
    if (pressed("KeyA") || pressed("ArrowLeft")) rollI += 1;
    if (pressed("KeyD") || pressed("ArrowRight")) rollI -= 1;
    if (pressed("KeyW") || pressed("ArrowUp")) pitchI += 1;
    if (pressed("KeyS") || pressed("ArrowDown")) pitchI -= 1;
    if (pressed("KeyQ")) yawI += 1;
    if (pressed("KeyE")) yawI -= 1;
    rollI += -stick.x;
    pitchI += stick.y;
    if (settings.mouse && state.mode !== "menu") {
      rollI += Math.max(-1, Math.min(1, -pointer.x * 1.35));
      pitchI += Math.max(-1, Math.min(1, -pointer.y * 1.05));
    }
    const burner = pressed("ShiftLeft") || pressed("ShiftRight") || stick.burner;
    const brake = pressed("ControlLeft") || pressed("ControlRight") || stick.brake;
    const fireDown = pressed("Space") || stick.fire;
    return {
      rollI: Math.max(-1, Math.min(1, rollI)),
      pitchI: Math.max(-1, Math.min(1, pitchI)),
      yawI: Math.max(-1, Math.min(1, yawI)),
      burner,
      brake,
      fireEdge: fireDown && !fireWas,
      fireDown,
    };
  }

  function sim(dt: number, input: ReturnType<typeof readInput>) {
    if (state.mode === "menu" || !state.alive) {
      if (!state.alive) {
        state.crashT -= dt;
        state.speed *= 1 - dt * 2;
        if (state.crashT <= 0) respawn();
      }
      return;
    }
    state.roll += (input.rollI * 1.2 - state.roll) * Math.min(1, dt * 12);
    state.pitch += (input.pitchI * 0.7 - state.pitch * 0.35) * Math.min(1, dt * 6);
    state.pitch = Math.max(-0.95, Math.min(1.05, state.pitch));
    state.rollVel = input.rollI;
    state.pitchVel = input.pitchI;
    const bankYaw = state.roll * 2.4 * Math.min(1, state.speed / 70);
    state.yaw += (bankYaw + input.rollI * 0.45 + input.yawI * 0.85) * dt;

    if (input.burner && state.ab > 0) state.ab = Math.max(0, state.ab - dt * 0.18);
    else state.ab = Math.min(1, state.ab + dt * 0.07);
    const throttle = input.burner && state.ab > 0.02 ? 1 : input.brake ? 0.12 : 0.58;
    const climb = Math.sin(state.pitch);
    const thrust = throttle * 90;
    const drag = state.speed * 0.045 + state.speed * state.speed * 0.00009;
    state.speed += (thrust - drag - climb * 18) * dt;
    state.speed = Math.max(55, Math.min(520, state.speed));

    craft.rotation.set(state.pitch, state.yaw, state.roll);
    craft.updateMatrixWorld();
    forward.set(0, 0, -1).applyQuaternion(craft.quaternion);
    state.pos.addScaledVector(forward, state.speed * dt);
    const ground = heightAt(state.pos.x, state.pos.z);
    const agl = state.pos.y - Math.max(ground, 0);
    if (state.pos.y < ground + 2.4) crash();
    if (ground < 1 && state.pos.y < 1.3) crash();

    state.g = 1 + Math.abs(state.rollVel) * state.speed * 0.004 + Math.abs(state.pitchVel) * state.speed * 0.003;

    if (agl < 15 && agl > 2 && ground < 1.2) {
      state.score += 50 * dt * state.combo;
      if (state.messageT < 0.4) say("WAVE SKIM");
    }
    if (Math.abs(state.roll) > 1.05) {
      const sideH = heightAt(state.pos.x + Math.cos(state.yaw) * 22, state.pos.z - Math.sin(state.yaw) * 22);
      if (Math.abs(sideH - state.pos.y) < 22 && sideH > 12) {
        state.score += 80 * dt * state.combo;
        if (state.messageT < 0.3) say("DANGER CLOSE");
      }
    }
    const mach = state.speed / 295;
    if (mach > 1 && !state.wasSuper) {
      state.wasSuper = true;
      state.boom = 1;
      audio.boom(0.9);
      say("SONIC");
      state.score += 250;
    }
    if (mach < 0.96) state.wasSuper = false;
    state.boom = Math.max(0, state.boom - dt);

    if (state.mode === "gates") {
      const g = gates[state.gate];
      if (g) {
        tmp.copy(state.pos).sub(g.position);
        const axial = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
        const along = tmp.dot(axial);
        const radial = Math.sqrt(Math.max(0, tmp.lengthSq() - along * along));
        if (Math.abs(along) < 12 && radial < 15) {
          state.score += 500 * state.combo;
          state.combo = Math.min(8, state.combo + 0.5);
          state.ab = Math.min(1, state.ab + 0.35);
          state.gate = (state.gate + 1) % gates.length;
          audio.chime();
          say(`GATE ${state.gate}`);
          for (let i = 0; i < gates.length; i++) {
            (gates[i].material as THREE.MeshBasicMaterial).color.set(i === state.gate ? 0xe4a15a : 0x3ddcff);
          }
        }
      }
    }

    let lockName = "No lock";
    let locked: Drone | null = null;
    let bestDot = 0.9;
    for (const d of drones) {
      if (!d.alive) continue;
      tmp.copy(d.obj.position).sub(state.pos);
      const dist = tmp.length();
      const dot = tmp.normalize().dot(forward);
      if (dist < 950 && dot > bestDot) {
        bestDot = dot;
        locked = d;
        lockName = "LOCK";
      }
    }
    const lockEl = root.querySelector("#lock");
    if (lockEl) lockEl.textContent = lockName;

    if (input.fireEdge) fire();
    for (const m of missiles) {
      if (!m.alive) continue;
      if (locked) {
        tmp.copy(locked.obj.position).sub(m.mesh.position).normalize();
        m.vel.lerp(tmp.multiplyScalar(m.vel.length()), 1 - Math.exp(-2.4 * dt));
      }
      m.mesh.position.addScaledVector(m.vel, dt);
      m.mesh.lookAt(m.mesh.position.clone().add(m.vel));
      m.life -= dt;
      if (m.life <= 0) {
        m.alive = false;
        m.mesh.visible = false;
      }
      for (const d of drones) {
        if (!d.alive) continue;
        if (m.mesh.position.distanceTo(d.obj.position) < 6) {
          d.alive = false;
          d.hide = 4;
          d.obj.visible = false;
          m.alive = false;
          m.mesh.visible = false;
          spawnBoom(d.obj.position, 18);
          audio.boom(0.55);
          if (state.mode === "intercept") {
            state.score += 800 * state.combo;
            state.combo = Math.min(8, state.combo + 1);
          } else state.score += 200;
          say("SPLASH");
        }
      }
    }

    state.score += dt * 8;
    state.messageT -= dt;
    state.cool = Math.max(0, state.cool - dt);
    if (state.combo > 1) state.combo = Math.max(1, state.combo - dt * 0.05);
  }

  function render(dt: number, time: number) {
    const t = TODS[state.tod];
    if (t.storm && Math.random() < dt * 1.5) hemi.intensity = 1.6;
    skyMat.uniforms.clouds.value = settings.clouds ? 1 : 0;
    puffs.visible = settings.clouds;
    oceanMat.uniforms.time.value = time;
    oceanMat.uniforms.reflAmt.value = settings.refl ? 0.5 : 0.12;

    craft.position.copy(state.pos);
    craft.rotation.set(state.pitch, state.yaw, state.roll);
    craft.updateMatrixWorld(true);
    forward.set(0, 0, -1).applyQuaternion(craft.quaternion);
    right.set(1, 0, 0).applyQuaternion(craft.quaternion);
    upV.set(0, 1, 0).applyQuaternion(craft.quaternion);

    const burn = (pressed("ShiftLeft") || pressed("ShiftRight") || stick.burner) && state.ab > 0.02 && state.mode !== "menu";
    for (const f of flames) {
      f.visible = settings.vapor && state.mode !== "menu";
      const s = burn ? 1.6 + Math.sin(time * 40) * 0.25 : 0.45;
      f.scale.set(s, s, burn ? 2.4 : 0.7);
      (f.material as THREE.MeshBasicMaterial).color.set(burn ? 0x9ad8ff : 0xff6a2c);
    }
    burnerLight.intensity = burn ? 8 : 0.4;

    const ail = (pressed("KeyA") ? 0.5 : 0) - (pressed("KeyD") ? 0.5 : 0);
    if (jetParts.AileronL) jetParts.AileronL.rotation.x = ail;
    if (jetParts.AileronR) jetParts.AileronR.rotation.x = -ail;
    if (jetParts.ElevatorL) jetParts.ElevatorL.rotation.x = state.pitchVel * 0.35;
    if (jetParts.ElevatorR) jetParts.ElevatorR.rotation.x = state.pitchVel * 0.35;
    const yawIn = (pressed("KeyQ") ? 0.45 : 0) - (pressed("KeyE") ? 0.45 : 0);
    if (jetParts.RudderL) jetParts.RudderL.rotation.y = yawIn;
    if (jetParts.RudderR) jetParts.RudderR.rotation.y = yawIn;
    const braking = pressed("ControlLeft") || pressed("ControlRight") || stick.brake;
    if (jetParts.Airbrake) jetParts.Airbrake.rotation.x = braking ? -0.9 : 0;
    if (jetParts.NavWhite) jetParts.NavWhite.visible = Math.sin(time * 10) > 0;

    for (const d of drones) {
      d.ang += dt * 0.25;
      const x = d.cx + Math.cos(d.ang) * d.r;
      const z = d.cz + Math.sin(d.ang) * d.r;
      const y = Math.max(heightAt(x, z) + 42, 48) + Math.sin(time * 0.8 + d.ang) * 8;
      if (!d.alive) {
        d.hide -= dt;
        if (d.hide <= 0) {
          d.alive = true;
          d.obj.visible = true;
        }
      }
      d.obj.position.set(x, y, z);
      d.obj.lookAt(x - Math.sin(d.ang), y, z - Math.cos(d.ang));
      for (const r of d.rotors) r.rotation.y += dt * (burn ? 40 : 28);
    }

    if (settings.vapor && state.speed > 120 && state.mode !== "menu") {
      const tip = 10;
      trailL.unshift(state.pos.clone().addScaledVector(right, -tip).addScaledVector(upV, -0.4));
      trailR.unshift(state.pos.clone().addScaledVector(right, tip).addScaledVector(upV, -0.4));
    }
    if (trailL.length > trailLen) {
      trailL.pop();
      trailR.pop();
    }
    for (let i = 0; i < trailLen; i++) {
      const L = trailL[i] || state.pos;
      const R = trailR[i] || state.pos;
      trailPos[i * 6] = L.x;
      trailPos[i * 6 + 1] = L.y;
      trailPos[i * 6 + 2] = L.z;
      trailPos[i * 6 + 3] = R.x;
      trailPos[i * 6 + 4] = R.y;
      trailPos[i * 6 + 5] = R.z;
    }
    (trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    trail.visible = settings.vapor && trailL.length > 2;

    (machRing.material as THREE.MeshBasicMaterial).opacity = state.boom * 0.8;
    machRing.scale.setScalar(1 + (1 - state.boom) * 2.5);
    machRing.lookAt(state.pos.clone().add(forward));

    for (const e of explosions) {
      if (e.life <= 0) continue;
      e.life -= dt;
      e.sprite.scale.multiplyScalar(1 + dt * 1.5);
      (e.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, e.life);
      e.sprite.visible = e.life > 0;
    }

    const follow = 16 + state.speed * 0.02;
    if (state.camMode === 1) {
      desired.copy(state.pos).addScaledVector(forward, 3.2).addScaledVector(upV, 1.1);
      camera.position.lerp(desired, 1 - Math.exp(-10 * dt));
      camera.quaternion.copy(craft.quaternion);
      camera.up.copy(upV);
    } else if (state.camMode === 2) {
      desired.copy(state.pos).addScaledVector(right, 26).addScaledVector(upV, 8).addScaledVector(forward, -6);
      camera.position.lerp(desired, 1 - Math.exp(-1.5 * dt));
      camera.up.set(0, 1, 0);
      camera.lookAt(state.pos);
    } else {
      desired.copy(state.pos).addScaledVector(new THREE.Vector3(0, 1, 0), 4.5).addScaledVector(forward, -follow);
      camera.position.lerp(desired, 1 - Math.exp(-3.2 * dt));
      camUp.set(0, 1, 0).lerp(upV, 0.28).normalize();
      camera.up.copy(camUp);
      camera.lookAt(state.pos);
    }

    sky.position.copy(camera.position);
    const w = root.clientWidth || 1;
    const h = root.clientHeight || 1;
    const pr = Math.min(window.devicePixelRatio || 1, fps < 40 ? 1 : 1.5);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    oceanMat.uniforms.res.value.set(w * pr, h * pr);
    flareMat.uniforms.res.value.set(w * pr, h * pr);

    if (settings.refl && fps > 36) {
      reflCam.position.copy(camera.position);
      reflCam.position.y *= -1;
      const look = camera.position.clone().add(camera.getWorldDirection(tmp));
      look.y *= -1;
      reflCam.up.set(0, -1, 0);
      reflCam.lookAt(look);
      reflCam.fov = camera.fov;
      reflCam.aspect = camera.aspect;
      reflCam.updateProjectionMatrix();
      ocean.visible = false;
      renderer.clippingPlanes = [clipPlane];
      renderer.setRenderTarget(reflTarget);
      renderer.clear();
      renderer.render(scene, reflCam);
      renderer.setRenderTarget(null);
      renderer.clippingPlanes = [];
      ocean.visible = true;
    }

    renderer.render(scene, camera);
    flareMat.uniforms.glow.value = settings.glow ? 1 : 0;
    flareMat.uniforms.lens.value = settings.lens ? 1 : 0;
    sunProj.copy(camera.position).addScaledVector(sunDir, 4000);
    sunProj.project(camera);
    (flareMat.uniforms.sunUV.value as THREE.Vector2).set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5);
    if (settings.glow || settings.lens) {
      renderer.autoClear = false;
      renderer.render(flareScene, flareCam);
      renderer.autoClear = true;
    }

    audio.update(state.speed, burn, settings.muted || state.mode === "menu", state.boom);

    const knots = state.speed * 1.944;
    const set = (id: string, text: string) => {
      const el = root.querySelector(id);
      if (el) el.textContent = text;
    };
    set("#spd", `${Math.round(knots)}`);
    const spdEm = root.querySelector("#spd");
    if (spdEm) spdEm.innerHTML = `${Math.round(knots)}<em>kt</em>`;
    set("#mach", (state.speed / 295).toFixed(2));
    const agl = state.pos.y - Math.max(heightAt(state.pos.x, state.pos.z), 0);
    const altEl = root.querySelector("#alt");
    if (altEl) altEl.innerHTML = `${Math.round(agl)}<em>m</em>`;
    set("#g", state.g.toFixed(1));
    set("#score", `${Math.floor(state.score)}`);
    set("#combo", `combo ${state.combo.toFixed(1)}`);
    const camNames = ["Chase", "Cockpit", "Flyby"];
    set("#cam-label", camNames[state.camMode] ?? "Chase");
    const ab = root.querySelector<HTMLElement>("#ab");
    if (ab) ab.style.transform = `scaleX(${state.ab})`;
    banner.textContent = state.messageT > 0 ? state.message : "";
    banner.classList.toggle("show", state.messageT > 0);
    const fpsEl = root.querySelector("#fps");
    if (fpsEl) fpsEl.textContent = `${fps} FPS · auto ${fps < 40 ? "low" : "high"}`;
    if (treeInst.length) {
      const n = settings.trees ? treeInst[0].userData.full : Math.floor(treeInst[0].userData.full * 0.35);
      for (const inst of treeInst) inst.count = n;
    }

    drawRadar();
    if (state.score > best) saveBest();
  }

  function drawRadar() {
    const w = radar.width;
    const c = w / 2;
    rctx.clearRect(0, 0, w, w);
    rctx.strokeStyle = "rgba(61,220,255,0.45)";
    rctx.beginPath();
    rctx.arc(c, c, c - 4, 0, Math.PI * 2);
    rctx.stroke();
    const scale = w / 900;
    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    const rx = Math.cos(state.yaw);
    const rz = -Math.sin(state.yaw);
    const dot = (x: number, z: number, color: string, rad: number) => {
      const dx = x - state.pos.x;
      const dz = z - state.pos.z;
      const sx = (dx * rx + dz * rz) * scale;
      const sy = -(dx * fx + dz * fz) * scale;
      if (sx * sx + sy * sy > (c - 6) * (c - 6)) return;
      rctx.fillStyle = color;
      rctx.beginPath();
      rctx.arc(c + sx, c + sy, rad, 0, Math.PI * 2);
      rctx.fill();
    };
    if (state.mode === "gates") {
      gates.forEach((g, i) => dot(g.position.x, g.position.z, i === state.gate ? "#e4a15a" : "#3ddcff", 3));
    }
    for (const d of drones) if (d.alive) dot(d.obj.position.x, d.obj.position.z, "#e7eef4", 2.5);
    rctx.fillStyle = "#3ddcff";
    rctx.beginPath();
    rctx.moveTo(c, c - 6);
    rctx.lineTo(c - 4, c + 5);
    rctx.lineTo(c + 4, c + 5);
    rctx.fill();
  }

  function frame(now: number) {
    if (!running) return;
    clock.update(now);
    const dt = Math.min(0.05, (now - last) / 1000 || STEP);
    last = now;
    fpsS += dt;
    fpsN++;
    if (fpsS >= 0.5) {
      fps = Math.round(fpsN / fpsS);
      fpsS = 0;
      fpsN = 0;
      if (fps < 34 && settings.refl) settings.refl = false;
    }
    const input = readInput();
    if (input.fireEdge) fire();
    fireWas = input.fireDown;
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard++ < 5) {
      sim(STEP, input);
      acc -= STEP;
    }
    render(dt, now / 1000);
    requestAnimationFrame(frame);
  }

  applyTOD();
  respawn();
  camera.position.set(state.pos.x, state.pos.y + 8, state.pos.z + 24);
  camera.lookAt(state.pos);

  void (async () => {
    const [jetG, droneG, pineG, towerG, slabG, spireG, bridgeG] = await Promise.all([
      loader.loadAsync("/assets/models/jet.glb"),
      loader.loadAsync("/assets/models/drone.glb"),
      loader.loadAsync("/assets/models/pine.glb"),
      loader.loadAsync("/assets/models/tower.glb"),
      loader.loadAsync("/assets/models/slab.glb"),
      loader.loadAsync("/assets/models/spire.glb"),
      loader.loadAsync("/assets/models/bridge.glb"),
    ]);
    strip(jetG.scene);
    jetG.scene.rotation.y = Math.PI;
    jetG.scene.scale.setScalar(3);
    jetG.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.side = THREE.DoubleSide;
      }
    });
    craft.add(jetG.scene);
    tagEmissive(jetG.scene);
    for (const name of ["AileronL", "AileronR", "ElevatorL", "ElevatorR", "RudderL", "RudderR", "Airbrake", "NavWhite", "NozzleL", "NozzleR"]) {
      jetParts[name] = jetG.scene.getObjectByName(name);
    }
    craft.updateMatrixWorld(true);
    for (const name of ["NozzleL", "NozzleR"]) {
      const n = jetG.scene.getObjectByName(name);
      if (!n) continue;
      const local = craft.worldToLocal(n.getWorldPosition(new THREE.Vector3()));
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.35, 2.4, 10),
        new THREE.MeshBasicMaterial({
          color: 0xff6a2c,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      flame.rotation.x = -Math.PI / 2;
      flame.position.copy(local);
      flame.position.z += 1.2;
      craft.add(flame);
      flames.push(flame);
    }

    const spots = [
      { cx: 80, cz: -180, r: 90 },
      { cx: 420, cz: 40, r: 70 },
      { cx: -200, cz: 120, r: 110 },
      { cx: 500, cz: -300, r: 80 },
      { cx: 20, cz: 300, r: 60 },
      { cx: -400, cz: -200, r: 100 },
    ];
    spots.forEach((s, i) => {
      const obj = droneG.scene.clone(true);
      strip(obj);
      obj.scale.setScalar(4);
      const rotors: THREE.Object3D[] = [];
      obj.traverse((o) => {
        if (o.name.startsWith("Rotor") && !o.name.endsWith("Arm")) rotors.push(o);
      });
      scene.add(obj);
      drones.push({ obj, rotors, cx: s.cx, cz: s.cz, r: s.r, ang: i, alive: true, hide: 0 });
    });

    scatterPine(pineG.scene);
    scatterBuildings([
      { gltf: towerG.scene, scale: 3.2 },
      { gltf: slabG.scene, scale: 3.4 },
      { gltf: spireG.scene, scale: 3 },
    ]);
    strip(bridgeG.scene);
    bridgeG.scene.scale.setScalar(4.6);
    bridgeG.scene.position.set(280, -6 * 4.6 + 20, -40);
    tagEmissive(bridgeG.scene);
    scene.add(bridgeG.scene);
    applyTOD();
  })().catch((err) => {
    say("MODEL LOAD FAILED");
    console.error(err);
  });

  function scatterPine(src: THREE.Object3D) {
    src.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    src.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) meshes.push(m);
    });
    const spots: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 1400 && spots.length < 520; i++) {
      const x = (hash(i, 11) * 2 - 1) * WORLD * 0.86;
      const z = (hash(i, 17) * 2 - 1) * WORLD * 0.86;
      const h = heightAt(x, z);
      if (h < 3 || h > 130 || slopeAt(x, z) > 0.62) continue;
      dummy.position.set(x, h, z);
      dummy.rotation.y = hash(i, 19) * Math.PI * 2;
      const s = 1.8 + hash(i, 23) * 1.6;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      spots.push(dummy.matrix.clone());
    }
    for (const mesh of meshes) {
      const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, spots.length);
      inst.userData.full = spots.length;
      for (let i = 0; i < spots.length; i++) {
        m4.multiplyMatrices(spots[i], mesh.matrixWorld);
        inst.setMatrixAt(i, m4);
      }
      trees.add(inst);
      treeInst.push(inst);
    }
  }

  function scatterBuildings(kits: { gltf: THREE.Object3D; scale: number }[]) {
    const dummy = new THREE.Object3D();
    kits.forEach((kit, kitIndex) => {
      kit.gltf.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = [];
      kit.gltf.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) meshes.push(m);
      });
      tagEmissive(kit.gltf);
      const spots: THREE.Matrix4[] = [];
      for (let i = 0; i < 80 && spots.length < 16; i++) {
        const a = hash(i + kitIndex * 20, 4) * Math.PI * 2;
        const rad = 30 + hash(i, 8) * 150;
        const x = 280 + Math.cos(a) * rad;
        const z = -10 + Math.sin(a) * rad * 0.75;
        if (Math.abs(z + 40) < 36 && x > 140 && x < 420) continue;
        const h = heightAt(x, z);
        if (h < 1 || h > 16) continue;
        dummy.position.set(x, h, z);
        dummy.rotation.y = hash(i, 6) * Math.PI * 2;
        const s = kit.scale * (0.85 + hash(i, 2) * 0.5);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        spots.push(dummy.matrix.clone());
      }
      for (const mesh of meshes) {
        if (!spots.length) continue;
        const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, spots.length);
        for (let i = 0; i < spots.length; i++) {
          m4.multiplyMatrices(spots[i], mesh.matrixWorld);
          inst.setMatrixAt(i, m4);
        }
        buildings.add(inst);
      }
    });
  }

  requestAnimationFrame(frame);

  return () => {
    running = false;
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    if (window.__controlsTest?.getYaw === (() => state.yaw) || true) {
      /* probe stays until unmount replaces it */
    }
    delete window.__controlsTest;
    audio.stop();
    renderer.dispose();
    reflTarget.dispose();
  };
}

function glowTexture(inner: string) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d");
  if (!g) return new THREE.Texture();
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let turbine: OscillatorNode | null = null;
  let turbineGain: GainNode | null = null;
  let noise: AudioBufferSourceNode | null = null;
  let noiseGain: GainNode | null = null;
  let filter: BiquadFilterNode | null = null;

  function unlock() {
    if (ctx) {
      void ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);
    turbine = ctx.createOscillator();
    turbine.type = "sawtooth";
    turbine.frequency.value = 90;
    turbineGain = ctx.createGain();
    turbineGain.gain.value = 0.12;
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 400;
    turbine.connect(filter);
    filter.connect(turbineGain);
    turbineGain.connect(master);
    turbine.start();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.04;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 180;
    noise.connect(bp);
    bp.connect(noiseGain);
    noiseGain.connect(master);
    noise.start();
  }

  function update(speed: number, burn: boolean, muted: boolean, boom: number) {
    if (!ctx || !turbine || !turbineGain || !noiseGain || !filter || !master) return;
    master.gain.value = muted ? 0 : 0.22;
    const mach = speed / 295;
    turbine.frequency.setTargetAtTime(70 + mach * 140 + (burn ? 40 : 0), ctx.currentTime, 0.05);
    filter.frequency.setTargetAtTime(burn ? 900 : 380 + mach * 200, ctx.currentTime, 0.08);
    turbineGain.gain.setTargetAtTime(muted ? 0 : 0.08 + mach * 0.08, ctx.currentTime, 0.05);
    noiseGain.gain.setTargetAtTime(muted ? 0 : burn ? 0.16 : 0.04 + mach * 0.04, ctx.currentTime, 0.05);
    if (boom > 0.85 && !muted) blip(48, 0.25, "sine", 0.4);
  }

  let lastBoom = 0;
  function blip(freq: number, dur: number, type: OscillatorType, gain: number) {
    if (!ctx || !master) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(master);
    o.start();
    o.stop(ctx.currentTime + dur);
  }

  return {
    unlock,
    update: (speed: number, burn: boolean, muted: boolean, boom: number) => {
      update(speed, burn, muted, boom);
      if (boom > 0.9 && performance.now() - lastBoom > 400) {
        lastBoom = performance.now();
      }
    },
    chime: () => blip(880, 0.18, "triangle", 0.2),
    shot: () => blip(220, 0.12, "square", 0.08),
    boom: (amt: number) => blip(42, 0.35, "sine", 0.35 * amt),
    stop: () => {
      try {
        turbine?.stop();
        noise?.stop();
        void ctx?.close();
      } catch {
        /* already stopped */
      }
    },
  };
}
