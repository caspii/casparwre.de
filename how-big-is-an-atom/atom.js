import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// ---------- Real sizes, in metres ----------
const APPLE = 0.08, EARTH = 12742e3, FACTOR = EARTH / APPLE;
const big = real => real * FACTOR;                       // a real size, in the giant apple
const CELL = big(50e-6), MITO = big(1e-6), RIBO = big(25e-9);
const ANG = big(1e-10) * 100;                            // one angstrom, in cm
const R = { H: 1.2 * ANG, O: 1.52 * ANG, C: 1.7 * ANG }; // van der Waals radii (Bondi)

const $ = id => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const fadeLog = (a, b, x) => smooth(Math.log(a), Math.log(b), Math.log(x));
let seed = 11;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const between = (a, b) => a + (b - a) * rnd();
const logBetween = (a, b) => a * Math.pow(b / a, rnd());

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' }); }
catch (e) { window.showStill(); throw e; }
renderer.autoClear = false;
renderer.setClearColor(0x000000, 1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const FOV = 30, TAN = Math.tan(FOV / 2 * Math.PI / 180);
const cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 200);
const time = { value: 0 };

// Adds a soft glow to the edges of a shape, like light through a microscope.
function rim(mat, color, strength, power = 2.4, extra) {
  mat.onBeforeCompile = s => {
    s.uniforms.uRim = { value: new THREE.Color(color).multiplyScalar(strength) };
    s.fragmentShader = 'uniform vec3 uRim;\n' + s.fragmentShader.replace('#include <opaque_fragment>',
      `outgoingLight += uRim * pow(1. - abs(dot(normal, normalize(vViewPosition))), ${power.toFixed(2)});\n#include <opaque_fragment>`);
    if (extra) extra(s);
  };
  return mat;
}

