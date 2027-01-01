import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import neighborhoodUrl from "./assets/models/neighborhood.glb?url";
import {neighborhoodModels} from "./scenery";
import jetUrl from "./assets/models/jet.glb?url";
import droneUrl from "./assets/models/drone.glb?url";
import pineUrl from "./assets/models/pine.glb?url";
import bridgeUrl from "./assets/models/bridge.glb?url";
import waterfrontUrl from "./assets/models/waterfront.glb?url";
import { paintMeridian, rigMeridian } from "./airframe";
import { advanceFlight, runwayContact, trimmedFlight, wheelHeight } from "./flight";
import { cockpit } from "./cockpit";
import { harborTraffic } from "./harbor";
import { buildCity } from "./city";
import { makeSurfaces } from "./surfaces";
import { ChunkWorld } from "./chunks";
import { Grade } from "./grade";
import { regions, biomeAt, cloudDensity, runway, valleyWeight, getTerrainHeight as heightAt, slopeAt } from "./terrain";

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
const STEP = 1 / 60;

type Mode = "menu" | "free" | "gates" | "intercept";

const held = new Set<string>();
let scripted: string[] | null = null;
const stick = { x: 0, y: 0, burner: false, brake: false, fire: false };

function pressed(code: string) {
  if (scripted?.includes(code)) return true;
  return held.has(code);
}

const TODS = [
  {
    id: "Golden Hour",
    elev: 0.24,
    az: 2.59,
    zenith: new THREE.Color("#264778"),
    horizon: new THREE.Color("#ffbd87"),
    mist: new THREE.Color("#e7ad91"),
    sun: new THREE.Color("#fff3d8"),
    intensity: 2.15,
    storm: 0,
    night: 0,
    fog: 0.00081,
    exposure: 0.95,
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
    exposure: 0.85,
  },
  {
    id: "Day",
    elev: 1.05,
    az: 0.4,
    zenith: new THREE.Color("#3a6ea8"),
    horizon: new THREE.Color("#d7e7f2"),
    mist: new THREE.Color("#99acbf"),
    sun: new THREE.Color("#fff6e8"),
    intensity: 2.4,
    storm: 0,
    night: 0,
    fog: 0.00031,
    exposure: 1.05,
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
    fog: 0.00081,
    exposure: 0.85,
  },
];

