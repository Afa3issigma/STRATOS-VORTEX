import * as THREE from "three";

const quadVS = `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class Grade {
  private readonly sceneRT: THREE.WebGLRenderTarget;
  private readonly brightRT: THREE.WebGLRenderTarget;
  private readonly blurRT: THREE.WebGLRenderTarget;
  private readonly compScene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly brightMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compMat: THREE.ShaderMaterial;
  private readonly brightMesh: THREE.Mesh;
  private readonly blurMesh: THREE.Mesh;
  private readonly compMesh: THREE.Mesh;

  constructor(renderer: THREE.WebGLRenderer) {
    const opt = { type: THREE.HalfFloatType, depthBuffer: true, samples: 0 };
    this.sceneRT = new THREE.WebGLRenderTarget(8, 8, opt);
    this.sceneRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.brightRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.blurRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: this.sceneRT.texture }, res: { value: new THREE.Vector2(1, 1) } },
      vertexShader: quadVS,
      fragmentShader: `
        uniform sampler2D tScene;
        uniform vec2 res;
        void main(){
          vec3 c = texture2D(tScene, gl_FragCoord.xy / res).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float t = smoothstep(1.15, 1.4, l);
          gl_FragColor = vec4(c * t, 1.0);
        }`,
    });
    this.brightMat.toneMapped = false;
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tMap: { value: this.brightRT.texture },
        dir: { value: new THREE.Vector2(1, 0) },
        res: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: quadVS,
      fragmentShader: `
        uniform sampler2D tMap;
        uniform vec2 dir;
        uniform vec2 res;
        void main(){
          vec2 uv = gl_FragCoord.xy / res;
          vec2 px = dir / res;
          vec3 c = texture2D(tMap, uv).rgb * 0.36;
          c += texture2D(tMap, uv + px * 1.4).rgb * 0.22;
          c += texture2D(tMap, uv - px * 1.4).rgb * 0.22;
          c += texture2D(tMap, uv + px * 2.8).rgb * 0.1;
          c += texture2D(tMap, uv - px * 2.8).rgb * 0.1;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.blurMat.toneMapped = false;
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tBloom: { value: this.blurRT.texture },
        sunUV: { value: new THREE.Vector2(0.5, 0.5) },
        sunColor: { value: new THREE.Color("#fff3d8") },
        exposure: { value: 0.95 },
        glow: { value: 1 },
        flare: { value: 0 },
        res: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: quadVS,
      fragmentShader: `
        uniform sampler2D tScene;
        uniform sampler2D tBloom;
        uniform vec2 sunUV;
        uniform vec3 sunColor;
        uniform float exposure;
        uniform float glow;
        uniform float flare;
        uniform vec2 res;
        vec3 aces(vec3 x){
          return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
        }
        void main(){
          vec2 uv = gl_FragCoord.xy / res;
          vec3 hdr = texture2D(tScene, uv).rgb + texture2D(tBloom, uv).rgb * 0.26;
          vec2 toSun = sunUV - uv;
          float ray = 0.0;
          float illum = 1.0;
          vec2 p = uv;
          vec2 stepv = toSun / 12.0;
          for (int i = 0; i < 10; i++) {
            p += stepv;
            if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) break;
            float lum = dot(texture2D(tScene, p).rgb, vec3(0.2126, 0.7152, 0.0722));
            ray += smoothstep(0.85, 2.2, lum) * illum;
            illum *= 0.94;
          }
          vec2 sd = (uv - sunUV) * vec2(res.x / max(res.y, 1.0), 1.0);
          float facing = smoothstep(0.62, 0.05, length(sd));
          hdr += sunColor * (ray / 10.0) * 0.07 * glow * facing;
          vec3 col = aces(hdr * exposure);
          float streak = exp(-abs(sd.y) * 80.0) * exp(-sd.x * sd.x * 2.4) * flare;
          col += sunColor * streak * 0.22;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.compMat.toneMapped = false;
    this.brightMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.brightMat);
    this.blurMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blurMat);
    this.compMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compMat);
    this.compScene.add(this.compMesh);
    void renderer;
  }

  resize(w: number, h: number) {
    const bw = Math.max(2, w >> 1);
    const bh = Math.max(2, h >> 1);
    this.sceneRT.setSize(w, h);
    this.brightRT.setSize(bw, bh);
    this.blurRT.setSize(bw, bh);
    (this.compMat.uniforms.res.value as THREE.Vector2).set(w, h);
    (this.brightMat.uniforms.res.value as THREE.Vector2).set(bw, bh);
    (this.blurMat.uniforms.res.value as THREE.Vector2).set(bw, bh);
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
    this.compScene.remove(this.compMesh);
    this.compScene.add(this.brightMesh);
    renderer.clear();
    renderer.render(this.compScene, this.cam);
    renderer.setRenderTarget(this.blurRT);
    this.compScene.remove(this.brightMesh);
    this.compScene.add(this.blurMesh);
    (this.blurMat.uniforms.tMap.value as THREE.Texture) = this.brightRT.texture;
    (this.blurMat.uniforms.dir.value as THREE.Vector2).set(1, 0);
    renderer.clear();
    renderer.render(this.compScene, this.cam);
    renderer.setRenderTarget(this.brightRT);
    (this.blurMat.uniforms.tMap.value as THREE.Texture) = this.blurRT.texture;
    (this.blurMat.uniforms.dir.value as THREE.Vector2).set(0, 1);
    renderer.clear();
    renderer.render(this.compScene, this.cam);
    renderer.setRenderTarget(null);
    this.compScene.remove(this.blurMesh);
    this.compScene.add(this.compMesh);
    (this.compMat.uniforms.tBloom.value as THREE.Texture) = this.brightRT.texture;
    this.compMat.uniforms.exposure.value = opts.exposure;
    this.compMat.uniforms.glow.value = opts.glow ? 1 : 0;
    this.compMat.uniforms.flare.value = opts.flare;
    (this.compMat.uniforms.sunUV.value as THREE.Vector2).copy(opts.sunUV);
    (this.compMat.uniforms.sunColor.value as THREE.Color).copy(opts.sun);
    renderer.toneMapping = prev;
    renderer.render(this.compScene, this.cam);
  }
}