// ---------- The apple: 1 unit wide, centred on the origin ----------
function appleMaps() {
  const w = 2048, h = 1024, c = document.createElement('canvas'), bc = document.createElement('canvas');
  c.width = bc.width = w; c.height = bc.height = h;
  const g = c.getContext('2d'), b = bc.getContext('2d');
  const base = g.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#b3a63a'); base.addColorStop(0.12, '#c98a35'); base.addColorStop(0.27, '#bb3226');
  base.addColorStop(0.72, '#a31c1a'); base.addColorStop(0.92, '#b04a28'); base.addColorStop(1, '#a8963c');
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  b.fillStyle = '#808080'; b.fillRect(0, 0, w, h);
  for (let i = 0; i < 2200; i++) {
    const x = rnd() * w, y = 50 + rnd() * 330, l = 100 + rnd() * 520;
    const s = g.createLinearGradient(0, y, 0, y + l), col = rnd() < 0.4 ? '236,160,74' : '104,8,14';
    s.addColorStop(0, `rgba(${col},0)`); s.addColorStop(0.3, `rgba(${col},${0.06 + rnd() * 0.15})`); s.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = s; g.fillRect(x, y, 1 + rnd() * 6, l);
  }
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * w, y = 100 + rnd() * 840, r = 0.7 + rnd() * rnd() * 2;
    g.fillStyle = `rgba(250,222,168,${0.3 + rnd() * 0.5})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    b.fillStyle = 'rgba(40,40,40,.6)'; b.beginPath(); b.arc(x, y, r * 1.3, 0, 7); b.fill();
  }
  const t = new THREE.CanvasTexture(c), bt = new THREE.CanvasTexture(bc);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = bt.anisotropy = 8; t.wrapS = bt.wrapS = THREE.RepeatWrapping;
  return [t, bt];
}
const [appleTex, appleBump] = appleMaps();
function appleSkin(grow = 0) {
  const pts = [];
  for (let i = 0; i <= 110; i++) {
    const a = Math.PI * (1 - i / 110), s = Math.sin(a), k = (1 - Math.cos(a)) / 2;
    const r = 0.5 * Math.pow(s, 0.98) * (1 - 0.15 * k * k);
    let y = 0.475 * Math.cos(a) * (1 - 0.05 * k);
    if (a < Math.PI / 2) y -= 0.21 * Math.exp(-((r / 0.17) ** 2)); else y += 0.1 * Math.exp(-((r / 0.11) ** 2));
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), y));
  }
  const w = Math.max(...pts.map(p => p.x)); for (const p of pts) p.x *= 0.5 / w;
  const g = new THREE.LatheGeometry(pts, 160);
  if (grow) { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * grow, p.getY(i) + n.getY(i) * grow, p.getZ(i) + n.getZ(i) * grow); }
  return g;
}
function makeApple(k = 1) {
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(appleSkin(), rim(new THREE.MeshPhysicalMaterial({
    map: appleTex, bumpMap: appleBump, bumpScale: 0.6, roughness: 0.36, clearcoat: 0.8, clearcoatRoughness: 0.16 }), '#ff7a52', 0.22 * k, 3)));
  const curve = new THREE.CatmullRomCurve3([[0, 0.22, 0], [0.005, 0.36, 0], [0.03, 0.47, 0.01], [0.075, 0.56, 0.02]].map(p => new THREE.Vector3(...p)));
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.013, 10), new THREE.MeshStandardMaterial({ color: '#5a3d26', roughness: 0.8 })));
  const lg = new THREE.PlaneGeometry(1, 1, 24, 10), lp = lg.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const u = lp.getX(i) + 0.5, v = lp.getY(i) * 2, half = 0.08 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.9);
    lp.setXYZ(i, u * 0.32, 0.08 * Math.sin(u * 2.6) - 0.03 * (1 - v * v) + 0.02 + 0.004 * Math.sin(u * 40 + Math.abs(v) * 6), v * half);
  }
  lg.computeVertexNormals();
  const leaf = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: '#4f8a2e', side: THREE.DoubleSide, roughness: 0.45 }));
  leaf.position.set(0.02, 0.43, 0.01); leaf.rotation.set(0.5, 0.35, 0.15); grp.add(leaf);
  return grp;
}
const APPLE_TURN = 0.5, RAISE = 0.07;

// ---------- Scene A: space ----------
const A = new THREE.Scene(); A.environment = env; A.environmentIntensity = 0.13;
const SUN = new THREE.Vector3(-3.4, 2.6, 3.4);
{ const s = new THREE.DirectionalLight('#fff1dc', 3.6); s.position.copy(SUN); A.add(s);
  const b = new THREE.DirectionalLight('#5b8cff', 0.35); b.position.set(4, 0.5, -3); A.add(b); }
const apple = makeApple(); A.add(apple);
const glowMat = (color, pow, k) => new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { c: { value: new THREE.Color(color) }, sun: { value: SUN.clone().normalize() }, a: { value: 1 } },
  vertexShader: 'varying vec3 n, v, w; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); w = normalize(mat3(modelMatrix) * normal); v = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
  fragmentShader: `varying vec3 n, v, w; uniform vec3 c, sun; uniform float a; void main(){ float e = clamp(-dot(n, v), 0., 1.); gl_FragColor = vec4(c * pow(e, ${pow.toFixed(1)}) * ${k.toFixed(1)} * (.18 + smoothstep(-.35, .8, dot(w, sun))) * a, 1.); }`,
});
const appleGlow = new THREE.Mesh(appleSkin(0.035), glowMat('#ffb59a', 2.6, 1.5)); A.add(appleGlow);
const earth = new THREE.Group(); A.add(earth);
const earthTex = new THREE.TextureLoader().load('earth.jpg', x => { renderer.initTexture(x); draw(); });
earthTex.colorSpace = THREE.SRGBColorSpace; earthTex.anisotropy = 8;
const globe = new THREE.Mesh(new THREE.SphereGeometry(0.5, 96, 64), rim(new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.62 }), '#4d9dff', 0.5, 3));
globe.material.color.setScalar(1.5); earth.add(globe);
const earthGlow = new THREE.Mesh(new THREE.SphereGeometry(0.535, 64, 48), glowMat('#5fa8ff', 2.6, 2.6)); earth.add(earthGlow);
const stars = (() => {
  const n = 2600, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n), k = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(60); v.toArray(p, i * 3);
    k.setHSL(rnd() < 0.7 ? 0.6 : 0.08, 0.5, 0.75).multiplyScalar(0.12 + Math.pow(rnd(), 7) * 2.6).toArray(c, i * 3); s[i] = 1 + Math.pow(rnd(), 6) * 2.2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: 1 }, px: { value: 1 } },
    vertexShader: 'attribute vec3 color; attribute float s; uniform float px; varying vec3 c; void main(){ c = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = s * px * 1.7; }',
    fragmentShader: 'varying vec3 c; uniform float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(c * smoothstep(.5, .1, d) * a, 1.); }' }));
})();
A.add(stars);

// ---------- Layer Q: the skin, the cells and the haze inside a cell ----------
const Q = new THREE.Scene(), qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const HAZE = [[4000, new THREE.Color(0.115, 0.012, 0.030)], [300, new THREE.Color(0.060, 0.012, 0.085)], [20, new THREE.Color(0.012, 0.022, 0.090)], [2, new THREE.Color(0.003, 0.026, 0.042)]];
const haze = new THREE.Color();
function hazeAt(V) {
  let i = 0; while (i < HAZE.length - 2 && V < HAZE[i + 1][0]) i++;
  return haze.lerpColors(HAZE[i][1], HAZE[i + 1][1], clamp(Math.log(V / HAZE[i][0]) / Math.log(HAZE[i + 1][0] / HAZE[i][0])));
}
const qm = new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false,
  uniforms: { uV: { value: 1 }, uAsp: { value: 1 }, uA: { value: 0 }, uCell: { value: CELL }, uHaze: { value: haze }, uIn: { value: 0 }, uDim: { value: 1 }, uT: time },
  vertexShader: 'varying vec2 u; void main(){ u = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    precision highp float; varying vec2 u;
    uniform float uV, uAsp, uA, uCell, uIn, uDim, uT; uniform vec3 uHaze;
    float h1(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    vec2 h2(vec2 p){ float n = h1(p); return vec2(n, h1(p + n + 7.1)); }
    float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
    vec3 nsd(vec2 p){                              // noise and its slope
      vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f), du = 6.*f*(1.-f);
      float a = h1(i), b = h1(i+vec2(1,0)), c = h1(i+vec2(0,1)), d = h1(i+vec2(1,1)), k = a - b - c + d;
      return vec3(a + (b-a)*u.x + (c-a)*u.y + k*u.x*u.y, du * vec2(b - a + k*u.y, c - a + k*u.x)); }
    vec3 zoomNoise(vec2 p){                        // detail keeps growing as the view shrinks
      float g = log2(uV), n = floor(g), fr = g - n, w = 0.; vec3 s = vec3(0.);
      for (int i = 0; i < 7; i++) {
        float e = float(i) + fr, z = exp2(e), k = sin(3.14159 * clamp(e / 7., 0., 1.)) * exp2(-e * .35);
        s += k * nsd(p * z + mod(n - float(i), 64.) * vec2(17.3, 9.1) + 40.) * vec3(1., z, z); w += k;
      }
      return s / w - vec3(.5, 0., 0.);
    }
    vec4 dots(vec2 q){                             // nearest point only
      vec2 b = floor(q), r = fract(q), id = vec2(0.); float d1 = 9.;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y), v = c + .5 + .62 * (h2(b + c + 50.) - .5) - r; float d = dot(v, v); if (d < d1) { d1 = d; id = b + c; } }
      return vec4(0., sqrt(d1), id);
    }
    // x: distance to the wall, y: distance to the centre, zw: which cell
    vec4 cells(vec2 q, out vec2 ctr){
      vec2 b = floor(q), r = fract(q), id = vec2(0.), mr = vec2(0.); float d1 = 9., e = 9.;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 c = vec2(x, y), o = (b + c == vec2(0.)) ? vec2(.5) : .5 + .62 * (h2(b + c + 50.) - .5);
        vec2 v = c + o - r; float d = dot(v, v); if (d < d1) { d1 = d; mr = v; id = b + c; }
      }
      for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
        if (abs(x) + abs(y) == 4) continue;
        vec2 c = vec2(x, y) + id - b, o = (b + c == vec2(0.)) ? vec2(.5) : .5 + .62 * (h2(b + c + 50.) - .5);
        vec2 v = c + o - r; if (dot(v - mr, v - mr) > .0001) e = min(e, dot(.5 * (mr + v), normalize(v - mr)));
      }
      ctr = mr; return vec4(e, sqrt(d1), id);
    }
    void main(){
      vec2 p = u * vec2(uAsp, 1.) * .5;             // the screen is 1 unit high
      vec3 col = vec3(0.), zn = zoomNoise(p); float s = zn.x;
      if (uIn < .999) {
        float f = uV / uCell, vis = 1. - smoothstep(22., 60., f);
        vec2 grad = zn.yz * .055;
        vec3 skin = mix(vec3(.30,.010,.010), vec3(.62,.060,.022), smoothstep(-.22, .26, s));
        float streak = .6 * ns(vec2(p.x * uV / 6.5e4 + s * 1.6 + 3., p.y * uV / 1.6e6 + 5.)) + .4 * ns(vec2(p.x * uV / 2.1e4 + s, p.y * uV / 7e5));
        skin = mix(skin, vec3(.72,.20,.045), smoothstep(.45, .85, streak) * .6 * smoothstep(2.5e5, 1.5e6, uV));
        // Pale pores in the skin
        vec4 pv = uV > 2e4 ? dots(p * uV / 3.1e5 + vec2(.13, .31)) : vec4(0., 9., 0., 0.);
        float pr = (.03 + .08 * h1(pv.zw + 9.)) * (1. + s * 1.5), pore = (1. - smoothstep(pr * .45, pr, pv.y)) * smoothstep(2e4, 1e5, uV) * step(.42, h1(pv.zw + 3.));
        skin = mix(skin, vec3(.80,.40,.17), pore * .75);
        vec3 glow = vec3(0.);
        if (vis > .001) {
          vec2 c, q = p * f + .5; vec4 v = cells(q, c);
          float k = h1(v.zw + 50.), dome = smoothstep(0., .34, v.x);
          vec2 dn = (length(c) > .001 ? normalize(c) : vec2(0.)) * (1. - dome) * 1.5;      // rounded edges
          grad = mix(grad, grad * .32 - dn, vis);
          vec3 jelly = mix(vec3(.26,.004,.016), vec3(.80,.055,.020), .25 + .5 * k) * (.55 + .75 * dome + s * .9);
          float wall = 1. - smoothstep(.010, .055, v.x);
          vec2 nc = c + (h2(v.zw + 20.) - .5) * .34 + (v.zw == vec2(0.) ? vec2(.24, .16) : vec2(0.));
          float nr = length(nc), nu = 1. - smoothstep(.095, .115, nr);       // the nucleus
          nu *= 1. - smoothstep(8., 20., f);
          float ball = sqrt(max(0., 1. - nr * nr / .0121));
          grad = mix(grad, nc / .11 * -.9 + grad * .3, nu * vis);
          jelly = mix(jelly, mix(vec3(.10,.004,.045), vec3(.30,.03,.17), ball) * (1. + s * 2.), nu * .9);
          glow = vec3(1.5,.50,.13) * wall * (.5 + .12 * sin(uT * 1.3 + k * 6.)) * vis;
          skin = mix(skin, jelly, vis);
        }
        vec3 n = normalize(vec3(-grad, 1.)), l = normalize(vec3(-.55, .5, .62)), h = normalize(l + vec3(0.,0.,1.));
        float spec = pow(max(dot(n, h), 0.), 48.);
        col = skin * (.22 + 1.45 * max(dot(n, l), 0.)) + vec3(1.,.82,.68) * spec * mix(.10, .5, vis) + glow;
      }
      float r2 = dot(p, p);
      vec3 inside = uHaze * (1. + s * 2.6) * (.55 + 1.5 * exp(-r2 * 5.));
      col = mix(col, inside, uIn) * uDim;
      gl_FragColor = vec4(max(col, 0.), uA);
    }`,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), qm); quad.frustumCulled = false; Q.add(quad);