export function mountStratos(root: HTMLElement) {
  root.replaceChildren();
  const canvas = document.createElement("canvas");
  canvas.className = "view";
  root.append(canvas);

  const ui = document.createElement("div");
  ui.innerHTML = `
    <div class="boot" id="boot">
      <div class="boot-card">
        <p class="boot-mark">STRATOS</p>
        <p class="boot-vortex">// VORTEX</p>
        <p class="boot-stage" id="boot-stage">Initializing renderer</p>
        <div class="boot-track" aria-hidden="true"><i id="boot-bar"></i></div>
        <div class="boot-meta"><span id="boot-pct">0%</span></div>
        <button class="boot-retry hidden" id="boot-retry" type="button">Retry</button>
      </div>
    </div>
    <div class="menu bay" id="menu">
      <header class="bay-top">
        <div>
          <h1>STRATOS</h1>
          <p class="vortex">// VORTEX</p>
        </div>
        <button class="icon-btn" id="open-settings" type="button" aria-label="Settings">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.2 7.2 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.5.42l-.36 2.54c-.59.22-1.14.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.5a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.44.34.6.22l2.39-.96c.49.4 1.04.72 1.63.94l.36 2.54c.05.24.26.42.5.42h3.8c.24 0 .44-.18.5-.42l.36-2.54c.59-.22 1.14-.54 1.63-.94l2.39.96c.22.12.46.02.6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.56ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z"/></svg>
          Settings
        </button>
      </header>
      <button class="text-btn" id="reset-view" type="button">Reset view</button>
      <aside class="bay-panel" id="bay-panel">
        <p class="kicker">Flight configuration</p>
        <h2>Twin-Engine<br>Business Jet</h2>
        <dl class="specs">
          <div><dt>Cruise</dt><dd>476 KT</dd></div>
        </dl>
        <div id="depart-block">
          <p class="kicker depart-only">Departure region</p>
          <div class="pick depart-only">
            <button class="pick-btn" id="region-btn" type="button" aria-expanded="false" aria-controls="region-list">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z"/></svg>
              <span id="region-label">Green Valley</span>
              <svg class="chev" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M7 10l5 5 5-5H7Z"/></svg>
            </button>
            <ul class="pick-list" id="region-list" hidden role="listbox"></ul>
            <select id="region" class="sr" tabindex="-1"><option value="-1">Green Valley</option>${regions.map((r, i) => `<option value="${i}">${r.name}</option>`).join("")}</select>
          </div>
          <canvas id="region-map" width="360" height="150" aria-label="Departure map"></canvas>
        </div>
        <div id="mode-copy"></div>
        <div id="cond-block">
          <p class="kicker">Flight conditions</p>
          <div class="conds" id="conds">
            <button type="button" data-tod="2" class="on">Day</button>
            <button type="button" data-tod="0">Golden Hour</button>
            <button type="button" data-tod="1">Alpine Storm</button>
            <button type="button" data-tod="3">Midnight</button>
          </div>
        </div>
        <p class="lede" hidden>Ready</p>
        <p id="best" class="best"></p>
        <div class="modes">
          <button class="fly" id="go-valley" type="button">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 13.5 21 4l-6.2 16-3.2-6.2L3 13.5Z"/></svg>
            Fly
          </button>
        </div>
      </aside>
      <nav class="modebar" aria-label="Game mode">
        <button type="button" data-depart="valley" class="on">Free flight</button>
        <button type="button" data-depart="harbor">Harbor</button>
        <button type="button" data-depart="gates">Gate run</button>
        <button type="button" data-depart="intercept">Intercept</button>
      </nav>
      <section class="sheet" id="sheet-settings" hidden>
        <header><h3>Settings</h3><button type="button" id="close-settings">Close</button></header>
        <label class="check"><input id="mouse" type="checkbox" /> Mouse steer</label>
        <label class="check"><input id="mute" type="checkbox" /> Mute audio</label>
        <p class="kicker">Graphics</p>
        <div class="drawer" id="drawer">
          <button type="button" data-k="refl">Reflections</button>
          <button type="button" data-k="clouds">Clouds</button>
          <button type="button" data-k="glow">God rays</button>
          <button type="button" data-k="lens">Flare</button>
          <button type="button" data-k="vapor">Vapor</button>
          <button type="button" data-k="trees">Foliage</button>
          <p class="fps" id="fps">FPS</p>
        </div>
        <p class="kicker">Controls</p>
        <ul class="help">
          <li><span>W S</span> Pitch</li>
          <li><span>A D</span> Roll</li>
          <li><span>Q E</span> Yaw</li>
          <li><span>Shift</span> Throttle up</li>
          <li><span>B</span> Throttle down</li>
          <li><span>G</span> Gear</li>
          <li><span>C</span> Camera</li>
          <li><span>T</span> Conditions</li>
          <li><span>H</span> Hide HUD</li>
          <li><span>M</span> Mute</li>
          <li><span>R</span> Restart</li>
          <li><span>Space</span> Fire</li>
        </ul>
      </section>
    </div>
    <div class="hud slim hidden" id="hud">
      <button class="icon-btn fly-only" id="gfx" type="button" aria-label="Pause">Pause</button>
      <div class="compass">
        <canvas id="hdg-tape" width="720" height="64"></canvas>
        <b id="hdg">000</b>
      </div>
      <aside class="rail left">
        <span class="k">Airspeed</span>
        <div class="read" id="spd">0<em>kt</em></div>
        <span class="k">Mach <b id="mach">0.00</b></span>
      </aside>
      <aside class="rail right">
        <span class="k">Altitude</span>
        <div class="read" id="alt">0<em>ft</em></div>
        <span class="k"><b id="g">0 AGL</b></span>
        <span class="k">VS <b id="vs">0</b></span>
      </aside>
      <div id="course" hidden></div>
      <div class="banner" id="banner"></div>
      <div class="mist" id="mist"></div>
      <footer class="deck">
        <div class="deck-main" id="extras">
          <span id="mode-label">Free flight</span>
          <span class="score" id="score">0</span>
          <span id="combo">combo 1</span>
          <span id="tod">Day</span>
          <span id="cam-label">Chase</span>
        </div>
        <div class="deck-power">
          <span><span id="power-label">Throttle</span> <b id="thr-pct">0%</b></span>
          <div class="ab"><i id="ab"></i></div>
        </div>
        <div class="deck-flags">
          <b id="phase">AIR</b>
          <b id="gear">GEAR UP</b>
          <b id="brake-flag" hidden>BRAKE</b>
          <b id="lock">No lock</b>
        </div>
        <div class="scope">
          <canvas class="radar" id="radar" width="160" height="160"></canvas>
          <button class="ghost" id="to-menu" type="button">Menu</button>
        </div>
      </footer>
      <section class="sheet pause" id="sheet-pause" hidden>
        <header><h3>Paused</h3></header>
        <button type="button" id="resume">Resume</button>
        <button type="button" id="restart">Restart flight</button>
        <button type="button" id="pause-settings">Settings</button>
        <button type="button" id="pause-menu">Return to menu</button>
      </section>
      <div class="touch">
        <div class="stick" id="stick"><i id="knob"></i></div>
        <div class="pad">
          <button type="button" id="t-burn">Power</button>
          <button type="button" id="t-brake">Brake</button>
          <button type="button" id="t-fire">Fire</button>
        </div>
      </div>
    </div>
`;
  root.append(ui);

  const menu = root.querySelector<HTMLElement>("#menu")!;
  const launchButtons = root.querySelectorAll<HTMLButtonElement>(".modes button");
  const intro = menu.querySelector<HTMLElement>(".lede")!;
  const description = intro.textContent ?? "";
  const boot = root.querySelector<HTMLElement>("#boot")!;
  const bootStage = root.querySelector<HTMLElement>("#boot-stage")!;
  const bootBar = root.querySelector<HTMLElement>("#boot-bar")!;
  const bootPct = root.querySelector<HTMLElement>("#boot-pct")!;
  const bootRetry = root.querySelector<HTMLButtonElement>("#boot-retry")!;
  launchButtons.forEach((button) => { button.disabled = true; });
  const bootTo = (label: string, fraction: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    bootStage.textContent = label;
    bootBar.style.width = `${pct}%`;
    bootPct.textContent = `${pct}%`;
  };
  bootTo("Initializing renderer", 0.04);
  const hud = root.querySelector<HTMLElement>("#hud")!;
  const instruments = cockpit(hud);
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

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (err) {
    bootStage.textContent = "WebGL is unavailable. This browser could not start the renderer.";
    bootRetry.classList.remove("hidden");
    bootRetry.addEventListener("click", () => window.location.reload());
    console.error(err);
    return () => {};
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x071018, 1);
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size: 64 }).texture;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.35, 9000);
  const reflCam = new THREE.PerspectiveCamera(70, 1, 0.35, 9000);
  const reflTarget = new THREE.WebGLRenderTarget(512, 512);
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.2);

  const sunDir = new THREE.Vector3(0.4, 0.5, 0.2).normalize();
  const hemi = new THREE.HemisphereLight(0x8ea0b3, 0x1a2420, 0.55);
  const sun = new THREE.DirectionalLight(0xffe0b0, 2.4);
  scene.add(hemi, sun, sun.target);
  // Cache port shadows, then follow the airframe with a tighter map on approach.
  let followingAircraft = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.autoUpdate = false;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera, {left:-370,right:370,top:370,bottom:-370,near:1000,far:3000});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.48;
  sun.shadow.bias = -0.00012;
  sun.target.position.set(320,0,268);
  const traffic = harborTraffic(scene);
  const obstacles: THREE.Box3[] = [];
  function registerStructure(obj: THREE.Object3D) {
    obj.updateWorldMatrix(true,true);
    obj.traverse(part=>{
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = true;
      if (part.parent === buildings || part.name.startsWith("Cable")) return;
      const box = new THREE.Box3().setFromObject(part);
      if (box.max.y - box.min.y > 0.8) obstacles.push(box.expandByScalar(1.5));
    });
  }
  scene.add(new THREE.AmbientLight(0x203040, 0.25));

  const surfaces = makeSurfaces(renderer.capabilities.getMaxAnisotropy());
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
      panorama: { value: surfaces.sky },
      day: { value: false },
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
      uniform sampler2D panorama;
      uniform bool day;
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
        if (day && clouds > 0.5) {
          vec2 uv = vec2(0.217 + atan(dir.x, -dir.z) / 6.283185, 0.5 + asin(clamp(h,-1.0,1.0)) / 3.141593);
          vec3 sky = pow(texture2D(panorama, uv).rgb, vec3(1.28)) * 1.3;
          gl_FragColor = vec4(mix(vec3(0.32,0.41,0.52), sky, smoothstep(0.0,0.105,h)),1.0);
          return;
        }
        float daylight = smoothstep(-0.14,0.12,sunDir.y);
        float facing = max(0.0,dot(dir,sunDir));
        vec3 haze = horizon * (0.63 + 0.42 * facing);
        vec3 col = mix(haze, zenith, 1.0 - exp(-max(h,0.0) * 3.4));
        if (clouds > 0.5 && h > 0.015) {
          vec2 p = dir.xz / (h + 0.065) * vec2(1.1, 2.2)
            + cameraPosition.xz * 0.0007 + vec2(time * 0.009, 8.3);
          float n = fbm(p);
          float cover = smoothstep(0.5 - storm * 0.19,0.72,n);
          float edge = smoothstep(0.41,0.57,n) * (1.0 - cover);
          vec3 shade = mix(zenith, haze, 0.65) * (1.12 - 0.46 * cover) + sunColor * daylight * (0.34 - 0.26 * storm);
          shade += sunColor * daylight * (0.32 + 1.45 * pow(facing,6.0)) * edge;
          col = mix(col,shade,(cover + edge * 0.64) * smoothstep(0.02,0.18,h));
        }
        float mu = max(dot(dir, normalize(sunDir)), 0.0);
        col += sunColor * (smoothstep(0.99978,0.99986,mu) * 6.0 + pow(mu, 380.0) * 0.75) * daylight;
        col += sunColor * pow(mu, 14.0) * 0.32 * daylight;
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
      day: { value: false },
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
        vec2 xz = (modelMatrix * vec4(position, 1.0)).xz;
        float amp = mix(1.0, 2.2, storm);
        float h = 0.0; float dx = 0.0; float dz = 0.0;
        wave(normalize(vec2(1.0, 0.2)), 0.55 * amp, 0.018, 0.55, h, dx, dz, xz);
        wave(normalize(vec2(-0.15, 1.0)), 0.36 * amp, 0.031, 0.8, h, dx, dz, xz);
        wave(normalize(vec2(0.7, 0.35)), 0.22 * amp, 0.05, 1.05, h, dx, dz, xz);
        wave(normalize(vec2(-0.55, -0.7)), 0.16 * amp, 0.08, 1.25, h, dx, dz, xz);
        wave(normalize(vec2(0.2, -0.9)), 0.1 * amp, 0.12, 1.5, h, dx, dz, xz);
        wave(normalize(vec2(-0.85, 0.25)), 0.07 * amp, 0.18, 1.8, h, dx, dz, xz);
        wave(normalize(vec2(0.4, 0.15)), 0.04 * amp, 0.27, 2.1, h, dx, dz, xz);
        wave(normalize(vec2(-0.1, 0.55)), 0.025 * amp, 0.4, 2.4, h, dx, dz, xz);
        vWorld = vec3(xz.x, h * 0.42, xz.y);
        vNormal = normalize(vec3(-dx, 1.0, -dz));
        vec4 w = vec4(vWorld, 1.0);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform vec3 horizon;
      uniform vec3 deep;
      uniform vec3 shallow;
      uniform sampler2D refl;
      uniform bool day;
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
        float dist = distance(vWorld.xz, cameraPosition.xz);
        vec2 p = vWorld.xz;
        vec2 ripple = vec2(noise(p * vec2(0.16,0.59) + time * 0.32),
                           noise(p * vec2(0.42,0.21) - time * 0.24)) - 0.5;
        vec3 n = normalize(vNormal + vec3(ripple.x,0.0,ripple.y)
          * (0.14 + storm * 0.12) * (1.0 - smoothstep(180.0,1100.0,dist)));
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = 0.055 + 0.88 * pow(1.0 - clamp(dot(n,view),0.0,1.0),4.0);
        float sun = smoothstep(-0.12,0.16,sunDir.y);
        float shelf = noise(p * 0.006 + ripple * 0.05);
        vec3 col = mix(deep, shallow, 0.13 + 0.73 * shelf * shelf) * (0.15 + 0.85 * sun);
        vec2 uv = gl_FragCoord.xy / res;
        vec2 reflected = vec2(uv.x,1.0-uv.y) + n.xz * 0.085;
        vec3 mirror = mix(horizon * 0.64, texture2D(refl,clamp(reflected,0.001,0.999)).rgb, reflAmt);
        col = mix(col,mirror,fres);
        float glint = clamp(dot(reflect(-view,n),sunDir),0.0,1.0);
        col += sunColor * sun * (pow(glint,340.0)*2.4 + pow(glint,32.0)*0.16);
        if (day) col = mix(col,vec3(0.32,0.41,0.52),smoothstep(950.0,5000.0,dist));
        else col = mix(col,horizon * 0.72,smoothstep(530.0,2300.0,dist));
        col *= 1.0 - storm * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000, 160, 160), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = 0;
  scene.add(ocean);

  const sunUV = new THREE.Vector2();

  const chunks = new ChunkWorld(surfaces);
  scene.add(chunks.group);
  const grade = new Grade();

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
    ...trimmedFlight(180,180),
    ab: 1,
    score: 0,
    combo: 1,
    gate: 0,
    message: "",
    messageT: 0,
    cool: 0,
    boom: 0,
    wasSuper: false,
    alive: true,
    crashT: 0,
    mouse: false,
  };

  const gates: THREE.Mesh[] = [];
  const gatePos = [
    [280, 150, 200],
    [280, 100, 40],
    [254, 68, -108],
    [118, 78, -210],
    [-66, 90, -196],
    [-184, 104, -37],
    [-140, 74, 145],
    [28, 42, 246],
    [200, 55, 268],
    [340, 155, 120],
    [538, 152, 153],
    [556, 154, 408],
  ];
  const gateMat = new THREE.MeshBasicMaterial({
    color: 0x3ddcff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const gateMatNext = gateMat.clone();
  gateMatNext.blending = THREE.NormalBlending;
  gateMatNext.opacity = 1;
  gateMatNext.color.setRGB(3.4, 0.43, 0.035);
  for (let i = 0; i < gatePos.length; i++) {
    const g = new THREE.Mesh(new THREE.TorusGeometry(16, 0.88, 8, 28), i === 0 ? gateMatNext : gateMat);
    const p = gatePos[i];
    const ground = heightAt(p[0], p[2]);
    g.position.set(p[0], Math.max(p[1], ground + 24), p[2]);
    const prev = gatePos[i - 1] ?? [280, 175, 430];
    const next = gatePos[(i + 1) % gatePos.length];
    g.lookAt(p[0] + next[0] - prev[0], g.position.y, p[2] + next[2] - prev[2]);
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

  const buildings = new THREE.Group();
  scene.add(buildings);

  let removeTransfers: (() => void) | undefined;
  let animateJet: ReturnType<typeof rigMeridian> | undefined;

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

  const harborStrip = new THREE.Mesh(
    new THREE.BoxGeometry(14, 0.3, 86),
    new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.45, metalness: 0.4 }),
  );
  harborStrip.position.set(190, Math.max(0.4, heightAt(190, 370) + 0.15), 370);
  harborStrip.receiveShadow = true;
  scene.add(harborStrip);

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

  let valleyStart = false;
  let paused = false;
  let depart: "valley" | "harbor" | "gates" | "intercept" = "valley";
  let chosenTod = 2;
  let menuYaw = 0.61;
  let menuDragging = false;
  let menuIdle = 0;
  let showcase = 16;
  let lastAltY = 0;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const regionPicker = root.querySelector<HTMLSelectElement>("#region")!;
  function respawn() {
    const ground = heightAt(280, 430);
    lastCam = -1;
    state.pos.set(280, state.mode === "gates" ? 150 : Math.max(ground + 70, 175), 430);
    if (valleyStart) {
      const region = regions[Number(regionPicker.value)];
      if (region) state.pos.set(region.x, region.altitude, region.z + 1100);
      else state.pos.set(runway.x, 235, 6290);
    }
    chunks.update(state.pos.x, state.pos.z, true);
    const initialSpeed = state.mode === "menu" ? 0 : valleyStart ? 108 : 180;
    Object.assign(state, trimmedFlight(initialSpeed, state.pos.y));
    if (state.mode === "menu") {
      const x = runway.x;
      const z = runway.z;
      state.pos.set(x, Math.max(heightAt(x, z), 0) + wheelHeight, z);
      state.speed = 0;
      state.pitch = 0;
      state.roll = 0;
      state.yaw = 0;
      state.gear = true;
      state.extension = 1;
      state.onGround = true;
      chunks.update(x, z, true);
    } else if (state.mode !== "free") state.pitch = state.mode === "gates" ? 0 : 0.02;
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
    sun.position.copy(sun.target.position).addScaledVector(sunDir,2000);
    sun.shadow.needsUpdate = true;
    sun.color.copy(t.sun);
    sun.intensity = t.intensity;
    scene.environmentIntensity = 0.38 - 0.29 * t.night;
    hemi.intensity = 0.35 + (1 - t.night) * 0.35;
    renderer.toneMappingExposure = t.exposure;
    (skyMat.uniforms.zenith.value as THREE.Color).copy(t.zenith);
    (skyMat.uniforms.horizon.value as THREE.Color).copy(t.horizon);
    (skyMat.uniforms.sunColor.value as THREE.Color).copy(t.sun);
    skyMat.uniforms.storm.value = t.storm;
    skyMat.uniforms.day.value = t.id === "Day";
    (oceanMat.uniforms.sunColor.value as THREE.Color).copy(t.sun);
    (oceanMat.uniforms.horizon.value as THREE.Color).copy(t.horizon);
    oceanMat.uniforms.storm.value = t.storm;
    oceanMat.uniforms.day.value = t.id === "Day";
    scene.fog = new THREE.FogExp2(t.mist.getHex(), t.fog);
    const night = 1 + t.night * 2.8;
    for (const m of emissives) m.emissiveIntensity = (m.userData.baseEm as number) * night * (t.storm ? 0.65 : 1);
    const todEl = root.querySelector("#tod");
    if (todEl) todEl.textContent = t.id;
  }

  const course = root.querySelector<HTMLElement>("#course")!;
  function highlightGate() {
    gates.forEach((gate, i) => {
      gate.material = i === state.gate ? gateMatNext : gateMat;
      gate.visible = state.mode === "gates" && (i - state.gate + gates.length) % gates.length < 3;
    });
  }

  function showMode(mode: Mode, valley = false) {
    if (valleyStart !== valley) {
      valleyStart = valley;
      state.tod = valley ? 2 : 0;
      applyTOD();
    }
    state.mode = mode;
    state.score = 0;
    state.combo = 1;
    state.gate = 0;
    menu.classList.toggle("hidden", mode !== "menu");
    hud.classList.toggle("hidden", mode === "menu");
    course.hidden = mode !== "gates";
    highlightGate();
    const label = mode === "gates" ? "Gate run" : mode === "intercept" ? "Intercept" : "Free flight";
    const ml = root.querySelector("#mode-label");
    if (ml) ml.textContent = label;
    const powerLabel = root.querySelector("#power-label");
    if (powerLabel) powerLabel.textContent = mode === "free" ? "Throttle" : "Boost";
    if (mode !== "menu") {
      audio.unlock();
      respawn();
      say(label.toUpperCase());
    } else {
      respawn();
    }
  }

  root.querySelector("#go-valley")?.addEventListener("click", () => {
    const valley = depart === "valley";
    const mode = depart === "gates" ? "gates" : depart === "intercept" ? "intercept" : "free";
    showMode(mode, valley);
    if (mode === "free") {
      state.tod = chosenTod;
      applyTOD();
    }
  });
  root.querySelector("#to-menu")?.addEventListener("click", () => {
    saveBest();
    showMode("menu");
  });
  root.querySelector("#mouse")?.addEventListener("change", (e) => {
    settings.mouse = (e.target as HTMLInputElement).checked;
  });
  root.querySelector("#mute")?.addEventListener("change", (e) => {
    settings.muted = (e.target as HTMLInputElement).checked;
  });
  const settingsSheet = root.querySelector<HTMLElement>("#sheet-settings")!;
  const pauseSheet = root.querySelector<HTMLElement>("#sheet-pause")!;
  const regionList = root.querySelector<HTMLElement>("#region-list")!;
  const regionBtn = root.querySelector<HTMLButtonElement>("#region-btn")!;
  const regionLabel = root.querySelector<HTMLElement>("#region-label")!;
  const map = root.querySelector<HTMLCanvasElement>("#region-map")!;
  const mapCtx = map.getContext("2d")!;
  const mapCache = new Map<string, ImageData>();
  const departBlock = root.querySelector<HTMLElement>("#depart-block")!;
  const condBlock = root.querySelector<HTMLElement>("#cond-block")!;
  const modeCopy = root.querySelector<HTMLElement>("#mode-copy")!;
  const bestRow = root.querySelector<HTMLElement>("#best")!;

  function spotFor(kind: typeof depart) {
    const index = Number(regionPicker.value);
    if (kind === "valley") {
      if (index >= 0 && regions[index]) {
        const r = regions[index];
        return { name: r.name, x: r.x, z: r.z + 400, span: 6400, runway: false, markX: r.x, markZ: r.z + 1100 };
      }
      return { name: "Green Valley", x: runway.x, z: 5200, span: 7800, runway: true, markX: runway.x, markZ: 6290 };
    }
    if (kind === "harbor") return { name: "Harbor", x: 280, z: 430, span: 2200, runway: false, markX: 280, markZ: 430 };
    if (kind === "gates") return { name: "Gate run", x: 280, z: 120, span: 1800, runway: false, markX: 280, markZ: 120 };
    return { name: "Intercept", x: 200, z: 40, span: 1800, runway: false, markX: 200, markZ: 40 };
  }

  function paintMap(force = false) {
    const spot = spotFor(depart);
    const key = `v3:${spot.name}:${spot.x}:${spot.z}:${spot.span}:${spot.markX}:${spot.markZ}`;
    let data = mapCache.get(key);
    const w = map.width;
    const h = map.height;
    if (!data || force) {
      const cols = 80;
      const rows = 36;
      const heights = new Float32Array((cols + 1) * (rows + 1));
      const biomes: string[] = new Array((cols + 1) * (rows + 1));
      const spanZ = spot.span * (h / w);
      for (let y = 0; y <= rows; y++) {
        for (let x = 0; x <= cols; x++) {
          const wx = spot.x + (x / cols - 0.5) * spot.span;
          const wz = spot.z + (0.5 - y / rows) * spanZ;
          const i = y * (cols + 1) + x;
          heights[i] = heightAt(wx, wz);
          biomes[i] = biomeAt(wx, wz);
        }
      }
      data = mapCtx.createImageData(w, h);
      const pix = data.data;
      const sample = (gx: number, gy: number) => {
        const x = Math.max(0, Math.min(cols, gx));
        const y = Math.max(0, Math.min(rows, gy));
        return heights[y * (cols + 1) + x];
      };
      for (let y = 0; y < h; y++) {
        const gy = (y / h) * rows;
        const y0 = Math.floor(gy);
        const fy = gy - y0;
        for (let x = 0; x < w; x++) {
          const gx = (x / w) * cols;
          const x0 = Math.floor(gx);
          const fx = gx - x0;
          const elev = sample(x0, y0) * (1 - fx) * (1 - fy)
            + sample(x0 + 1, y0) * fx * (1 - fy)
            + sample(x0, y0 + 1) * (1 - fx) * fy
            + sample(x0 + 1, y0 + 1) * fx * fy;
          const biome = biomes[Math.min(rows, y0) * (cols + 1) + Math.min(cols, x0)];
          const slope = Math.abs(sample(x0 + 1, y0) - sample(x0, y0)) + Math.abs(sample(x0, y0 + 1) - sample(x0, y0));
          let r = 62, g = 112, b = 64;
          if (elev <= 0.45) { r = 16; g = 52; b = 82; }
          else if (biome === "Copper Mesas" || biome === "Red Canyon") { r = 168; g = 108; b = 68; }
          else if (biome === "Glacier Range" || biome === "Glacial Icefield") { r = 210; g = 220; b = 226; }
          else if (biome === "Autumn Vale") { r = 176; g = 122; b = 48; }
          else if (biome === "Boreal Lakes" || biome === "Emerald Rainforest") { r = 28; g = 82; b = 62; }
          else if (biome === "Green Valley") { r = 72; g = 124; b = 58; }
          else if (biome === "Coastal Megacity" || biome === "Neon Industrial") { r = 78; g = 84; b = 92; }
          else if (biome === "Alpine Fjords") { r = 64; g = 108; b = 86; }
          if (elev > 0.45) {
            const rock = Math.min(1, Math.max(0, (elev - 160) / 700));
            const snow = Math.min(1, Math.max(0, (elev - 480) / 280));
            r += (148 - r) * rock; g += (142 - g) * rock; b += (132 - b) * rock;
            r += (232 - r) * snow; g += (238 - g) * snow; b += (242 - b) * snow;
            const light = 0.72 + Math.max(-0.28, Math.min(0.28, (sample(x0, y0) - sample(x0 + 1, y0)) / 28 - slope / 180));
            r *= light; g *= light; b *= light;
          }
          const o = (y * w + x) * 4;
          pix[o] = r; pix[o + 1] = g; pix[o + 2] = b; pix[o + 3] = 255;
        }
      }
      mapCache.set(key, data);
    }
    mapCtx.putImageData(data, 0, 0);
    const spanZ = spot.span * (h / w);
    if (spot.runway) {
      const x0 = ((runway.x - runway.width / 2 - spot.x) / spot.span + 0.5) * w;
      const x1 = ((runway.x + runway.width / 2 - spot.x) / spot.span + 0.5) * w;
      const y0 = (0.5 - (runway.z + runway.length / 2 - spot.z) / spanZ) * h;
      const y1 = (0.5 - (runway.z - runway.length / 2 - spot.z) / spanZ) * h;
      mapCtx.fillStyle = "rgba(236,242,246,0.92)";
      mapCtx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.max(2, Math.abs(x1 - x0)), Math.max(2, Math.abs(y1 - y0)));
    }
    const mx = ((spot.markX - spot.x) / spot.span + 0.5) * w;
    const my = (0.5 - (spot.markZ - spot.z) / spanZ) * h;
    mapCtx.strokeStyle = "#f3f7fc";
    mapCtx.fillStyle = "#20b7e5";
    mapCtx.lineWidth = 2;
    mapCtx.beginPath();
    mapCtx.arc(mx, my, 6, 0, Math.PI * 2);
    mapCtx.fill();
    mapCtx.stroke();
    mapCtx.fillStyle = "#f3f7fc";
    mapCtx.font = "600 12px Sora, sans-serif";
    mapCtx.fillText("N", 8, 16);
  }

  function syncDepart() {
    root.querySelectorAll<HTMLButtonElement>(".modebar button").forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.depart === depart);
    });
    const spot = spotFor(depart);
    const valley = depart === "valley";
    root.querySelectorAll<HTMLElement>(".depart-only").forEach((el) => { el.hidden = !valley; });
    condBlock.hidden = depart === "gates" || depart === "intercept";
    bestRow.hidden = depart !== "gates";
    if (depart === "harbor") modeCopy.textContent = "Starts over the waterfront. Same aircraft, city circuit.";
    else if (depart === "gates") modeCopy.textContent = "Timed gates. Best score is kept for this mode.";
    else if (depart === "intercept") modeCopy.textContent = "Drone intercept. Lock and fire are unchanged.";
    else modeCopy.textContent = "";
    regionLabel.textContent = valley ? (regionPicker.selectedOptions[0]?.textContent ?? "Green Valley") : spot.name;
    paintMap();
  }

  regionPicker.querySelectorAll("option").forEach((opt) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = opt.textContent ?? "";
    btn.dataset.value = opt.value;
    btn.addEventListener("click", () => {
      regionPicker.value = opt.value;
      regionLabel.textContent = btn.textContent;
      regionList.hidden = true;
      regionBtn.setAttribute("aria-expanded", "false");
      paintMap(true);
    });
    li.append(btn);
    regionList.append(li);
  });
  regionBtn.addEventListener("click", () => {
    const open = regionList.hidden;
    regionList.hidden = !open;
    regionBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      const r = regionBtn.getBoundingClientRect();
      regionList.style.position = "fixed";
      regionList.style.top = `${r.bottom + 6}px`;
      regionList.style.left = `${r.left}px`;
      regionList.style.width = `${r.width}px`;
    }
  });
  root.addEventListener("pointerdown", (e) => {
    if (!regionList.hidden && !regionBtn.contains(e.target as Node) && !regionList.contains(e.target as Node)) {
      regionList.hidden = true;
      regionBtn.setAttribute("aria-expanded", "false");
    }
  });
  root.querySelectorAll<HTMLButtonElement>(".modebar button").forEach((btn) => {
    btn.addEventListener("click", () => {
      depart = (btn.dataset.depart as typeof depart) || "valley";
      syncDepart();
    });
  });
  root.querySelectorAll<HTMLButtonElement>("#conds button").forEach((btn) => {
    const sync = () => btn.classList.toggle("on", Number(btn.dataset.tod) === chosenTod);
    sync();
    btn.addEventListener("click", () => {
      chosenTod = Number(btn.dataset.tod);
      state.tod = chosenTod;
      applyTOD();
      root.querySelectorAll<HTMLButtonElement>("#conds button").forEach((b) => b.classList.toggle("on", Number(b.dataset.tod) === chosenTod));
    });
  });
  root.querySelector("#pause-settings")?.addEventListener("click", () => {
    hud.append(settingsSheet);
    settingsSheet.hidden = false;
    pauseSheet.hidden = true;
  });
  const openSettings = (show: boolean) => { settingsSheet.hidden = !show; };
  root.querySelector("#open-settings")?.addEventListener("click", () => openSettings(settingsSheet.hidden));
  root.querySelector("#close-settings")?.addEventListener("click", () => {
    settingsSheet.hidden = true;
    menu.append(settingsSheet);
    if (state.mode !== "menu" && paused) pauseSheet.hidden = false;
  });
  const setPaused = (on: boolean) => {
    paused = on;
    pauseSheet.hidden = !on;
    if (on) clearControls();
  };
  root.querySelector("#gfx")?.addEventListener("click", () => { if (state.mode !== "menu") setPaused(true); });
  root.querySelector("#resume")?.addEventListener("click", () => setPaused(false));
  root.querySelector("#restart")?.addEventListener("click", () => { setPaused(false); respawn(); });
  root.querySelector("#pause-menu")?.addEventListener("click", () => {
    setPaused(false);
    saveBest();
    showMode("menu");
  });
  const stageDrag = (e: PointerEvent) => {
    if (state.mode !== "menu" || settingsSheet.hidden === false) return;
    const panel = root.querySelector("#bay-panel");
    const sheet = settingsSheet;
    if (panel?.contains(e.target as Node) || sheet.contains(e.target as Node)) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, label")) return;
    menuDragging = true;
    menuIdle = 0;
    root.setPointerCapture(e.pointerId);
  };
  root.addEventListener("pointerdown", stageDrag);
  root.addEventListener("pointermove", (e) => {
    if (!menuDragging) return;
    menuYaw += e.movementX * 0.005;
    menuIdle = 0;
  });
  root.addEventListener("pointerup", () => { menuDragging = false; });
  root.querySelector("#reset-view")?.addEventListener("click", () => { menuYaw = 0.61; menuIdle = 0; });
  syncDepart();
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
  stickEl.addEventListener("lostpointercapture", () => setStick(0, 0, false));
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
    el?.addEventListener("pointercancel", up);
  };
  bindHold("#t-burn", "burner");
  bindHold("#t-brake", "brake");
  bindHold("#t-fire", "fire");

  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (down) {
      if (e.repeat) return;
      if (e.code === "Escape") {
        if (!regionList.hidden) {
          regionList.hidden = true;
          regionBtn.setAttribute("aria-expanded", "false");
          return;
        }
        if (!settingsSheet.hidden) {
          settingsSheet.hidden = true;
          menu.append(settingsSheet);
          if (state.mode !== "menu" && paused) pauseSheet.hidden = false;
          return;
        }
        if (state.mode !== "menu") setPaused(!paused);
        return;
      }
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      held.add(e.code);
      if (e.code === "KeyC") state.camMode = (state.camMode + 1) % 3;
      if (e.code === "KeyT" && state.mode !== "menu") {
        state.tod = (state.tod + 1) % TODS.length;
        applyTOD();
      }
      if (e.code === "KeyH" && state.mode !== "menu") hud.classList.toggle("hidden");
      if (e.code === "KeyM") settings.muted = !settings.muted;
      if (e.code === "KeyG" && !state.onGround) {
        state.gear = !state.gear;
        state.manualGear = true;
      }
      if (e.code === "KeyR") respawn();
    } else held.delete(e.code);
  };
  const down = (e: KeyboardEvent) => onKey(e, true);
  const up = (e: KeyboardEvent) => onKey(e, false);
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  function clearControls() {
    held.clear();
    stick.burner = stick.brake = stick.fire = false;
    setStick(0, 0, false);
    pointer.x = pointer.y = 0;
  }
  window.addEventListener("blur", clearControls);

  const pointer = { x: 0, y: 0 };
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
  const chaseDir = new THREE.Vector3(0,0,-1);
  let lastCam = -1;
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
    const brake = pressed("KeyB") || pressed("ControlLeft") || pressed("ControlRight") || stick.brake;
    const burner = !brake && (pressed("ShiftLeft") || pressed("ShiftRight") || stick.burner);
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
    if (paused) return;
    if (state.mode === "menu" || !state.alive) {
      if (!state.alive) {
        state.crashT -= dt;
        state.speed *= 1 - dt * 2;
        if (state.crashT <= 0) respawn();
      }
      return;
    }
    const wasOnGround = state.onGround;
    const prevY = state.pos.y;
    if (state.mode === "free") {
      advanceFlight(state, input, dt);
      if (state.stalled && state.messageT < 0.15) say("STALL");
      if (wasOnGround && !state.onGround) say("ROTATE");
      craft.rotation.set(state.pitch, state.yaw, state.roll);
      forward.set(0, 0, -1).applyQuaternion(craft.quaternion);
    } else {
      // The tight timed courses retain their high-rate arcade assists.
      state.roll += (input.rollI * 1.2 - state.roll) * Math.min(1, dt * 12);
      state.pitch += (input.pitchI * 0.7 - state.pitch * 0.35) * Math.min(1, dt * 6);
      state.pitch = Math.max(-0.95, Math.min(1.05, state.pitch));
      state.rollVel = input.rollI;
      state.pitchVel = input.pitchI;
      // Keep the short gate turns possible, but widen the turn radius at speed.
      const agility = state.mode === "gates" ? 2.4 : 1.38;
      const turnScale = Math.min(1, state.speed / 70, 200 / Math.max(1,state.speed));
      const bankYaw = state.roll * agility * turnScale;
      state.yaw += (bankYaw + input.yawI * 0.85) * dt;

      if (input.burner && state.ab > 0) state.ab = Math.max(0, state.ab - dt * 0.18);
      else state.ab = Math.min(1, state.ab + dt * 0.07);
      // Trim for cruise instead of accelerating to maximum speed hands-off.
      const cruise = state.mode === "gates" ? 155 : 245;
      const trim = state.onGround ? 0.58 : THREE.MathUtils.clamp(
        (cruise * 0.04 + cruise * cruise * 0.00009 + (cruise - state.speed) * 0.25) / 92, 0, 0.58);
      const throttle = input.brake ? -0.65 : input.burner && state.ab > 0.02 ? 1 : trim;
      const climb = Math.sin(state.pitch);
      const thrust = throttle * (state.onGround ? 70 : 92);
      const drag = state.speed * (state.onGround ? 0.12 : 0.04) + state.speed * state.speed * 0.00009;
      state.speed += (thrust - drag - (state.onGround ? 0 : climb * 22)) * dt;
      if (!state.onGround && state.speed < 78) {
        state.pitch += (-0.28 - state.pitch) * Math.min(1, dt * 1.4);
        if (state.messageT < 0.15) say("STALL");
      }
      state.speed = Math.max(state.onGround ? 0 : 32, Math.min(520, state.speed));

      craft.rotation.set(state.pitch, state.yaw, state.roll);
      craft.updateMatrixWorld();
      forward.set(0, 0, -1).applyQuaternion(craft.quaternion);
      state.pos.addScaledVector(forward, state.speed * dt);
    }
    const ground = heightAt(state.pos.x, state.pos.z);
    const agl = state.pos.y - ground;
    if ((agl < 45 && chunks.hitsHouse(state.pos)) ||
        (state.pos.y < 205 && Math.abs(state.pos.x-320)<205 && Math.abs(state.pos.z-268)<180 &&
        obstacles.some(box=>box.containsPoint(state.pos)))) {
      crash();
      return;
    }
    if (state.mode === "free") {
      const slope = state.pos.y <= ground + wheelHeight || state.onGround ? slopeAt(state.pos.x, state.pos.z) : 0;
      const contact = runwayContact(state,ground,slope);
      if (contact === "crash") {
        crash();
        return;
      }
      if (contact) {
        say(contact);
        audio.chime();
      }
    } else {
      state.sink = (prevY - state.pos.y) / Math.max(dt, 0.001);
      if (agl < 40 && state.speed < 150 && !input.burner) state.gear = true;
      if (agl > 55 && state.speed > 90) state.gear = false;
      if (ground <= 0 && (state.onGround || agl < 2.2)) {
        crash();
        return;
      }
      if (state.onGround) {
        state.pos.y = ground + wheelHeight;
        state.pitch *= 1 - Math.min(1, dt * 4);
        state.yaw += input.yawI * dt * (1.1 - Math.min(state.speed, 90) / 120);
        if (state.speed > 78 && input.pitchI > 0.25) {
          state.onGround = false;
          state.pos.y += 0.6;
          say("ROTATE");
        }
      } else if (ground > 0 && agl < 2.4 && state.gear && slopeAt(state.pos.x, state.pos.z) < 0.42) {
        if (state.sink > 26) crash();
        else {
          state.onGround = true;
          state.pos.y = ground + wheelHeight;
          say(state.sink > 12 ? "FIRM" : "GREASED");
          audio.chime();
        }
      } else if (agl < 2.2) crash();

      state.g = 1 + Math.abs(state.rollVel) * state.speed * 0.004 + Math.abs(state.pitchVel) * state.speed * 0.003;
    }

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
    const mach = state.speed / (state.mode === "free" ? 340 : 295);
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
          say(state.gate ? `GATE ${state.gate} / ${gates.length}` : "LAP COMPLETE");
          highlightGate();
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
    const lockEl = root.querySelector<HTMLElement>("#lock");
    if (lockEl) {
      lockEl.hidden = state.mode !== "intercept";
      if (state.mode === "intercept") lockEl.textContent = lockName;
    }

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
    chunks.foliage = settings.trees;
    chunks.update(state.pos.x,state.pos.z);
    traffic.update(time,t.night,state.pos);
    hemi.intensity = 0.28 + (1 - t.night) * 0.55 + t.storm * Math.pow(Math.max(0, Math.sin(time * 0.78)), 320);
    skyMat.uniforms.time.value = time;
    skyMat.uniforms.clouds.value = settings.clouds ? 1 : 0;
    oceanMat.uniforms.time.value = time;
    const reflectOcean = settings.refl && fps > 36 && valleyWeight(state.pos.x,state.pos.z) < 1;
    oceanMat.uniforms.reflAmt.value = reflectOcean ? 0.78 : 0;

    craft.position.copy(state.pos);
    craft.rotation.set(state.pitch, state.yaw, state.roll);
    craft.updateMatrixWorld(true);
    forward.set(0, 0, -1).applyQuaternion(craft.quaternion);
    right.set(1, 0, 0).applyQuaternion(craft.quaternion);
    upV.set(0, 1, 0).applyQuaternion(craft.quaternion);

    const controls = readInput();
    const free = state.mode === "free";
    const power = free ? state.spool : controls.burner && state.ab > 0.02 ? 1 : 0.45;
    const followShadow = free && state.camMode !== 1 && valleyWeight(state.pos.x,state.pos.z) > 0.5 &&
      state.pos.y - heightAt(state.pos.x,state.pos.z) < 85;
    if (followShadow !== followingAircraft) {
      followingAircraft = followShadow;
      craft.traverse(o => { if (o instanceof THREE.Mesh && o !== machRing) o.castShadow = followShadow; });
      sun.shadow.camera.zoom = followShadow ? 3.4 : 1;
      sun.shadow.camera.updateProjectionMatrix();
      sun.target.position.set(320,0,268);
      sun.position.copy(sun.target.position).addScaledVector(sunDir,2000);
      sun.shadow.needsUpdate = true;
    }
    if (followingAircraft) {
      sun.target.position.copy(state.pos);
      sun.position.copy(state.pos).addScaledVector(sunDir,2000);
      sun.shadow.needsUpdate = true;
    }
    const burn = power > 0.88 && state.mode !== "menu";
    animateJet?.(dt, time, controls.rollI, controls.pitchI, controls.yawI,
      free ? state.extension : Number(state.gear), power);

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

    if (settings.vapor && state.speed > 90 && state.mode !== "menu" && (!free || state.g > 1.7)) {
      const tip = 6.06;
      trailL.unshift(state.pos.clone().addScaledVector(right, -tip).addScaledVector(forward, -2.1));
      trailR.unshift(state.pos.clone().addScaledVector(right, tip).addScaledVector(forward, -2.1));
    } else {
      trailL.length = trailR.length = 0;
    }
    if (trailL.length > trailLen) {
      trailL.pop();
      trailR.pop();
    }
    const writeRibbon = (points: THREE.Vector3[], pos: Float32Array, fade: Float32Array) => {
      for (let i = 0; i < trailLen; i++) {
        const p = points[i] || points[points.length - 1] || state.pos;
        const q = points[Math.min(Math.max(points.length - 1, 0), i + 1)] || p;
        trailTan.subVectors(p, q);
        if (trailTan.lengthSq() < 1e-6) trailTan.copy(forward);
        trailTan.normalize();
        trailSide.crossVectors(trailTan, upV);
        if (trailSide.lengthSq() < 1e-5) trailSide.set(1, 0, 0);
        trailSide.normalize().multiplyScalar(0.24 * (1 - i / trailLen));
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

    const speedRatio = THREE.MathUtils.smoothstep(state.speed,90,420);
    const approach = valleyStart && state.camMode === 0;
    const follow = (approach ? 24 : 29) + speedRatio*5;
    const targetFov = state.mode === "menu" ? 36 : (approach ? 49 : 64) + speedRatio*(free ? 5 : 13) + (burn && !free ? 4 : 0);
    camera.fov = lastCam < 0 ? targetFov : THREE.MathUtils.damp(camera.fov,targetFov,4,dt);
    if (lastCam !== state.camMode) chaseDir.copy(forward);
    lastCam = state.mode === "menu" ? -1 : state.camMode;
    craft.visible = state.mode === "menu" || state.camMode !== 1;
    if (state.mode !== "menu" && camera.view?.enabled) camera.clearViewOffset();
    if (state.mode === "menu") {
      const wpx = root.clientWidth || 1;
      const hpx = root.clientHeight || 1;
      const portrait = hpx > wpx * 1.05;
      const fov = 36;
      const vFov = (fov * Math.PI) / 180;
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * (wpx / hpx));
      if (!menuDragging) menuIdle += dt;
      if (!menuDragging && menuIdle > 4 && !reduceMotion) menuYaw = 0.61 + Math.sin(time * 0.12) * 0.045;
      const elev = 0.17;
      const panelW = portrait ? 0 : Math.min(400, Math.max(300, wpx - 96));
      const openW = portrait ? wpx * 0.9 : Math.max(280, wpx - panelW - 96);
      const angular = 2 * Math.atan(Math.tan(hFov / 2) * (openW / wpx) * (portrait ? 0.72 : 0.78));
      const dist = Math.max(9, (showcase * 0.38) / Math.tan(angular / 2));
      const horiz = dist * Math.cos(elev);
      const camY = state.pos.y + dist * Math.sin(elev);
      camera.position.set(
        state.pos.x + Math.sin(menuYaw) * horiz,
        camY,
        state.pos.z - Math.cos(menuYaw) * horiz,
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(state.pos.x, state.pos.y + 1.15, state.pos.z);
      const openCenter = portrait ? wpx * 0.5 : (wpx - panelW - 48) * 0.5;
      const dx = wpx * 0.5 - openCenter;
      const dy = portrait ? hpx * 0.28 : 0;
      camera.setViewOffset(wpx, hpx, dx, dy, wpx, hpx);
    } else if (state.camMode === 1) {
      desired.copy(state.pos).addScaledVector(forward, 4.65).addScaledVector(upV, 0.52);
      camera.position.copy(desired);
      camera.quaternion.copy(craft.quaternion);
      camera.up.copy(upV);
    } else if (state.camMode === 2) {
      // Keep a relative offset so forward speed cannot drag the camera behind the jet.
      camera.position.copy(state.pos).addScaledVector(right, 16).addScaledVector(upV, 3).addScaledVector(forward, 10);
      camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x,camera.position.z)+2);
      camera.up.set(0, 1, 0);
      camera.lookAt(state.pos);
    } else {
      chaseDir.lerp(forward, 1 - Math.exp(-(free ? 5 : 13)*dt)).normalize();
      // Recover immediately after an abrupt reversal or a respawn.
      if (chaseDir.dot(forward) < 0.65) chaseDir.copy(forward);
      camera.position.copy(state.pos).addScaledVector(chaseDir, -follow);
      camera.position.y += approach ? 7.45 : 8.5;
      camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x,camera.position.z)+3);
      camUp.set(0, 1, 0).lerp(upV, 0.32).normalize();
      camera.up.copy(camUp);
      camera.lookAt(tmp.copy(state.pos).addScaledVector(forward, approach ? 31 : 18));
    }

    instruments(state.camMode === 1 && state.mode !== "menu",camera,state.pitch,state.roll,state.yaw);
    sky.position.copy(camera.position);
    const w = root.clientWidth || 1;
    const h = root.clientHeight || 1;
    const pr = Math.min(window.devicePixelRatio || 1, fps < 40 ? 1 : 1.5);
    if (renderer.getPixelRatio() !== pr || canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) {
      renderer.setDrawingBufferSize(w, h, pr);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    oceanMat.uniforms.res.value.set(w * pr, h * pr);
    camera.updateMatrixWorld();
    ocean.position.x = Math.round(camera.position.x / 87.5) * 87.5;
    ocean.position.z = Math.round(camera.position.z / 87.5) * 87.5;

    if (reflectOcean) {
      reflCam.position.copy(camera.position);
      reflCam.position.y *= -1;
      const look = camera.position.clone().add(camera.getWorldDirection(tmp));
      look.y *= -1;
      reflCam.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      reflCam.up.set(-reflCam.up.x, reflCam.up.y, -reflCam.up.z);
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

    sunProj.copy(camera.position).addScaledVector(sunDir, 4000);
    sunProj.project(camera);
    sunUV.set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5);
    const sunOnScreen = sunProj.z < 1 && sunProj.x > -0.35 && sunProj.x < 0.35 && sunProj.y > -0.35 && sunProj.y < 0.55;
    const flareAmt = settings.lens && sunOnScreen ? 0.52 : 0;
    grade.resize(Math.max(2, Math.floor(w * pr)), Math.max(2, Math.floor(h * pr)));
    grade.present(renderer, scene, camera, {
      exposure: t.exposure,
      sunUV,
      sun: t.sun,
      glow: settings.glow,
      flare: flareAmt,
    });



    const mistAmt = settings.clouds && t.id !== "Day" ? cloudDensity(camera.position.x, camera.position.y, camera.position.z, time) : 0;
    const mistEl = root.querySelector<HTMLElement>("#mist");
    if (mistEl) mistEl.style.opacity = settings.clouds ? String(Math.min(0.65, mistAmt)) : "0";
    if (mistAmt > 0.4 && !free && state.mode !== "menu") state.roll += Math.sin(time * 17) * 0.9 * dt;
    audio.update(state.speed, burn, settings.muted || state.mode === "menu", state.boom, t.storm > 0, mistAmt);

    const knots = state.speed * 1.944;
    const set = (id: string, text: string) => {
      const el = root.querySelector(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    const spdEl = root.querySelector("#spd");
    const spdText = `${Math.round(knots)}<em>kt</em>`;
    if (spdEl && spdEl.innerHTML !== spdText) spdEl.innerHTML = spdText;
    set("#mach", (state.speed / (free ? 340 : 295)).toFixed(2));
    const agl = state.pos.y - Math.max(heightAt(state.pos.x, state.pos.z), 0);
    const mslFt = Math.round(state.pos.y * 3.28084);
    const aglFt = Math.round(agl * 3.28084);
    const altEl = root.querySelector("#alt");
    const altText = `${mslFt}<em>ft</em>`;
    if (altEl && altEl.innerHTML !== altText) altEl.innerHTML = altText;
    set("#g", `${aglFt} AGL`);
    const vs = Math.round(((state.pos.y - lastAltY) / Math.max(dt, 0.016)) * 196.85);
    lastAltY = state.pos.y;
    set("#vs", `${vs >= 0 ? "+" : ""}${vs}`);
    const extras = root.querySelector<HTMLElement>("#extras");
    if (extras) extras.hidden = state.mode === "free" && state.score < 1;
    set("#score", `${Math.floor(state.score)}`);
    set("#combo", `combo ${state.combo.toFixed(1)}`);
    const camNames = ["Chase", "Cockpit", "Profile"];
    set("#cam-label", camNames[state.camMode] ?? "Chase");
    if (state.mode !== "menu") {
      const place = biomeAt(state.pos.x, state.pos.z);
      const modeName = state.mode === "gates" ? "Gate run" : state.mode === "intercept" ? "Intercept" : "Free flight";
      set("#mode-label", `${modeName} · ${place}`);
    }
    if (state.mode !== "menu") paintHeading(state.yaw);
    const thr = free ? state.throttle : state.ab;
    set("#thr-pct", `${Math.round(thr * 100)}%`);
    const ab = root.querySelector<HTMLElement>("#ab");
    if (ab) ab.style.transform = `scaleX(${thr})`;
    const braking = pressed("KeyB") || pressed("ControlLeft") || pressed("ControlRight") || stick.brake;
    const brakeEl = root.querySelector<HTMLElement>("#brake-flag");
    if (brakeEl) brakeEl.hidden = !braking;
    banner.textContent = state.messageT > 0 ? state.message : "";
    banner.classList.toggle("show", state.messageT > 0);
    const fpsEl = root.querySelector("#fps");
    if (fpsEl) fpsEl.textContent = `${fps} FPS · ${chunks.count} chunks`;
    const phase = root.querySelector("#phase");
    if (phase) phase.textContent = state.onGround ? "GND" : "AIR";
    const gearEl = root.querySelector("#gear");
    if (gearEl) {
      const moving = free && state.extension > 0.02 && state.extension < 0.98;
      gearEl.textContent = moving ? (state.gear ? "GEAR EXTENDING" : "GEAR RETRACTING") : state.gear ? "GEAR DOWN" : "GEAR UP";
      gearEl.classList.toggle("warn", moving || (state.gear && !state.onGround && state.speed > 80));
      gearEl.classList.toggle("ok", !moving && !(state.gear && !state.onGround && state.speed > 80));
    }
    if (state.mode === "gates") {
      tmp.copy(gates[state.gate].position).sub(state.pos);
      const bearing = Math.atan2(tmp.x, -tmp.z) + state.yaw;
      const turn = Math.round(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(bearing), Math.cos(bearing))));
      const heading = Math.abs(turn) < 3 ? "Ahead" : `${turn < 0 ? "←" : "→"} ${Math.abs(turn)}°`;
      const height = Math.abs(tmp.y) < 5 ? "Level" : `${tmp.y > 0 ? "↑" : "↓"} ${Math.round(Math.abs(tmp.y))} m`;
      course.textContent = `Gate ${state.gate + 1}/${gates.length} · ${Math.round(tmp.length())} m · ${heading} · ${height}`;
    }
    drawRadar();
    if (state.score > best) saveBest();
  }

  const tape = root.querySelector<HTMLCanvasElement>("#hdg-tape")!;
  const tctx = tape.getContext("2d")!;
  const hdgEl = root.querySelector<HTMLElement>("#hdg")!;
  function paintHeading(yaw: number) {
    const hdg = THREE.MathUtils.euclideanModulo((-yaw * 180) / Math.PI, 360);
    hdgEl.textContent = String(Math.round(hdg)).padStart(3, "0");
    const w = tape.width;
    tctx.clearRect(0, 0, w, tape.height);
    const span = 70;
    const px = w / span;
    tctx.lineWidth = 1.5;
    tctx.font = "500 18px 'Barlow Condensed', sans-serif";
    tctx.textAlign = "center";
    tctx.textBaseline = "top";
    const cardinal: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
    for (let d = Math.floor((hdg - span / 2) / 5) * 5; d <= hdg + span / 2; d += 5) {
      const x = w / 2 + (d - hdg) * px;
      const mark = ((d % 360) + 360) % 360;
      const major = mark % 10 === 0;
      tctx.strokeStyle = major ? "#f3f7fc" : "rgba(243,247,252,0.4)";
      tctx.beginPath();
      tctx.moveTo(x, major ? 2 : 10);
      tctx.lineTo(x, major ? 16 : 14);
      tctx.stroke();
      if (mark % 30 === 0) {
        tctx.fillStyle = "#f3f7fc";
        tctx.fillText(cardinal[mark] ?? String(mark).padStart(3, "0"), x, 18);
      }
    }
    tctx.fillStyle = "#20b7e5";
    tctx.beginPath();
    tctx.moveTo(w / 2, 0);
    tctx.lineTo(w / 2 - 6, 10);
    tctx.lineTo(w / 2 + 6, 10);
    tctx.fill();
  }

  // Cache a north-up relief map and rotate it under the heading marker.
  const chart = document.createElement("canvas");
  chart.width = chart.height = 128;
  const chartCtx = chart.getContext("2d")!;
  let chartX = Infinity;
  let chartZ = Infinity;
  function drawRadar() {
    if (state.mode === "menu" || hud.classList.contains("hidden")) return;
    if (Math.max(Math.abs(chartX - state.pos.x), Math.abs(chartZ - state.pos.z)) > 260) {
      chartX = Math.round(state.pos.x / 240) * 240;
      chartZ = Math.round(state.pos.z / 240) * 240;
      const pixels = chartCtx.createImageData(128,128);
      for (let i = 0; i < 128 * 128; i++) {
        const h = heightAt(chartX + (i % 128 - 64) * 12, chartZ + ((i >> 7) - 64) * 12);
        if (h <= 0) continue;
        const shade = Math.min(95, h * 0.36);
        pixels.data.set([24 + shade, 78 + shade, 85 + shade, 195], i * 4);
      }
      chartCtx.putImageData(pixels,0,0);
      chartCtx.fillStyle = "#edf4e9";
      chartCtx.fillRect(64 + (runway.x - chartX - runway.width / 2) / 12,
        64 + (runway.z - chartZ - runway.length / 2) / 12, runway.width / 12, runway.length / 12);
    }
    const w = radar.width;
    const c = w / 2;
    rctx.clearRect(0, 0, w, w);
    rctx.strokeStyle = "rgba(61,220,255,0.45)";
    rctx.beginPath();
    rctx.arc(c, c, c - 4, 0, Math.PI * 2);
    rctx.stroke();
    const scale = w / 900;
    rctx.save();
    rctx.clip();
    rctx.translate(c,c);
    rctx.rotate(state.yaw);
    rctx.scale(scale,scale);
    rctx.drawImage(chart, chartX - state.pos.x - 768, chartZ - state.pos.z - 768, 1536, 1536);
    rctx.restore();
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
    if (state.mode !== "gates") for (const d of drones) if (d.alive) dot(d.obj.position.x, d.obj.position.z, "#e7eef4", 2.5);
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
    const elapsed = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, elapsed);
    last = now;
    fpsS += elapsed;
    fpsN++;
    if (fpsS >= 0.5) {
      fps = Math.round(fpsN / fpsS);
      fpsS = 0;
      fpsN = 0;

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

  // Production caches /assets for a year. Vite's content-hashed URLs keep
  // each deployment's model data paired with the code that animates it.
  let setupStage = "";
  let bootStep = 0;
  const bootSteps = 8;
  async function loadModel(url: string, label: string) {
    bootTo(label, bootStep / bootSteps);
    try {
      const model = await loader.loadAsync(url);
      bootStep += 1;
      bootTo(label, bootStep / bootSteps);
      return model;
    } catch (cause) {
      throw new Error(`Could not load the ${label} model.`, { cause });
    }
  }
  void (async () => {
    const [jetG, droneG, pineG, bridgeG, waterfront, neighborhood] = await Promise.all([
      loadModel(jetUrl, "Loading aircraft"),
      loadModel(droneUrl, "Loading aircraft"),
      loadModel(pineUrl, "Preparing terrain"),
      loadModel(bridgeUrl, "Generating environment"),
      loadModel(waterfrontUrl, "Generating environment"),
      loadModel(neighborhoodUrl, "Preparing terrain"),
      surfaces.ready,
    ]);
    if (!running) return;
    bootTo("Preparing flight systems", 0.78);
    setupStage = "aircraft";
    strip(jetG.scene);
    animateJet = rigMeridian(jetG.scene);
    removeTransfers = paintMeridian(jetG.scene);
    craft.add(jetG.scene);
    const fitted = new THREE.Box3();
    jetG.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const part = new THREE.Box3().setFromObject(o);
      const size = part.getSize(new THREE.Vector3());
      if (size.x > 24 || size.y > 12 || size.z > 24) return;
      fitted.union(part);
    });
    const size = fitted.isEmpty() ? new THREE.Vector3(14.5, 4, 14.5) : fitted.getSize(new THREE.Vector3());
    showcase = 14.6;
    tagEmissive(jetG.scene);

    setupStage = "drone fleet";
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
      obj.scale.setScalar(1.75);
      const rotors: THREE.Object3D[] = [];
      obj.traverse((o) => {
        if (o.name.startsWith("Rotor") && !o.name.endsWith("Arm")) rotors.push(o);
      });
      scene.add(obj);
      drones.push({ obj, rotors, cx: s.cx, cz: s.cz, r: s.r, ang: i, alive: true, hide: 0 });
    });

    setupStage = "landscape";
    chunks.setPine(pineG.scene);
    const housing = neighborhoodModels(neighborhood.scene);
    chunks.setHouses(housing);
    bootTo("Generating environment", 0.9);
    setupStage = "waterfront";
    buildCity(buildings, renderer, surfaces, waterfront.scene, housing);
    tagEmissive(buildings);
    registerStructure(buildings);
    setupStage = "bridge";
    strip(bridgeG.scene);
    bridgeG.scene.scale.setScalar(1);
    bridgeG.scene.position.set(280, 0, 268);
    tagEmissive(bridgeG.scene);
    scene.add(bridgeG.scene);
    registerStructure(bridgeG.scene);
    bootTo("Ready for departure", 1);
    intro.textContent = description;
    launchButtons.forEach((button) => { button.disabled = false; });
    boot.classList.add("hidden");
    applyTOD();
  })().catch((err) => {
    if (!running) return;
    bootStage.textContent = setupStage
      ? `Could not prepare the ${setupStage}.`
      : err instanceof Error ? err.message : "Could not load game assets.";
    bootRetry.classList.remove("hidden");
    bootRetry.addEventListener("click", () => window.location.reload());
    console.error(err);
  });

  requestAnimationFrame(frame);

  return () => {
    running = false;
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", clearControls);
    root.removeEventListener("pointermove", move);
    clearControls();
    scripted = null;
    clock.dispose();
    delete window.__controlsTest;
    audio.stop();
    traffic.dispose();
    removeTransfers?.();
    chunks.dispose();
    for (const map of Object.values(surfaces)) if (map instanceof THREE.Texture) map.dispose();
    sun.shadow.dispose();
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

  function update(speed: number, burn: boolean, muted: boolean, boom: number, storm = false, mist = 0) {
    if (!ctx || !turbine || !turbineGain || !noiseGain || !filter || !master) return;
    master.gain.value = muted ? 0 : 0.22;
    const mach = speed / 295;
    const muff = mist > 0.35 ? 0.55 : 1;
    turbine.frequency.setTargetAtTime((70 + mach * 140 + (burn ? 40 : 0)) * muff, ctx.currentTime, 0.05);
    filter.frequency.setTargetAtTime((burn ? 900 : 380 + mach * 220) * muff, ctx.currentTime, 0.08);
    turbineGain.gain.setTargetAtTime(muted ? 0 : (0.07 + mach * 0.07) * muff, ctx.currentTime, 0.05);
    noiseGain.gain.setTargetAtTime(muted ? 0 : (burn ? 0.16 : 0.035 + mach * 0.05) * (storm ? 1.4 : 1), ctx.currentTime, 0.05);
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
    update: (speed: number, burn: boolean, muted: boolean, boom: number, storm = false, mist = 0) => {
      update(speed, burn, muted, boom, storm, mist);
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
