import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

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
const SEGS = 256;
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
  let freq = 1;
  let amp = 0.62;
  let weight = 1;
  let sum = 0;
  for (let i = 0; i < 6; i++) {
    let n = vnoise(x * freq, z * freq) * 2 - 1;
    n = 1 - Math.abs(n);
    n *= n;
    n *= weight;
    weight = Math.min(1, Math.max(0, n * 2.15));
    sum += n * amp;
    freq *= 2.17;
    amp *= 0.48;
  }
  return sum;
}

function smooth(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function heightAt(x: number, z: number) {
  const warp = vnoise(x * 0.00032, z * 0.00032);
  const warp2 = vnoise(x * 0.00032 + 5.1, z * 0.00032 - 2.4);
  const wx = x * 0.00125 + warp * 2.8;
  const wz = z * 0.00125 + warp2 * 2.8;
  let n = Math.pow(Math.max(0, ridged(wx, wz)), 1.55);
  const r = Math.hypot(x, z) / (WORLD * 0.94);
  let mask = smooth(1.04 - r);
  mask = Math.max(mask, Math.exp(-((x + 820) ** 2 + (z - 480) ** 2) / (300 * 300)) * 0.88);
  let h = (n * 1.45 - 0.06) * mask * 290;
  const gorge = Math.abs(vnoise(x * 0.0024 + 19, z * 0.0024) * 2 - 1);
  if (gorge < 0.07 && h > 24) h *= 0.15 + (gorge / 0.07) * 0.85;
  const dx = (x - 280) / 250;
  const dz = (z - 210) / 200;
  const city = Math.exp(-(dx * dx + dz * dz));
  if (city > 0.28) {
    const blend = smooth((city - 0.28) / 0.45);
    h = h * (1 - blend) + 3.1 * blend;
  }
  const across = Math.exp(-((z - 268) ** 2) / (32 * 32));
  const along = smooth((x - 20) / 30) * (1 - smooth((x - 540) / 50));
  h *= 1 - across * along * 0.985;
  return h < 0.35 ? 0 : h;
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
    zenith: new THREE.Color("#160c2e"),
    horizon: new THREE.Color("#f0a56a"),
    mist: new THREE.Color("#e08a58"),
    sun: new THREE.Color("#fff3d8"),
    intensity: 3.15,
    storm: 0,
    night: 0,
    fog: 0.00042,
    exposure: 1.0,
  },
  {
    id: "Alpine Storm",
    elev: 0.55,
    az: 2.4,
    zenith: new THREE.Color("#121820"),
    horizon: new THREE.Color("#5d6570"),
    mist: new THREE.Color("#6a727c"),
    sun: new THREE.Color("#d5dee8"),
    intensity: 0.85,
    storm: 1,
    night: 0,
    fog: 0.00085,
    exposure: 0.92,
  },
  {
    id: "Midnight Neon",
    elev: -0.08,
    az: 3.6,
    zenith: new THREE.Color("#070614"),
    horizon: new THREE.Color("#241433"),
    mist: new THREE.Color("#140e22"),
    sun: new THREE.Color("#9aa6c4"),
    intensity: 0.28,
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
      <div class="topbar">
        <div class="cluster">
          <span class="k" id="mode-label">Free Flight</span>
          <span class="v" id="score">0</span>
          <span class="k" id="combo">combo 1</span>
        </div>
        <div class="top-mid">
          <button class="icon-btn" id="gfx" type="button">Graphics</button>
        </div>
        <div class="cluster right">
          <span class="k" id="tod">Golden Hour</span>
          <span class="k" id="cam-label">Chase</span>
          <span class="k" id="lock">No lock</span>
        </div>
      </div>
      <div class="drawer" id="drawer">
        <button type="button" data-k="refl">Reflections</button>
        <button type="button" data-k="clouds">Clouds</button>
        <button type="button" data-k="glow">Sun glow</button>
        <button type="button" data-k="lens">Lens streak</button>
        <button type="button" data-k="vapor">Vapor</button>
        <button type="button" data-k="trees">Foliage</button>
        <p class="fps" id="fps">FPS</p>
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
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x071018, 1);
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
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
      time: { value: 0 },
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
      uniform float time;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        float a = hash(i), b = hash(i+vec2(1.0,0.0)), c = hash(i+vec2(0.0,1.0)), d = hash(i+vec2(1.0,1.0));
        vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
      }
      float fbm(vec2 p){
        float s = 0.0; float a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.07; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 dir = normalize(vDir - cameraPosition);
        float h = dir.y;
        vec3 rose = vec3(0.55, 0.28, 0.34);
        float h1 = smoothstep(-0.12, 0.22, h);
        float h2 = smoothstep(0.08, 0.78, h);
        vec3 col = mix(horizon, rose, h1);
        col = mix(col, zenith, h2);
        if (clouds > 0.5 && h > 0.02) {
          for (int i = 0; i < 5; i++) {
            float alt = 190.0 + float(i) * 70.0;
            float dist = (alt - cameraPosition.y) / h;
            if (dist > 30.0 && dist < 7000.0) {
              vec3 p = cameraPosition + dir * dist;
              float n = fbm(p.xz * 0.0017 + vec2(time * 0.006, float(i) * 3.1));
              float d = smoothstep(0.46, 0.78, n) * smoothstep(0.02, 0.2, h);
              vec3 shade = mix(vec3(0.38, 0.46, 0.58), vec3(1.0, 0.82, 0.58), smoothstep(0.15, 0.7, h));
              col = mix(col, shade, d * 0.62);
            }
          }
        }
        float mu = max(dot(dir, normalize(sunDir)), 0.0);
        col += sunColor * pow(mu, 2800.0) * 8.0;
        col += sunColor * pow(mu, 12.0) * 0.28;
        col = mix(col, col * vec3(0.45, 0.5, 0.58), storm * 0.65);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  skyMat.fog = false;
  scene.add(sky);

  const oceanMat = new THREE.ShaderMaterial({
    transparent: false,
    uniforms: {
      time: { value: 0 },
      sunDir: { value: sunDir },
      sunColor: { value: new THREE.Color("#ffe0b0") },
      horizon: { value: new THREE.Color("#e4a15a") },
      deep: { value: new THREE.Color("#062433") },
      shallow: { value: new THREE.Color("#0e6674") },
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
        wave(normalize(vec2(1.0, 0.2)), 0.42 * amp, 0.03, 0.75, h, dx, dz, xz);
        wave(normalize(vec2(-0.2, 1.0)), 0.26 * amp, 0.05, 1.05, h, dx, dz, xz);
        wave(normalize(vec2(0.6, -0.4)), 0.12 * amp, 0.09, 1.4, h, dx, dz, xz);
        wave(normalize(vec2(-0.8, 0.1)), 0.06 * amp, 0.16, 1.8, h, dx, dz, xz);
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
      uniform float storm;
      uniform float time;
      varying vec3 vWorld;
      varying vec3 vNormal;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), u.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), u.x), u.y);
      }
      void main() {
        vec3 n = normalize(vNormal);
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, view), 0.0), 4.5);
        vec3 col = mix(deep, shallow, fres * 0.18 + 0.08);
        vec3 halfv = normalize(normalize(sunDir) + view);
        float ndh = max(dot(n, halfv), 0.0);
        float spec = pow(ndh, 140.0);
        col += sunColor * spec * 0.9;
        float isle = length(vWorld.xz) / 1650.0;
        float ring = smoothstep(0.06, 0.0, abs(isle - 0.72));
        float bay = smoothstep(22.0, 2.0, abs(vWorld.z - 268.0));
        bay *= smoothstep(30.0, 140.0, vWorld.x) * smoothstep(560.0, 430.0, vWorld.x);
        float foam = max(ring, bay) * 0.55;
        col = mix(col, vec3(0.86, 0.92, 0.94), foam * 0.62);
        vec2 uv = gl_FragCoord.xy / res;
        vec3 mirror = texture2D(refl, vec2(uv.x, 1.0 - uv.y)).rgb;
        mirror = mix(deep, mirror, 0.72);
        col = mix(col, mirror, fres * reflAmt);
        float dist = distance(vWorld.xz, cameraPosition.xz);
        col = mix(col, mix(deep, horizon, 0.35), smoothstep(700.0, 2800.0, dist) * 0.55);
        col = mix(col, col * vec3(0.55, 0.62, 0.7), storm * 0.45);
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
        float g = pow(max(0.0, 1.0 - r * 2.2), 2.0) * glow;
        float ang = atan(d.y, d.x);
        float shafts = pow(max(sin(ang * 6.0), 0.0), 8.0) * exp(-r * 1.2);
        shafts += pow(max(sin(ang * 14.0 + 1.1), 0.0), 12.0) * exp(-r * 1.9);
        shafts *= glow * smoothstep(1.15, 0.02, r);
        float streak = exp(-abs(d.y) * 46.0) * exp(-d.x * d.x * 0.7) * lens;
        float a = (g * 0.7 + shafts * 0.42 + streak * 0.75);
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
  const sand = new THREE.Color("#c4b48a");
  const grass = new THREE.Color("#2f6b3c");
  const rock = new THREE.Color("#6d655c");
  const snow = new THREE.Color("#e7eef4");
  const wet = new THREE.Color("#1a3338");
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const h = heightAt(x, z);
    tPos.setY(i, h);
    const s = slopeAt(x, z);
    const col = wet.clone();
    if (h > 1.2) col.lerp(sand, smooth(h / 8));
    if (h > 6) col.lerp(grass, smooth((h - 6) / 18) * (1 - smooth((s - 0.18) / 0.45)));
    if (s > 0.22) col.lerp(rock, smooth((s - 0.22) / 0.38));
    if (h > 210) col.lerp(snow, smooth((h - 210) / 50));
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  tGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  tGeo.computeVertexNormals();
  const detailTex = makeTerrainDetail(renderer);
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: detailTex };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * normal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nuniform sampler2D uDetail;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float slope = 1.0 - clamp(vWNorm.y, 0.0, 1.0);
        float rockM = smoothstep(0.32, 0.7, slope);
        float snowM = smoothstep(210.0, 270.0, vWPos.y) * (1.0 - smoothstep(0.5, 0.85, slope));
        float grassM = smoothstep(4.0, 16.0, vWPos.y) * (1.0 - smoothstep(40.0, 95.0, vWPos.y)) * (1.0 - rockM);
        float sandM = (1.0 - smoothstep(0.3, 7.0, vWPos.y)) * (1.0 - rockM);
        vec3 alb = diffuseColor.rgb;
        alb = mix(alb, vec3(0.40, 0.37, 0.34), rockM * 0.85);
        alb = mix(alb, vec3(0.36, 0.5, 0.3), grassM * 0.65);
        alb = mix(alb, vec3(0.68, 0.6, 0.44), sandM * 0.5);
        alb = mix(alb, vec3(0.93, 0.95, 0.97), snowM);
        float grit = texture2D(uDetail, vWPos.xz * 0.02).r;
        alb *= 0.95 + 0.07 * grit;
        diffuseColor.rgb = alb;
        float b = texture2D(uDetail, vWPos.xz * 0.035).r;
        vec3 nW = normalize(vWNorm + vec3(dFdx(b), 0.0, dFdy(b)) * 0.65);
        normal = normalize(mat3(viewMatrix) * nW);`,
      );
  };
  const terrain = new THREE.Mesh(tGeo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  const cloudTex = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d");
    const img = g ? g.createImageData(256, 256) : null;
    const hv = (ix: number, iz: number) => {
      let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };
    const vn = (x: number, z: number) => {
      const ix = Math.floor(x);
      const iz = Math.floor(z);
      const fx = x - ix;
      const fz = z - iz;
      const ux = fx * fx * (3 - 2 * fx);
      const uz = fz * fz * (3 - 2 * fz);
      const a = hv(ix, iz);
      const b = hv(ix + 1, iz);
      const c0 = hv(ix, iz + 1);
      const d = hv(ix + 1, iz + 1);
      return a + (b - a) * ux + (c0 - a) * uz + (a - b - c0 + d) * ux * uz;
    };
    if (g && img) {
      for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++) {
          const nx = x / 256;
          const ny = y / 256;
          let n = 0;
          let a = 0.55;
          let f = 2.2;
          for (let o = 0; o < 5; o++) {
            n += a * vn(nx * f + o, ny * f);
            a *= 0.5;
            f *= 2.05;
          }
          const r = Math.hypot(nx - 0.5, ny - 0.5);
          const alpha = Math.min(1, Math.max(0, (n - 0.38) / 0.32)) * Math.min(1, Math.max(0, (0.48 - r) / 0.2));
          const i = (y * 256 + x) * 4;
          img.data[i] = 255;
          img.data[i + 1] = 255;
          img.data[i + 2] = 255;
          img.data[i + 3] = Math.floor(alpha * 255);
        }
      }
      g.putImageData(img, 0, 0);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: cloudTex }, sunDir: { value: sunDir } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        float sx = length(instanceMatrix[0].xyz);
        float sy = length(instanceMatrix[1].xyz);
        vec3 center = instanceMatrix[3].xyz;
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 world = center + camRight * position.x * sx + camUp * position.y * sy;
        vWorld = world;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform vec3 sunDir;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        float a = texture2D(map, vUv).a;
        if (a < 0.03) discard;
        float lift = pow(max(normalize(sunDir).y, 0.0), 0.45);
        vec3 warm = vec3(1.0, 0.84, 0.62);
        vec3 cool = vec3(0.42, 0.50, 0.62);
        vec3 col = mix(cool, warm, vUv.y * (0.35 + 0.65 * lift));
        float dist = distance(vWorld, cameraPosition);
        float fade = 1.0 - smoothstep(1100.0, 3200.0, dist);
        gl_FragColor = vec4(col, a * 0.78 * fade);
      }`,
  });
  const clouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), cloudMat, 96);
  const cloudDummy = new THREE.Object3D();
  for (let i = 0; i < 96; i++) {
    const a = hash(i, 3) * Math.PI * 2;
    const rad = 80 + hash(i, 9) * 1400;
    cloudDummy.position.set(Math.cos(a) * rad, 170 + hash(i, 4) * 280, Math.sin(a) * rad);
    const s = 90 + hash(i, 5) * 180;
    cloudDummy.scale.set(s, s * (0.55 + hash(i, 6) * 0.35), 1);
    cloudDummy.updateMatrix();
    clouds.setMatrixAt(i, cloudDummy.matrix);
  }
  clouds.frustumCulled = false;
  scene.add(clouds);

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
  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uBurn: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uBurn;
      void main() {
        float along = vUv.y;
        float flick = 0.8 + 0.2 * sin(uTime * 48.0 + along * 22.0);
        vec3 col = mix(vec3(0.62, 0.86, 1.0), vec3(1.0, 0.4, 0.08), smoothstep(0.08, 0.8, along));
        float radial = smoothstep(0.5, 0.02, abs(vUv.x - 0.5));
        col = mix(col, vec3(0.86, 0.95, 1.0), radial * uBurn * (1.0 - along));
        float alpha = (1.0 - along) * (0.22 + uBurn * 0.75) * flick * (0.3 + radial);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const flames: THREE.Mesh[] = [];
  const burnerLight = new THREE.PointLight(0xff6a2c, 0, 30);
  craft.add(burnerLight);

  const machRing = new THREE.Mesh(
    new THREE.TorusGeometry(7, 0.12, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xe7eef4, transparent: true, opacity: 0, depthWrite: false }),
  );
  craft.add(machRing);

  const trailLen = 80;
  const trailSide = new THREE.Vector3();
  const trailTan = new THREE.Vector3();
  function makeTrail() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(trailLen * 2 * 3);
    const fade = new Float32Array(trailLen * 2);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
    const idx: number[] = [];
    for (let i = 0; i < trailLen - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color("#e9f8ff") } },
        vertexShader: `attribute float aFade; varying float vFade; void main(){ vFade = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying float vFade; uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, vFade * 0.55); }`,
      }),
    );
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, pos, fade, geo };
  }
  const ribbonL = makeTrail();
  const ribbonR = makeTrail();
  const trailL: THREE.Vector3[] = [];
  const trailR: THREE.Vector3[] = [];

  const runway = new THREE.Mesh(
    new THREE.BoxGeometry(90, 0.3, 14),
    new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.45, metalness: 0.4 }),
  );
  runway.position.set(190, Math.max(0.4, heightAt(190, 330) + 0.15), 330);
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
    const ground = heightAt(280, 430);
    state.pos.set(280, Math.max(ground + 70, 175), 430);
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
    scene.fog = new THREE.FogExp2(t.mist.getHex(), t.fog);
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
    skyMat.uniforms.time.value = time;
    skyMat.uniforms.clouds.value = settings.clouds ? 1 : 0;
    clouds.visible = settings.clouds;
    oceanMat.uniforms.time.value = time;
    oceanMat.uniforms.reflAmt.value = settings.refl ? 0.5 : 0.12;

    craft.position.copy(state.pos);
    craft.rotation.set(state.pitch, state.yaw, state.roll);
    craft.updateMatrixWorld(true);
    forward.set(0, 0, -1).applyQuaternion(craft.quaternion);
    right.set(1, 0, 0).applyQuaternion(craft.quaternion);
    upV.set(0, 1, 0).applyQuaternion(craft.quaternion);

    const burn = (pressed("ShiftLeft") || pressed("ShiftRight") || stick.burner) && state.ab > 0.02 && state.mode !== "menu";
    flameMat.uniforms.uTime.value = time;
    flameMat.uniforms.uBurn.value = burn ? 1 : 0.2;
    for (const f of flames) {
      f.visible = settings.vapor && state.mode !== "menu";
      const flick = burn ? 1.15 + Math.sin(time * 52) * 0.18 : 0.32;
      f.scale.set(flick, burn ? 1.85 : 0.42, flick);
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

    if (settings.vapor && state.speed > 90 && state.mode !== "menu") {
      const tip = 7.2;
      trailL.unshift(state.pos.clone().addScaledVector(right, -tip).addScaledVector(upV, -0.25).addScaledVector(forward, -1.2));
      trailR.unshift(state.pos.clone().addScaledVector(right, tip).addScaledVector(upV, -0.25).addScaledVector(forward, -1.2));
    }
    if (trailL.length > trailLen) {
      trailL.pop();
      trailR.pop();
    }
    const writeRibbon = (points: THREE.Vector3[], pos: Float32Array, fade: Float32Array) => {
      for (let i = 0; i < trailLen; i++) {
        const p = points[i] || points[0] || state.pos;
        const q = points[Math.min(Math.max(points.length - 1, 0), i + 1)] || p;
        trailTan.subVectors(p, q);
        if (trailTan.lengthSq() < 1e-6) trailTan.copy(forward);
        trailTan.normalize();
        trailSide.crossVectors(trailTan, upV);
        if (trailSide.lengthSq() < 1e-5) trailSide.set(1, 0, 0);
        trailSide.normalize().multiplyScalar(0.42 * (1 - i / trailLen));
        const o = i * 6;
        pos[o] = p.x + trailSide.x;
        pos[o + 1] = p.y + trailSide.y;
        pos[o + 2] = p.z + trailSide.z;
        pos[o + 3] = p.x - trailSide.x;
        pos[o + 4] = p.y - trailSide.y;
        pos[o + 5] = p.z - trailSide.z;
        const f = points.length > 2 ? Math.max(0, 1 - i / trailLen) : 0;
        fade[i * 2] = f;
        fade[i * 2 + 1] = f;
      }
    };
    writeRibbon(trailL, ribbonL.pos, ribbonL.fade);
    writeRibbon(trailR, ribbonR.pos, ribbonR.fade);
    (ribbonL.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (ribbonL.geo.attributes.aFade as THREE.BufferAttribute).needsUpdate = true;
    (ribbonR.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (ribbonR.geo.attributes.aFade as THREE.BufferAttribute).needsUpdate = true;
    ribbonL.mesh.visible = settings.vapor && trailL.length > 2;
    ribbonR.mesh.visible = ribbonL.mesh.visible;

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

    const follow = 8.2 + Math.min(state.speed, 260) * 0.008;
    if (state.camMode === 1) {
      desired.copy(state.pos).addScaledVector(forward, 2.4).addScaledVector(upV, 0.85);
      camera.position.lerp(desired, 1 - Math.exp(-10 * dt));
      camera.quaternion.copy(craft.quaternion);
      camera.up.copy(upV);
    } else if (state.camMode === 2) {
      desired.copy(state.pos).addScaledVector(right, 18).addScaledVector(upV, 5).addScaledVector(forward, -4);
      camera.position.lerp(desired, 1 - Math.exp(-1.5 * dt));
      camera.up.set(0, 1, 0);
      camera.lookAt(state.pos);
    } else {
      desired.copy(state.pos).addScaledVector(new THREE.Vector3(0, 1, 0), 4.6).addScaledVector(forward, -follow);
      camera.position.lerp(desired, 1 - Math.exp(-3.4 * dt));
      camUp.set(0, 1, 0).lerp(upV, 0.22).normalize();
      camera.up.copy(camUp);
      camera.lookAt(state.pos.x, state.pos.y + 0.4, state.pos.z);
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
    jetG.scene.scale.setScalar(1.25);
    const metal = brushedMetal(renderer);
    jetG.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.name === "Canopy") {
        mesh.material = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#1a4558"),
          metalness: 0,
          roughness: 0.04,
          transmission: 0.84,
          thickness: 0.35,
          transparent: true,
          opacity: 0.7,
          clearcoat: 1,
          envMapIntensity: 1.3,
          side: THREE.DoubleSide,
        });
      } else if (!mesh.name.startsWith("Nav")) {
        mesh.material = new THREE.MeshPhysicalMaterial({
          color: mesh.name.startsWith("Nozzle") ? new THREE.Color("#3a4248") : new THREE.Color("#d5dde4"),
          map: metal.color,
          roughnessMap: metal.rough,
          metalness: mesh.name.startsWith("Nozzle") ? 0.7 : 0.92,
          roughness: mesh.name.startsWith("Nozzle") ? 0.45 : 0.34,
          clearcoat: mesh.name.startsWith("Nozzle") ? 0.05 : 0.55,
          clearcoatRoughness: 0.22,
          envMapIntensity: 1.1,
          side: THREE.DoubleSide,
        });
      } else if (src) {
        src.side = THREE.DoubleSide;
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
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 5.6, 20, 1, true), flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.copy(local);
      flame.position.z += 2.8;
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
      { gltf: towerG.scene, scale: 1 },
      { gltf: slabG.scene, scale: 1 },
      { gltf: spireG.scene, scale: 0.95 },
    ]);
    strip(bridgeG.scene);
    bridgeG.scene.scale.setScalar(1);
    bridgeG.scene.position.set(280, 0, 268);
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
    for (let c = 0; c < 260 && spots.length < 1800; c++) {
      const cx = (hash(c, 11) * 2 - 1) * WORLD * 0.82;
      const cz = (hash(c, 17) * 2 - 1) * WORLD * 0.82;
      const base = heightAt(cx, cz);
      if (base < 7 || base > 88 || slopeAt(cx, cz) > 0.4) continue;
      if (Math.abs(cx - 280) < 300 && cz > 70 && cz < 430 && base < 16) continue;
      const count = 8 + Math.floor(hash(c, 2) * 10);
      for (let k = 0; k < count && spots.length < 1800; k++) {
        const x = cx + (hash(c * 17 + k, 4) - 0.5) * 46;
        const z = cz + (hash(c * 9 + k, 6) - 0.5) * 46;
        const h = heightAt(x, z);
        if (h < 6 || h > 100 || slopeAt(x, z) > 0.5) continue;
        dummy.position.set(x, h, z);
        dummy.rotation.y = hash(k, c) * Math.PI * 2;
        dummy.scale.setScalar(1.7 + hash(k + 3, c + 1) * 1.8);
        dummy.updateMatrix();
        spots.push(dummy.matrix.clone());
      }
    }
    for (const mesh of meshes) {
      const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, spots.length);
      inst.userData.full = spots.length;
      for (let i = 0; i < spots.length; i++) {
        m4.multiplyMatrices(spots[i], mesh.matrixWorld);
        inst.setMatrixAt(i, m4);
      }
        inst.instanceMatrix.needsUpdate = true;
        trees.add(inst);
      treeInst.push(inst);
    }
  }

  function scatterBuildings(kits: { gltf: THREE.Object3D; scale: number }[]) {
    const glass = windowGrid(false);
    const glow = windowGrid(true);
    const facade = new THREE.MeshStandardMaterial({
      map: glass,
      emissiveMap: glow,
      emissive: new THREE.Color("#ffb15a"),
      emissiveIntensity: 1.6,
      color: new THREE.Color("#b7c4d0"),
      roughness: 0.32,
      metalness: 0.58,
    });
    glass.repeat.set(8, 22);
    glow.repeat.set(8, 22);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    for (const tex of [glass, glow]) {
      tex.generateMipmaps = true;
      tex.anisotropy = maxAniso;
    }
    const dummy = new THREE.Object3D();
    const cells: { x: number; z: number; kit: number; scale: number; rot: number; y: number }[] = [];
    for (let gx = -6; gx <= 6; gx++) {
      for (let gz = 0; gz <= 9; gz++) {
        const x = 280 + gx * 32 + (hash(gx + 8, gz + 2) - 0.5) * 6;
        const z = 140 + gz * 28 + (hash(gx + 1, gz + 5) - 0.5) * 4;
        const y = Math.min(heightAt(x, z), 4);
        if (Math.abs(z - 268) < 36 && x > 40 && x < 520) continue;
        if (Math.abs(x - 280) < 16 && z > 220 && z < 320) continue;
        const ahead = z > 300 ? 0.7 : 1.15;
        cells.push({
          x,
          z,
          kit: Math.floor(hash(gx + 3, gz + 9) * kits.length) % kits.length,
          scale: (1.35 + hash(gx, gz) * 1.1) * ahead,
          rot: hash(gx + 4, gz) * 0.4,
          y,
        });
      }
    }
    kits.forEach((kit, kitIndex) => {
      kit.gltf.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = [];
      kit.gltf.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) meshes.push(m);
      });
      const spots: THREE.Matrix4[] = [];
      for (const cell of cells) {
        if (cell.kit !== kitIndex) continue;
        dummy.position.set(cell.x, cell.y, cell.z);
        dummy.rotation.y = cell.rot;
        dummy.scale.setScalar(kit.scale * cell.scale);
        dummy.updateMatrix();
        spots.push(dummy.matrix.clone());
      }
      for (const mesh of meshes) {
        if (!spots.length) continue;
        const mat = mesh.name === "Beacon" ? mesh.material : facade;
        if (mesh.name === "Beacon") tagEmissive(mesh);
        const inst = new THREE.InstancedMesh(mesh.geometry, mat, spots.length);
        for (let i = 0; i < spots.length; i++) {
          m4.multiplyMatrices(spots[i], mesh.matrixWorld);
          inst.setMatrixAt(i, m4);
        }
        buildings.add(inst);
        inst.instanceMatrix.needsUpdate = true;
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

function makeTerrainDetail(renderer: THREE.WebGLRenderer) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  const img = g?.createImageData(size, size);
  const hv = (ix: number, iz: number) => {
    let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const vn = (x: number, z: number) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hv(ix, iz);
    const b = hv(ix + 1, iz);
    const c0 = hv(ix, iz + 1);
    const d = hv(ix + 1, iz + 1);
    return a + (b - a) * ux + (c0 - a) * uz + (a - b - c0 + d) * ux * uz;
  };
  if (g && img) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let n = 0;
        let a = 0.55;
        let f = 1.5;
        for (let o = 0; o < 4; o++) {
          n += a * vn((x / size) * f, (y / size) * f);
          a *= 0.5;
          f *= 2;
        }
        const v = Math.floor(118 + n * 28);
        const i = (y * size + x) * 4;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function brushedMetal(renderer: THREE.WebGLRenderer) {
  const paint = (lines: boolean) => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d");
    if (!g) return new THREE.CanvasTexture(c);
    g.fillStyle = lines ? "#8a9096" : "#f2f4f6";
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 210 + ((y * 17) % 28);
      g.strokeStyle = `rgba(${v},${v},${v + 4},0.35)`;
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(256, y + 0.5);
      g.stroke();
    }
    g.strokeStyle = lines ? "#2a3036" : "#9aa3ab";
    g.lineWidth = 2;
    for (const y of [0, 64, 128, 192]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(256, y);
      g.stroke();
    }
    for (const x of [0, 80, 160]) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, 256);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    tex.generateMipmaps = true;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return { color: paint(false), rough: paint(true) };
}

function windowGrid(lit: boolean) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return new THREE.CanvasTexture(c);
  g.fillStyle = lit ? "#05080c" : "#9aabba";
  g.fillRect(0, 0, 64, 128);
  for (let y = 3; y < 128; y += 9) {
    for (let x = 2; x < 64; x += 8) {
      const on = hash(x + (lit ? 1 : 9), y) > (lit ? 0.42 : 0.88);
      g.fillStyle = lit ? (on ? (hash(y, x) > 0.55 ? "#ffc27a" : "#b9dcff") : "#070b10") : on ? "#e7eef4" : "#1b2834";
      g.fillRect(x, y, 5, 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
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