// ---------- Scene B: inside the cell. Units are metres in the giant apple ----------
const B = new THREE.Scene(); B.environment = env; B.environmentIntensity = 0.28; B.fog = new THREE.Fog(haze, 1, 3);
{ const k = new THREE.DirectionalLight('#ffe2c4', 2.4); k.position.set(-3, 4, 4); B.add(k);
  const b = new THREE.DirectionalLight('#6f8dff', 1.6); b.position.set(4, -2, 1); B.add(b); }
const world = new THREE.Group(); B.add(world);
function lumpy(detail, amp, freq, squash = 1) {
  const g = new THREE.IcosahedronGeometry(0.5, detail), p = g.attributes.position, v = new THREE.Vector3(), o = rnd() * 50;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = Math.sin(v.x * freq + o) * Math.sin(v.y * freq * 1.1 + o * 2) * Math.sin(v.z * freq * 0.9 + o * 3) + 0.5 * Math.sin(v.x * freq * 2.1 + v.y * 5 + o) * Math.sin(v.z * freq * 2.3 + o);
    v.multiplyScalar(0.5 * (1 + amp * n)); p.setXYZ(i, v.x, v.y * squash, v.z);
  }
  // Shared corners need shared normals for a smooth surface.
  g.computeVertexNormals(); const N = g.attributes.normal, m = new Map();
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(x => x.toFixed(4)).join(); if (!m.has(k)) m.set(k, new THREE.Vector3()); m.get(k).add(v.fromBufferAttribute(N, i)); }
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(x => x.toFixed(4)).join(); v.copy(m.get(k)).normalize(); N.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const mitoParts = (() => {
  // Cut open, so the folds inside are visible. 1 unit wide, 2 units long.
  const prof = (r, l) => { const a = []; for (let i = 0; i <= 40; i++) { const t = -1 + 2 * i / 40, y = t * l; const c = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 3.4)), 0.5); a.push(new THREE.Vector2(Math.max(0.001, r * c * (1 + 0.03 * Math.sin(y * 9))), y)); } return a; };
  const cut = 1.32 * Math.PI, turn = g => g.rotateY(-cut / 2 + Math.PI);
  const shell = turn(new THREE.LatheGeometry(prof(0.5, 1), 64, 0, cut)), inner = turn(new THREE.LatheGeometry(prof(0.445, 0.95), 64, 0, cut));
  const folds = [];
  for (let i = 0; i < 9; i++) {
    const y = -0.76 + i * 0.19, k = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(y / 0.95), 3.4))) * 0.44;
    const g = new THREE.SphereGeometry(1, 40, 20); const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) { const x = p.getX(j), z = p.getZ(j); p.setXYZ(j, x * k * 0.93 + (i % 2 ? 0.035 : -0.035), y + p.getY(j) * 0.042 + 0.035 * Math.sin(x * 4 + i) + 0.02 * Math.sin(z * 6 + i * 2), z * k * 0.86 - 0.04); }
    g.computeVertexNormals(); folds.push(g);
  }
  return { shell, inner, folds,
    mShell: rim(new THREE.MeshPhysicalMaterial({ color: '#e2542f', roughness: 0.42, clearcoat: 0.5, side: THREE.DoubleSide }), '#ff9a5c', 0.8),
    mInner: rim(new THREE.MeshStandardMaterial({ color: '#8c1f2c', roughness: 0.5, side: THREE.DoubleSide }), '#ff5a4a', 0.4),
    mFold: rim(new THREE.MeshPhysicalMaterial({ color: '#ffb04d', roughness: 0.35, clearcoat: 0.4 }), '#ffd08a', 0.9) };
})();
function mitochondrion() {
  const g = new THREE.Group(), m = mitoParts;
  g.add(new THREE.Mesh(m.shell, m.mShell), new THREE.Mesh(m.inner, m.mInner)); for (const f of m.folds) g.add(new THREE.Mesh(f, m.mFold));
  return g;
}
const mito = mitochondrion(); mito.scale.setScalar(MITO); world.add(mito);
for (let i = 0; i < 15; i++) {
  const m = mitochondrion(), r = logBetween(700, 5200), a = rnd() * 6.283;
  m.position.set(Math.cos(a) * r, Math.sin(a) * r, -between(0.1, 1.1) * r); m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); m.scale.setScalar(MITO * between(0.7, 1.1)); world.add(m);
}
const big1 = lumpy(14, 0.12, 6), small1 = lumpy(12, 0.12, 6.5, 0.72);
const mBig = rim(new THREE.MeshPhysicalMaterial({ color: '#7d5cff', roughness: 0.42, clearcoat: 0.4 }), '#b7a4ff', 0.9);
const mSmall = rim(new THREE.MeshPhysicalMaterial({ color: '#28c3c9', roughness: 0.42, clearcoat: 0.4 }), '#8ff5ff', 0.8);
const ribo = new THREE.Group();
{ const a = new THREE.Mesh(big1, mBig), b = new THREE.Mesh(small1, mSmall); a.scale.setScalar(0.74); a.position.y = -0.14; b.scale.set(0.66, 0.6, 0.62); b.position.y = 0.3; ribo.add(a, b);
  const pts = []; for (let i = 0; i <= 40; i++) pts.push(new THREE.Vector3((i / 40 - 0.5) * 3.4, 0.12 + 0.07 * Math.sin(i * 0.8), 0.18 + 0.09 * Math.cos(i * 0.6)));
  ribo.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.03, 8), rim(new THREE.MeshStandardMaterial({ color: '#ffc861', roughness: 0.4 }), '#ffe0a0', 0.8))); }
