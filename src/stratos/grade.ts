import * as THREE from "three";

const quadVS = `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function pass(frag: string, uniforms: Record<string, THREE.IUniform>) {
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: quadVS, fragmentShader: frag, depthTest: false, depthWrite: false });
  mat.toneMapped = false;
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  return { mat, scene };
}

export class Grade {
  private w = 0;
  private h = 0;
  private readonly sceneRT: THREE.WebGLRenderTarget;
  private readonly brightRT: THREE.WebGLRenderTarget;
  private readonly blurRT: THREE.WebGLRenderTarget;
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly bright: ReturnType<typeof pass>;
  private readonly blur: ReturnType<typeof pass>;
  private readonly comp: ReturnType<typeof pass>;

  constructor() {
    const hdr = { type: THREE.HalfFloatType, depthBuffer: false };
    this.sceneRT = new THREE.WebGLRenderTarget(2, 2, { ...hdr, depthBuffer: true });
    this.sceneRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.brightRT = new THREE.WebGLRenderTarget(2, 2, hdr);
    this.blurRT = new THREE.WebGLRenderTarget(2, 2, hdr);
    this.bright = pass(
      `uniform sampler2D tScene; uniform vec2 res;
       void main(){
         vec3 c = texture2D(tScene, gl_FragCoord.xy / res).rgb;
         float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
         gl_FragColor = vec4(c * smoothstep(1.15, 1.4, l), 1.0);
       }`,
      { tScene: { value: this.sceneRT.texture }, res: { value: new THREE.Vector2(1, 1) } },
    );
    this.blur = pass(
      `uniform sampler2D tMap; uniform vec2 dir; uniform vec2 res;
       void main(){
         vec2 uv = gl_FragCoord.xy / res;
         vec2 px = dir / res;
         vec3 c = texture2D(tMap, uv).rgb * 0.36;
         c += texture2D(tMap, uv + px).rgb * 0.24;
         c += texture2D(tMap, uv - px).rgb * 0.24;
         c += texture2D(tMap, uv + px * 2.0).rgb * 0.08;
         c += texture2D(tMap, uv - px * 2.0).rgb * 0.08;
         gl_FragColor = vec4(c, 1.0);
       }`,
      { tMap: { value: this.brightRT.texture }, dir: { value: new THREE.Vector2(1, 0) }, res: { value: new THREE.Vector2(1, 1) } },
    );
    this.comp = pass(
      `uniform sampler2D tScene; uniform sampler2D tBloom; uniform vec2 sunUV; uniform vec3 sunColor;
       uniform float exposure; uniform float glow; uniform float flare; uniform vec2 res;
       vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
       void main(){
         vec2 uv = gl_FragCoord.xy / res;
         vec3 hdr = texture2D(tScene, uv).rgb + texture2D(tBloom, uv).rgb * 0.22;
         vec2 toSun = sunUV - uv;
         float ray = 0.0; float illum = 1.0; vec2 p = uv; vec2 stepv = toSun / 12.0;
         for (int i = 0; i < 8; i++) {
           p += stepv;
           if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) break;
           float lum = dot(texture2D(tScene, p).rgb, vec3(0.2126, 0.7152, 0.0722));
           ray += smoothstep(1.1, 2.4, lum) * illum;
           illum *= 0.94;
         }
         vec2 sd = (uv - sunUV) * vec2(res.x / max(res.y, 1.0), 1.0);
         float facing = 1.0 - smoothstep(0.08, 0.55, length(sd));
         hdr += sunColor * (ray / 8.0) * 0.05 * glow * facing;
         float vignette = 1.0 - 0.27 * dot(uv - 0.5, uv - 0.5);
         vec3 col = aces(max(hdr,vec3(0.0)) * exposure * 0.75 * vignette);
         float streak = exp(-abs(sd.y) * 90.0) * exp(-sd.x * sd.x * 3.0) * flare;
         col += sunColor * streak * 0.18;
         gl_FragColor = vec4(col, 1.0);
         #include <colorspace_fragment>
       }`,
      {
        tScene: { value: this.sceneRT.texture },
        tBloom: { value: this.brightRT.texture },
        sunUV: { value: new THREE.Vector2(0.5, 0.5) },
        sunColor: { value: new THREE.Color("#fff3d8") },
        exposure: { value: 0.95 },
        glow: { value: 1 },
        flare: { value: 0 },
        res: { value: new THREE.Vector2(1, 1) },
      },
    );
  }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    const bw = Math.max(2, w >> 1);
    const bh = Math.max(2, h >> 1);
    this.sceneRT.setSize(w, h);
    this.brightRT.setSize(bw, bh);
    this.blurRT.setSize(bw, bh);
    (this.bright.mat.uniforms.res.value as THREE.Vector2).set(bw, bh);
    (this.blur.mat.uniforms.res.value as THREE.Vector2).set(bw, bh);
    (this.comp.mat.uniforms.res.value as THREE.Vector2).set(w, h);
  }

  present(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    opts: { exposure: number; sunUV: THREE.Vector2; sun: THREE.Color; glow: boolean; flare: number },
  ) {
    const prev = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(this.sceneRT);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(this.brightRT);
    renderer.clear();
    renderer.render(this.bright.scene, this.cam);
    (this.blur.mat.uniforms.tMap.value as THREE.Texture) = this.brightRT.texture;
    (this.blur.mat.uniforms.dir.value as THREE.Vector2).set(1, 0);
    renderer.setRenderTarget(this.blurRT);
    renderer.clear();
    renderer.render(this.blur.scene, this.cam);
    (this.blur.mat.uniforms.tMap.value as THREE.Texture) = this.blurRT.texture;
    (this.blur.mat.uniforms.dir.value as THREE.Vector2).set(0, 1);
    renderer.setRenderTarget(this.brightRT);
    renderer.clear();
    renderer.render(this.blur.scene, this.cam);
    this.comp.mat.uniforms.exposure.value = opts.exposure;
    this.comp.mat.uniforms.glow.value = opts.glow ? 1 : 0;
    this.comp.mat.uniforms.flare.value = opts.flare;
    (this.comp.mat.uniforms.sunUV.value as THREE.Vector2).copy(opts.sunUV);
    (this.comp.mat.uniforms.sunColor.value as THREE.Color).copy(opts.sun);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.comp.scene, this.cam);
    renderer.toneMapping = prev;
  }
}