ribo.scale.setScalar(RIBO); world.add(ribo);
const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), eul = new THREE.Euler();
// Fill the space with things of one kind. They are spread evenly over the zoom, not over the space.
function scatter(geo, mat, n, sMin, sMax, rMin, rMax, cols) {
  const im = new THREE.InstancedMesh(geo, mat, n), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = logBetween(sMin, sMax), r = Math.max(logBetween(rMin, rMax), s * 2.2), a = rnd() * 6.283;
    quat.setFromEuler(eul.set(rnd() * 6, rnd() * 6, rnd() * 6));
    m4.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -between(-0.1, 1.5) * r), quat, new THREE.Vector3(s, s, s)); im.setMatrixAt(i, m4);
    if (cols) im.setColorAt(i, c.set(cols[Math.floor(rnd() * cols.length)]));
  }
  im.frustumCulled = false; world.add(im); return im;
}
scatter(new THREE.SphereGeometry(0.5, 32, 20), rim(new THREE.MeshPhysicalMaterial({ color: '#5a1430', roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.62 }), '#ff8fa8', 1.1, 2), 110, 16, 70, 60, 4200);
scatter(big1, mBig, 90, RIBO * 0.7, RIBO * 0.8, 10, 500);
scatter(lumpy(8, 0.2, 4.6), rim(new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.4 }), '#9fc8ff', 0.5), 340, 0.6, 1.5, 1.5, 90, ['#1f8fb0', '#d9577a', '#e8a33d', '#4d6be0', '#2fb58a']);
const motes = (() => {
  const n = 1500, p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) { const r = logBetween(0.8, 9000), a = rnd() * 6.283; p.set([Math.cos(a) * r, Math.sin(a) * r, -between(0, 2) * r], i * 3); s[i] = between(1, 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
  const pt = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: 1 }, px: { value: 1 } },
    vertexShader: 'attribute float s; uniform float px; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = s * px * 1.5; }',
    fragmentShader: 'uniform float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1.,.8,.7) * smoothstep(.5, 0., d) * .35 * a, 1.); }' }));
  pt.frustumCulled = false; world.add(pt); return pt;
})();

// ---------- Scene C: the atoms, in centimetres ----------
const C = new THREE.Scene(); C.environment = env; C.environmentIntensity = 0.16;
const FOGC = new THREE.Color(0.003, 0.026, 0.042); C.fog = new THREE.Fog(FOGC, 60, 160);
const sunC = new THREE.DirectionalLight('#ffe9d2', 1.75); sunC.position.set(-34, 40, 30); C.add(sunC);
const backC = new THREE.DirectionalLight('#3fb6ff', 0.9); backC.position.set(30, 14, -40); C.add(backC);
sunC.castShadow = true; Object.assign(sunC.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 140 });
sunC.shadow.mapSize.set(2048, 2048); sunC.shadow.bias = -0.0008; sunC.shadow.normalBias = 0.06; sunC.shadow.radius = 5;
const small = makeApple(1.2); small.scale.setScalar(8); small.traverse(m => { if (m.isMesh) m.castShadow = true; }); C.add(small);

const atoms = { H: [], O: [], C: [] }, HIT = { value: -1 }, DIM = { value: 1 };
const FEAT = { C: new THREE.Vector3(-9.6, 0.4, 5.2), O: new THREE.Vector3(8.6, 1.2, 4.6) }, REST = R.O + 2.7;
const dir = () => new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
const bend = (a, angle) => a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(dir().cross(a).normalize(), Math.sin(angle));
function molecule(kind, p, dirs, bond) { atoms[kind].push([p, p]); for (const d of dirs) atoms.H.push([p.clone().addScaledVector(d, bond * ANG), p]); }
{
  const D = 5.5, N = 19;
  for (let l = 0; l < 2; l++) for (let j = -N - 3; j <= N + 3; j++) for (let i = -N; i <= N; i++) {
    const p = new THREE.Vector3((i + (j & 1) / 2 + l * 0.5) * D, -l * 4.3, (j + l * 0.33) * D * 0.866);
    if (Math.hypot(p.x, p.z) > D * N) continue;
    p.x += (rnd() - 0.5) * 1.1; p.z += (rnd() - 0.5) * 1.1; p.y += (rnd() - 0.5) * 1.3;
    if (!l && (p.distanceTo(FEAT.C) < 4.6 || p.distanceTo(FEAT.O) < 5.4)) continue;
    const a = dir();
    if (rnd() < 0.14) molecule('C', p, [a, bend(a, 1.91)], 1.09); else molecule('O', p, [a, bend(a, 1.824)], 0.96);
  }
  molecule('C', FEAT.C, [], 1);
  const a = new THREE.Vector3(0.95, 0.3, 0.1).normalize();
  molecule('O', FEAT.O, [a, new THREE.Vector3(-0.25, 0.3, -0.92).normalize()], 0.96);
  FEAT.H = FEAT.O.clone().addScaledVector(a, 0.96 * ANG + 0.45 * R.H);
}
const LOOK = { H: ['#e9e0d2', 0.34, '#9fd8ff', 0.12], O: ['#0a78c2', 0.24, '#5fd0ff', 0.3], C: ['#1d232c', 0.28, '#7fa8c8', 0.22] };
for (const k of ['H', 'O', 'C']) {
  const [col, rough, rc, rs] = LOOK[k];
  const mat = rim(new THREE.MeshPhysicalMaterial({ color: col, roughness: rough, clearcoat: 0.6, clearcoatRoughness: 0.2 }), rc, rs, 2.8, s => {
    Object.assign(s.uniforms, { uT: time, uHit: HIT, uDim: DIM });
    // Molecules tremble. When the apple lands, a wave runs through them.
    s.vertexShader = 'attribute vec3 mol; uniform float uT, uHit; varying float vR;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float rr = length(mol.xz); vR = rr;
      transformed += .10 * vec3(sin(uT * 7. + mol.z * 3.), sin(uT * 8.3 + mol.x * 3.), cos(uT * 6.1 + mol.x * 2.));
      if (uHit > 0.) { float w = uHit * 46. - rr; transformed.y += 2.1 * exp(-w * w * .012) * exp(-uHit * 1.5) * smoothstep(0., 5., rr) - .9 * exp(-rr * rr * .05) * exp(-uHit * 5.); }`);
    s.fragmentShader = 'uniform float uDim; varying float vR;\n' + s.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.rgb = mix(fogColor, gl_FragColor.rgb, (1. - smoothstep(44., 96., vR)) * uDim);');
  });
  for (const near of [true, false]) {        // near atoms are smoother
    const list = atoms[k].filter(x => (Math.hypot(x[0].x, x[0].z) < 24) === near), g = new THREE.SphereGeometry(R[k], near ? 24 : 10, near ? 16 : 7);
    g.setAttribute('mol', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(x => x[1].toArray())), 3));
    const im = new THREE.InstancedMesh(g, mat, list.length); im.castShadow = near; im.receiveShadow = true; im.frustumCulled = false;
    list.forEach(([p], i) => im.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z))); C.add(im);
  }
}

// ---------- Labels ----------
const tags = $('tags');
function tag(html, cls = '') { const d = document.createElement('div'); d.className = 'tag ' + cls; d.innerHTML = html; tags.append(d); return d; }
const cm = r => (r * 2).toFixed(1) + ' cm';
const tMito = tag('Mitochondrion<small>320 m long</small>', 'pill'), tRibo = tag('Ribosome<small>4 m wide</small>', 'pill');
const ATAGS = [
  { p: FEAT.C, r: R.C, dx: -1.3, dy: 1.7, el: tag(`Carbon atom<small>${cm(R.C)}</small>`, 'pill') },
  { p: FEAT.O, r: R.O, dx: 0.1, dy: 2, el: tag(`Oxygen atom<small>${cm(R.O)}</small>`, 'pill') },
  { p: FEAT.H, r: R.H, dx: 2.6, dy: -1.6, el: tag(`Hydrogen atom<small>${cm(R.H)}</small>`, 'pill') },
];
const SVG = n => document.createElementNS('http://www.w3.org/2000/svg', n), lines = SVG('svg'); lines.id = 'lines'; tags.before(lines);
for (const o of ATAGS) { o.line = SVG('path'); o.dot = SVG('circle'); o.dot.setAttribute('r', 4); lines.append(o.line, o.dot); }
const tSmall = tag('Normal apple<small>8 cm</small>', 'pill');

// ---------- Picture finish: bloom, macro blur, film colours ----------
class ScenePass extends Pass {
  constructor() { super(); this.needsSwap = false; this.jobs = []; }
  render(r, w, read) { r.setRenderTarget(read); r.clear(); for (const [s, c] of this.jobs) { r.clearDepth(); r.render(s, c); } }
}
const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target), scenes = new ScenePass();
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.65, 0.82);
const finish = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uFocus: { value: 0.55 }, uAsp: { value: 1 }, uExp: { value: 1 }, uT: time },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    varying vec2 v; uniform sampler2D tDiffuse; uniform float uBlur, uFocus, uAsp, uExp, uT;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main(){
      vec3 c = texture2D(tDiffuse, v).rgb; float b = uBlur * smoothstep(.17, .55, abs(v.y - uFocus));
      if (b > .0004) { float w = 1.; for (int i = 1; i < 18; i++) { float k = float(i), a = k * 2.39996, r = sqrt(k / 17.) * b; c += texture2D(tDiffuse, v + r * vec2(cos(a) / uAsp, sin(a))).rgb; w += 1.; } c /= w; }
      vec2 q = v - .5; c *= uExp * (1. - .75 * dot(q, q));
      c = aces(c * .92); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + fract(uT) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .022;
      gl_FragColor = vec4(c, 1.);
    }`,
});
composer.addPass(scenes); composer.addPass(bloom); composer.addPass(finish);

// ---------- The flight: [time in seconds, view height in metres] ----------
let W = 1, H = 1, asp = 1, tall = false, maxRatio = 1.5, slow = 0, keys = [], slopes = [], V0 = 1, V1 = 1, VLOOP = 1, unit0 = 1;
const T = { dive: 4.6, atoms: 27.5, drop: 27.7, land: 28.6, loop: 35, end: 38.5 };
function plan() {
  tall = asp < 1; unit0 = tall ? Math.max(3.3, 1.5 / asp) : Math.max(1.85, 2.75 / asp);
  V0 = unit0 * EARTH; V1 = Math.max(0.33, 0.3 / asp); VLOOP = unit0 * APPLE;
  const k = tall ? 1.55 : 1;
  keys = [[0, V0], [T.dive, V0 * 0.93], [7.6, 1.7e6], [10, 1.5e5], [12.4, 2.3e4 * k], [14.6, 7200 * k], [16.6, 1500 * k], [18.6, 640 * k], [20.4, 70 * k], [21.8, 16 * k], [23.8, 7.2 * k], [25.4, 1.35], [T.atoms, V1], [99, V1]].map(([t, v]) => [t, Math.log(v)]);
  // Smooth curve through all points that never turns back.
  const n = keys.length, d = []; for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  slopes = keys.map((_, i) => i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  // Things to look at sit beside the flight path.
  const at = (o, a, r, z) => o.position.set(Math.cos(a) * r, Math.sin(a) * r, z * r);
  if (tall) { at(mito, 1.35, 330, -0.1); at(ribo, -1.75, 3.6, -0.1); } else { at(mito, 0.16, 400, -0.1); at(ribo, 3.0, 4.6, -0.1); }
}
function viewAt(t) {
  let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, x = clamp((t - t0) / h), x2 = x * x, x3 = x2 * x;
  return Math.exp((2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * h * slopes[i] + (3 * x2 - 2 * x3) * b + (x3 - x2) * h * slopes[i + 1]);
}
function resize() {
  W = $('screen').clientWidth; H = $('screen').clientHeight; asp = W / H;
  const pr = Math.min(window.devicePixelRatio || 1, maxRatio);
  renderer.setPixelRatio(pr); renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H);
  bloom.setSize(W * pr / 2, H * pr / 2);
  cam.aspect = asp; cam.updateProjectionMatrix(); qm.uniforms.uAsp.value = finish.uniforms.uAsp.value = asp;
  stars.material.uniforms.px.value = motes.material.uniforms.px.value = pr; plan();
}
const v3 = new THREE.Vector3(), look = new THREE.Vector3();
const toScreen = p => { v3.copy(p).project(cam); return [(v3.x * 0.5 + 0.5) * W, (0.5 - v3.y * 0.5) * H]; };
function show(el, x, y, a) {
  el.style.opacity = a.toFixed(3); if (a < 0.01) return;
  const w = el.offsetWidth / 2; el.style.transform = `translate(${clamp(x, w + 8, W - w - 8).toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
}

// ---------- Text ----------
const round2 = x => { const e = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / e) * e; };
function len(m) {
  if (m >= 995) { const k = round2(m) / 1000; return (k < 10 ? +k.toFixed(1) : Math.round(k).toLocaleString('en-US')) + ' km'; }
  if (m >= 0.995) return +round2(m).toFixed(1) + ' m';
  if (m >= 0.00995) return Math.round(m * 100) + ' cm';
  if (m >= 1e-6) { const x = round2(m * 1000); return +x.toFixed(x < 0.01 ? 4 : x < 0.1 ? 3 : 2) + ' mm'; }
  return +round2(m * 1e9).toFixed(1) + ' nm';
}
// [view height at which the text appears, text, small text]
const CAPS = [
  [1e12, 'Imagine an apple as big as the Earth.', 'How big would its atoms be?'],
  [9e6, 'Dive into its skin.', ''],
  [6.5e4, 'One skin cell is 8 km wide.', 'Almost as wide as Mount Everest is tall.'],
  [6500, 'Now go inside the cell.', ''],
  [1500, 'This is one of the cell’s power plants.', 'It is as long as the Eiffel Tower is tall.'],
  [150, 'Deeper.', ''],
  [26, 'This machine builds proteins.', 'It is about as big as a car.'],
  [1.7, 'And here are the atoms.', ''],
];
const LAST = ['Each atom is about as big as a normal apple.', 'To be exact: about half as wide.'], LOOP = ['Now imagine this apple as big as the Earth…', ''];
let shown = '';
const put = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

// ---------- One frame: everything follows from the time t ----------
let t = 0, clock = 0, shadowKey = '', ready = false;
function draw() {
  if (!keys.length) return;
  const V = viewAt(t), k = tall ? 1.55 : 1, jobs = scenes.jobs = [], end = smooth(T.loop, T.end - 0.25, t);
  time.value = clock % 600;
  for (const e of tags.children) e.style.opacity = 0; lines.style.opacity = 0;
  let blur = 0;
  hazeAt(V);
  const inside = 1 - fadeLog(1300 * (tall ? 1.5 : 1), 6200 * (tall ? 1.5 : 1), V);

  if (V > 7e5) {                                    // space
    const u = V / EARTH, d = u / (2 * TAN), far = clamp(u / unit0), both = smooth(0.7, 2.7, t) * smooth(0.25, 0.85, far);
    look.set(tall ? 0 : 0.62 * both, tall ? -0.62 * both : -RAISE * far, 0.5 * (1 - far));
    const el = 0.26 * Math.sqrt(far);
    cam.near = Math.max(0.01, d * 0.05); cam.far = 200; cam.position.set(0, Math.sin(el) * d, Math.cos(el) * d).add(look); cam.up.set(0, 1, 0); cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    apple.rotation.y = APPLE_TURN + t * 0.07; appleGlow.rotation.y = apple.rotation.y;
    const come = 1 - Math.pow(1 - clamp((t - 0.5) / 2.3), 3), off = (1 - come) * 3;
    earth.position.set(tall ? off * 0.7 : 1.24 + off, tall ? -1.22 : 0.0, 0); earth.visible = come > 0;
    globe.rotation.set(0.35, -1.95 + t * 0.09, 0);
    stars.material.uniforms.a.value = smooth(0, 1.4, t); stars.rotation.y = t * 0.004;
    jobs.push([A, cam]);
  }
  if (V < 3.6e6) {
    const u = qm.uniforms; u.uV.value = V; u.uA.value = 1 - fadeLog(9e5, 3.4e6, V); u.uIn.value = inside; u.uDim.value = 1 - end;
    jobs.push([Q, qcam]);
  }
  if (inside > 0.02 && V > 1.1) {                   // inside the cell
    const d = 1 / (2 * TAN); cam.near = 0.15; cam.far = 14; cam.position.set(0, 0, d); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    world.scale.setScalar(1 / V); world.rotation.z = 0.05 * Math.sin(clock * 0.3);
    const a = inside * fadeLog(1.2, 2.6, V);
    B.fog.color.copy(haze); B.fog.near = mix(-1, d * 0.96, a); B.fog.far = mix(d * 0.6, d + 1.9, a);
    motes.material.uniforms.a.value = a;
    mito.rotation.set(0.35 + 0.1 * Math.sin(clock * 0.5), 0.25 + 0.15 * Math.sin(clock * 0.4), tall ? 1.25 : 0.55);
    ribo.rotation.set(0.25, clock * 0.25, 0.3 + 0.1 * Math.sin(clock * 0.7));
    world.updateMatrixWorld();
    const note = (el, o, size, half) => {
      const s = size / V, [x, y] = toScreen(o.getWorldPosition(new THREE.Vector3()));
      show(el, x, y + half * s * H + 24 * Math.sign(half), smooth(0.09, 0.15, s) * (1 - smooth(0.42, 0.62, s)) * a);
    };
    note(tMito, mito, MITO, 0.85); note(tRibo, ribo, RIBO, tall ? -0.62 : 0.62);
    jobs.push([B, cam]);
  }
  if (V < 2.6) {                                    // atoms
    const near = clamp(Math.log(2.6 / V) / Math.log(2.6 / V1)), n2 = near * near * (3 - 2 * near);
    const VV = V * Math.pow(VLOOP / V1, end) * mix(1, 0.93, smooth(T.land, T.loop, t) * (1 - end)), dist = VV * 100 / (2 * TAN);
    const el = mix(mix(1.35, 0.46, n2), 0.26, end), az = (mix(-0.9, 0, n2) + smooth(T.land, T.loop, t) * 0.28) * (1 - end);
    look.set(0, mix(2.6 * n2 + (tall ? 1 : 0), REST - (tall ? 0 : RAISE * 8), end), mix(1.6 * n2, 1.5, end));
    cam.near = dist * 0.08; cam.far = dist * 4 + 60; cam.up.set(0, 1, 0);
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(look); cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    C.fog.near = dist * 1.0; C.fog.far = dist + 105;
    DIM.value = (1 - fadeLog(1.25, 2.5, V)) * (1 - smooth(0, 0.8, end)); C.fog.color.copy(FOGC).multiplyScalar(1 - smooth(0, 0.8, end));
    const f = clamp((t - T.drop) / (T.land - T.drop)), after = t - T.land, b = clamp(after / 0.5);
    HIT.value = after > 0 && after < 4 ? after : -1;
    small.visible = t > T.drop; small.position.set(0, REST + 30 * (1 - f * f) + (b > 0 && b < 1 ? 7 * b * (1 - b) : 0), 1.5);
    small.rotation.set(mix((1 - f) * 0.7, 0, f), mix(APPLE_TURN + 0.5 * (1 - f), APPLE_TURN, f), (1 - f) * -0.5);
    const key = small.visible + small.position.y.toFixed(3); if (key !== shadowKey) { shadowKey = key; renderer.shadowMap.needsUpdate = true; }
    const la = smooth(T.land + 0.9, T.land + 1.6, t) * (1 - smooth(T.loop - 0.6, T.loop, t));
    lines.style.opacity = la;
    if (la > 0) {
      for (const o of ATAGS) {
        const [x, y] = toScreen(o.p), s = o.r / (VV * 100) * H, x2 = x + o.dx * s, y2 = y + o.dy * s, w = o.el.offsetWidth / 2;
        o.dot.setAttribute('cx', x); o.dot.setAttribute('cy', y); o.line.setAttribute('d', `M${x} ${y}L${clamp(x2, w + 8, W - w - 8)} ${y2}`); show(o.el, x2, y2, la);
      }
      const [x, y] = toScreen(new THREE.Vector3(0, small.position.y + 5, 1.5)); show(tSmall, x, y - 26, la);
    }
    blur = 0.02 * n2 * (1 - end); finish.uniforms.uFocus.value = mix(0.5, 0.52, n2);
    jobs.push([C, cam]);
  }
  finish.uniforms.uBlur.value = blur; bloom.strength = V < 2.6 ? 0.16 : V > 7e5 ? 0.3 : 0.42;
  composer.render();

  const real = V * Math.pow(VLOOP / V1, end);
  put('mag', len(real)); put('size', `In a real apple: ${len(real / FACTOR)}`);
  let c = CAPS[0]; for (const x of CAPS) if (V < x[0] * (x[0] < 7000 ? k : 1)) c = x;
  let c1 = c[1], c2 = c[2]; if (t > T.land + 0.2) [c1, c2] = LAST; if (t > T.loop) [c1, c2] = LOOP;
  if (shown !== c1) { shown = c1; const e = $('cap'); e.innerHTML = c1 + (c2 ? `<small>${c2}</small>` : ''); if (ready) { e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); } }
  $('seek').value = Math.round(t / T.end * 1000);
}

// ---------- Controls ----------
let running = true, last = 0, visible = true;
function setRunning(on) { running = on; $('pause').textContent = on ? 'Pause' : 'Play'; }
$('pause').addEventListener('click', () => setRunning(!running));
$('again').addEventListener('click', () => { t = 0; setRunning(true); });
$('seek').addEventListener('input', e => { t = Math.min(e.target.value / 1000 * T.end, T.end - 0.01); setRunning(false); draw(); });
window.addEventListener('resize', () => { resize(); draw(); });
new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe($('screen'));
const m = location.hash.match(/t=([\d.]+)/);      // for testing a moment
if (m) { t = clock = +m[1]; setRunning(false); }
else if (matchMedia('(prefers-reduced-motion: reduce)').matches) { t = 32; setRunning(false); }
window.showAt = x => { t = clock = x; running = false; draw(); };

resize();
// Prepare every scene now, so nothing stutters when it first appears.
{ const t0 = t; for (const x of [2, 6.6, 12, 15.6, 17, 19, 22.5, 25, 28.7, 33]) { t = x; draw(); } t = t0; }
ready = true; draw(); $('screen').classList.add('on');
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (running && visible) { t += dt; if (t >= T.end) t = 0; clock += dt; draw(); }
  slow = running && visible && dt > 0.026 ? slow + 1 : Math.max(0, slow - 1);      // slow device: draw fewer pixels
  if (slow > 25 && maxRatio > 0.75) { maxRatio = maxRatio > 1.25 ? 1.25 : maxRatio > 1 ? 1 : 0.75; slow = 0; resize(); draw(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(n => { last = n; loop(n); });
