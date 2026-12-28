import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- Real sizes, in metres ----------
const APPLE = 0.08, EARTH = 12742e3, FACTOR = EARTH / APPLE;
const CELL = 50e-6 * FACTOR;              // a skin cell, enlarged
const ANG = 1e-10 * FACTOR * 100;         // one angstrom, enlarged, in cm
const R = { H: 1.2 * ANG, O: 1.52 * ANG, C: 1.7 * ANG };   // van der Waals radii (Bondi)

// ---------- Timeline, in seconds ----------
const T = { grow: 2.5, full: 18, dive: 21, atoms: 33, drop: 33.2, end: 38 };

const $ = id => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
// Constant speed with a soft start and stop.
const glide = (x, e = 0.12) => {
  x = clamp(x); const v = 1 / (1 - e);
  return x < e ? v * x * x / (2 * e) : x > 1 - e ? 1 - v * (1 - x) ** 2 / (2 * e) : v * (x - e / 2);
};
let seed = 11;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, alpha: true });
} catch (e) { window.showStill(); throw e; }
renderer.setClearColor(0, 0);
renderer.autoClear = false;
renderer.toneMapping = THREE.NoToneMapping;
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const FOV = 30, TAN = Math.tan(FOV / 2 * Math.PI / 180);
const cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 200);
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });

function lights(scene, k = 1) {
  scene.environment = env; scene.environmentIntensity = 0.55 * k;
  const sun = new THREE.DirectionalLight('#fff3e0', 2.1 * k); sun.position.set(-3, 5, 6); scene.add(sun);
  scene.add(new THREE.HemisphereLight('#dcecf7', '#d8c3a5', 0.7 * k));
  return sun;
}

// ---------- The apple: 1 unit wide, centred on the origin ----------
function appleTexture() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024;
  const g = c.getContext('2d');
  const base = g.createLinearGradient(0, 0, 0, 1024);
  base.addColorStop(0, '#a9a23c'); base.addColorStop(0.13, '#c07a34'); base.addColorStop(0.3, '#b8322a');
  base.addColorStop(0.75, '#a8261f'); base.addColorStop(0.92, '#b5522c'); base.addColorStop(1, '#a8963c');
  g.fillStyle = base; g.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 2048, y = 60 + rnd() * 330, l = 120 + rnd() * 460;
    const s = g.createLinearGradient(0, y, 0, y + l), col = rnd() < 0.42 ? '226,150,72' : '122,16,18';
    s.addColorStop(0, `rgba(${col},0)`); s.addColorStop(0.35, `rgba(${col},${0.08 + rnd() * 0.16})`); s.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = s; g.fillRect(x, y, 2 + rnd() * 9, l);
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(243,214,160,${0.25 + rnd() * 0.4})`;
    g.beginPath(); g.arc(rnd() * 2048, 110 + rnd() * 820, 1 + rnd() * 1.7, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping;
  return t;
}
const appleTex = appleTexture();
function makeApple() {
  const grp = new THREE.Group(), pts = [];
  for (let i = 0; i <= 96; i++) {
    const a = Math.PI * (1 - i / 96), s = Math.sin(a), k = (1 - Math.cos(a)) / 2;   // bottom to top
    const r = 0.5 * Math.pow(s, 0.94) * (1 - 0.13 * k * k);
    let y = 0.47 * Math.cos(a) * (1 - 0.06 * k);
    if (a < Math.PI / 2) y -= 0.2 * Math.exp(-((r / 0.15) ** 2)); else y += 0.1 * Math.exp(-((r / 0.11) ** 2));
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), y));
  }
  const w = Math.max(...pts.map(p => p.x)); for (const p of pts) p.x *= 0.5 / w;
  const skin = new THREE.Mesh(new THREE.LatheGeometry(pts, 128),
    new THREE.MeshPhysicalMaterial({ map: appleTex, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.22 }));
  grp.add(skin);
  const curve = new THREE.CatmullRomCurve3([[0, 0.24, 0], [0.005, 0.36, 0], [0.03, 0.47, 0.01], [0.075, 0.55, 0.02]].map(p => new THREE.Vector3(...p)));
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.014, 8), std('#5a3d26')));
  const lg = new THREE.PlaneGeometry(1, 1, 16, 8), lp = lg.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const u = lp.getX(i) + 0.5, v = lp.getY(i) * 2, half = 0.075 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.9);
    lp.setXYZ(i, u * 0.3, 0.07 * Math.sin(u * 2.6) - 0.025 * (1 - v * v) + 0.02, v * half);
  }
  lg.computeVertexNormals();
  const leaf = new THREE.Mesh(lg, std('#5d8a3a', { side: THREE.DoubleSide, roughness: 0.55 }));
  leaf.position.set(0.02, 0.43, 0.01); leaf.rotation.set(0.5, 0.35, 0.15); grp.add(leaf);
  return grp;
}

// ---------- Scene A: the apple grows, other things stand beside it ----------
const A = new THREE.Scene(); lights(A, 0.86);
const apple = makeApple(); A.add(apple);

function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), s = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  s.addColorStop(0, 'rgba(28,37,48,.5)'); s.addColorStop(0.5, 'rgba(28,37,48,.2)'); s.addColorStop(1, 'rgba(28,37,48,0)');
  g.fillStyle = s; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.445; A.add(shadow);

// Models are 1 unit tall and stand on y = 0. w is their width.
const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };
function person() {
  const g = new THREE.Group(), coat = std('#2f6f8f'), legs = std('#1c2530'), skin = std('#c99872');
  const cap = (r, l, x, y, m, tilt = 0) => { const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 16), m); c.position.set(x, y, 0); c.rotation.z = tilt; g.add(c); };
  cap(0.042, 0.38, -0.05, 0.235, legs); cap(0.042, 0.38, 0.05, 0.235, legs);
  cap(0.088, 0.2, 0, 0.64, coat); cap(0.03, 0.29, -0.13, 0.6, coat, -0.14); cap(0.03, 0.29, 0.13, 0.6, coat, 0.14);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.066, 24, 16), skin); h.scale.y = 1.15; h.position.y = 0.924; g.add(h);
  return g;
}
function house() {
  const g = new THREE.Group(), wall = std('#f1e4cc'), roof = std('#8c4a35'), dark = std('#33475a', { roughness: 0.3 }), wood = std('#6b4a30');
  g.add(box(1, 0.6, 0.8, 0, 0.3, 0, wall));
  const s = new THREE.Shape([[-0.5, 0], [0.5, 0], [0, 0.4]].map(p => new THREE.Vector2(...p)));
  const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: false }), wall); gable.position.set(0, 0.585, -0.4); g.add(gable);
  const L = Math.hypot(0.56, 0.448), a = Math.atan2(0.4, 0.5);
  for (const k of [-1, 1]) { const r = box(L, 0.04, 0.92, k * 0.272, 0.782, 0, roof); r.rotation.z = -k * a; g.add(r); }
  g.add(box(0.17, 0.33, 0.02, 0, 0.165, 0.4, wood));
  for (const x of [-0.3, 0.3]) g.add(box(0.18, 0.18, 0.02, x, 0.36, 0.4, dark));
  g.add(box(0.16, 0.16, 0.02, 0, 0.68, 0.4, dark));
  return g;
}
function tower() {
  const g = new THREE.Group(), m = std('#6d5644', { roughness: 0.6 });
  const half = y => 0.19 * Math.exp(-4.3 * y) + 0.012 * (1 - y);
  const up = new THREE.Vector3(0, 1, 0);
  const bar = (a, b, r) => {
    const d = b.clone().sub(a), c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 5), m);
    c.position.copy(a).addScaledVector(d, 0.5); c.quaternion.setFromUnitVectors(up, d.normalize()); g.add(c);
  };
  const S = [[-1, 1], [1, 1], [1, -1], [-1, -1]], lv = [0, 0.06, 0.12, 0.175, 0.24, 0.3, 0.35, 0.42, 0.49, 0.56, 0.63, 0.7, 0.77, 0.84, 0.91];
  const P = (y, i) => new THREE.Vector3(S[i % 4][0] * half(y), y, S[i % 4][1] * half(y));
  for (let k = 0; k < lv.length - 1; k++) for (let i = 0; i < 4; i++) {
    const a = P(lv[k], i), b = P(lv[k + 1], i); bar(a, b, k < 6 ? 0.012 : 0.006);
    if (k >= 3) { bar(a, P(lv[k + 1], i + 1), 0.0035); bar(P(lv[k], i + 1), b, 0.0035); }
    else {            // the four feet: each leg gets its own inner edge
      const q = (y, j) => P(y, j).multiplyScalar(1).lerp(P(y, j + 1), 0.3).setY(y), q2 = (y, j) => P(y, j + 1).lerp(P(y, j), 0.3).setY(y);
      bar(q(lv[k], i), q(lv[k + 1], i), 0.006); bar(q2(lv[k], i), q2(lv[k + 1], i), 0.006);
      bar(a, q(lv[k + 1], i), 0.004); bar(P(lv[k], i + 1), q2(lv[k + 1], i), 0.004);
    }
  }
  for (const [y, e, h] of [[0.175, 1.18, 0.022], [0.35, 1.3, 0.016], [0.84, 2, 0.014]]) g.add(box(half(y) * 2 * e, h, half(y) * 2 * e, 0, y, 0, m));
  bar(new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(0, 1, 0), 0.004);
  for (let i = 0; i < 4; i++) {      // arches between the feet
    let last = null;
    for (let j = 0; j <= 12; j++) {
      const f = j / 12, y = 0.03 + 0.115 * Math.sin(Math.PI * f), p = P(0.03, i).lerp(P(0.03, i + 1), mix(0.27, 0.73, f)).setY(y);
      if (last) bar(last, p, 0.005); last = p;
    }
  }
  return g;
}
function mountain() {
  const geo = new THREE.PlaneGeometry(2.3, 2.3, 110, 110); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), tmp = new THREE.Color();
  const n = (x, z) => Math.sin(x * 3.1 + Math.sin(z * 2.3) * 1.3) * Math.cos(z * 2.7 + Math.sin(x * 1.9));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z), ang = Math.atan2(z, x);
    const ridge = 0.8 + 0.2 * Math.cos(ang * 3 + 0.6) + 0.08 * Math.cos(ang * 7);
    let h = Math.max(0, 1 - d / (1.12 * (0.72 + 0.28 * ridge)));
    h = Math.pow(h, 1.25);
    const rough = (Math.abs(n(x * 2.4, z * 2.4)) * 0.16 + Math.abs(n(x * 6 + 3, z * 6)) * 0.07) * Math.min(1, d * 3) * Math.min(1, h * 5);
    h = Math.max(0, h - rough * (0.4 + h));
    p.setY(i, h);
    const snow = smooth(0.32, 0.5, h + n(x * 9, z * 9) * 0.07);
    tmp.set('#7b7f80').lerp(new THREE.Color('#6d7a58'), 1 - smooth(0.05, 0.25, h)).lerp(new THREE.Color('#ffffff'), snow);
    tmp.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const flat = geo.toNonIndexed(); flat.computeVertexNormals();
  // Drop the flat ground around the foot.
  const q = flat.attributes.position, keep = [];
  for (let i = 0; i < q.count; i += 3) if (Math.max(q.getY(i), q.getY(i + 1), q.getY(i + 2)) > 0.002) keep.push(i, i + 1, i + 2);
  flat.setIndex(keep);
  return new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
}
function moon() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 26; i++) { const x = rnd() * 1024, y = 100 + rnd() * 290, r = 30 + rnd() * 70, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(104,103,102,.5)'); s.addColorStop(1, 'rgba(104,103,102,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 420; i++) { const x = rnd() * 1024, y = 30 + rnd() * 450, r = 1 + rnd() ** 4 * 15; g.fillStyle = 'rgba(90,88,86,.28)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = 'rgba(240,238,230,.45)'; g.lineWidth = 1; g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 64, 48), std('#fff', { map: t, roughness: 1 })); m.position.y = 0.5;
  const grp = new THREE.Group(); grp.add(m); return grp;
}
function earth() {
  const t = new THREE.TextureLoader().load('earth.jpg', x => { renderer.initTexture(x); draw(); }); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 96, 64), std('#fff', { map: t, roughness: 0.8 }));
  m.material.color.setScalar(1.35); m.position.y = 0.5; m.rotation.set(0.3, -1.75, 0); m.name = 'ball';
  const grp = new THREE.Group(); grp.add(m); return grp;
}
const THINGS = [
  { name: 'Person', label: '1.75 m', h: 1.75, w: 0.36, make: person },
  { name: 'House', label: '8 m', h: 8, w: 1.1, make: house, turn: -0.35 },
  { name: 'Eiffel Tower', label: '330 m', h: 330, w: 0.42, make: tower, turn: 0.3 },
  { name: 'Mount Everest', label: '8,849 m', h: 8849, w: 1.9, make: mountain, turn: 0.4 },
  { name: 'Moon', label: '3,474 km', h: 3474e3, w: 1, make: moon },
  { name: 'Earth', label: '12,742 km', h: EARTH, w: 1, make: earth },
];
const tags = $('tags');
function tag(html, cls = '') { const d = document.createElement('div'); d.className = 'tag ' + cls; d.innerHTML = html; tags.append(d); return d; }
for (const o of THINGS) {
  o.obj = o.make(); if (o.turn) o.obj.rotation.y = o.turn; A.add(o.obj);
  o.mats = new Set(); o.obj.traverse(m => m.material && o.mats.add(m.material));
  for (const m of o.mats) m.transparent = true;
  o.tag = tag(`${o.name}<small>${o.label}</small>`);
}
const appleTag = tag('Apple');

// ---------- Layer Q: an endless zoom through the skin ----------
const Q = new THREE.Scene(), qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const PALE = new THREE.Color('#d6e3e8');
const qm = new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false,
  uniforms: { uV: { value: 1 }, uAsp: { value: 1 }, uA: { value: 0 }, uCell: { value: CELL }, uPale: { value: PALE.clone().convertLinearToSRGB() }, uIn: { value: 0 }, uEnd: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    precision highp float; varying vec2 u;
    uniform float uV, uAsp, uA, uCell, uIn, uEnd; uniform vec3 uPale;
    float h1(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    vec2 h2(vec2 p){ float n = h1(p); return vec2(n, h1(p + n + 7.1)); }
    float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
    void main(){
      vec2 p = u * vec2(uAsp, 1.) * .5;             // the screen is 1 unit high
      float g = log2(uV), n = floor(g), fr = g - n, s = 0., w = 0.;
      for (int i = 0; i < 7; i++) {                 // detail keeps growing as the view shrinks
        float e = float(i) + fr, k = sin(3.14159 * clamp(e / 7., 0., 1.));
        float id = mod(n - float(i), 64.);
        s += k * ns(p * exp2(e) + id * vec2(17.3, 9.1) + 40.); w += k;
      }
      s = s / w - .5;
      vec3 red = vec3(.70,.17,.13) + s * vec3(.42,.2,.12);
      float f = uV / uCell;                         // cells per screen height
      float vis = smoothstep(.12, .5, f) * (1. - smoothstep(14., 34., f));
      if (vis > .001) {
        vec2 q = p * f + vec2(.5, .5), b = floor(q), r = fract(q); float d1 = 9., d2 = 9.; vec2 id = vec2(0.);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 c = vec2(x, y), o = (b + c == vec2(0.)) ? vec2(.5) : .5 + .3 * (h2(b + c + 50.) - .5) * 2.;
          float d = length(c + o - r); if (d < d1) { d2 = d1; d1 = d; id = b + c; } else if (d < d2) d2 = d;
        }
        float wall = 1. - smoothstep(.03, .11, d2 - d1);
        vec3 cell = red * (.82 + .5 * h1(id + 50.)) * (1.12 - .35 * d1);
        cell = mix(cell, vec3(.93,.62,.42), wall * .8);
        red = mix(red, cell, vis);
      }
      vec3 pulp = vec3(.93,.80,.62) + s * vec3(.34,.42,.5);
      vec3 col = mix(red, pulp, uIn);
      col = mix(col, uPale, uEnd);
      gl_FragColor = vec4(col, uA);
    }`,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), qm); quad.frustumCulled = false; Q.add(quad);

// ---------- Scene C: the atoms, in centimetres ----------
const C = new THREE.Scene(), sunC = lights(C, 0.6);
C.fog = new THREE.Fog(PALE, 10, 100);
sunC.castShadow = true; sunC.position.set(-22, 48, 26);
Object.assign(sunC.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 130 });
sunC.shadow.mapSize.set(2048, 2048); sunC.shadow.bias = -0.0008; sunC.shadow.normalBias = 0.06; sunC.shadow.radius = 5;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;

const small = makeApple(); small.scale.setScalar(8); small.traverse(m => { if (m.isMesh) m.castShadow = true; }); C.add(small);
const atoms = { H: [], O: [], C: [] };
const FEAT = { C: new THREE.Vector3(-9.6, 0.2, 5.2), O: new THREE.Vector3(8.6, 1.2, 4.6) };
const dirs = (() => { const v = () => new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize(); return v; })();
function water(p, a, b) { atoms.O.push(p); atoms.H.push(p.clone().addScaledVector(a, 0.96 * ANG), p.clone().addScaledVector(b, 0.96 * ANG)); }
function bend(a, angle) { const side = dirs().cross(a).normalize(); return a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle)); }
{
  const D = 5.5, N = 17;
  for (let l = 0; l < 2; l++) for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
    const p = new THREE.Vector3((i + (j & 1) / 2 + l * 0.5) * D, -l * 4.3, (j + l * 0.33) * D * 0.866);
    if (Math.hypot(p.x, p.z) > D * N * 0.95) continue;
    p.x += (rnd() - 0.5) * 1.1; p.z += (rnd() - 0.5) * 1.1; p.y += (rnd() - 0.5) * 1.1;
    if (!l && (p.distanceTo(FEAT.C) < 4.6 || p.distanceTo(FEAT.O) < 5.4)) continue;
    if (rnd() < 0.14) { atoms.C.push(p); const a = dirs(); atoms.H.push(p.clone().addScaledVector(a, 1.09 * ANG), p.clone().addScaledVector(bend(a, 1.91), 1.09 * ANG)); }
    else { const a = dirs(); water(p, a, bend(a, 1.824)); }
  }
  atoms.C.push(FEAT.C);
  const a = new THREE.Vector3(0.95, 0.3, 0.1).normalize(), b = new THREE.Vector3(-0.25, 0.3, -0.92).normalize();
  water(FEAT.O, a, b); FEAT.H = FEAT.O.clone().addScaledVector(a, 0.96 * ANG + 0.45 * R.H);   // label point, on the outer side
}
const COL = { H: '#f4f1ea', O: '#2f86b3', C: '#323a45' }, meshes = [], m4 = new THREE.Matrix4();
for (const k of ['H', 'O', 'C']) {
  const mat = std(COL[k], { roughness: 0.38 });
  // Near atoms are smooth. Far atoms use fewer triangles.
  for (const near of [true, false]) {
    const list = atoms[k].filter(p => (Math.hypot(p.x, p.z) < 24) === near);
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(R[k], near ? 26 : 12, near ? 18 : 8), mat, list.length);
    im.userData.list = list; im.castShadow = near; im.receiveShadow = true; im.frustumCulled = false;
    list.forEach((p, i) => im.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)));
    C.add(im); meshes.push(im);
  }
}
const cm = r => (r * 2).toFixed(1) + ' cm';
const ATAGS = [
  { p: FEAT.C, r: R.C, dx: -1.3, dy: 1.7, el: tag(`Carbon atom<small>${cm(R.C)}</small>`, 'pill') },
  { p: FEAT.O, r: R.O, dx: 0.1, dy: 2, el: tag(`Oxygen atom<small>${cm(R.O)}</small>`, 'pill') },
  { p: FEAT.H, r: R.H, dx: 2.6, dy: -1.6, el: tag(`Hydrogen atom<small>${cm(R.H)}</small>`, 'pill') },
];
const SVG = n => document.createElementNS('http://www.w3.org/2000/svg', n), lines = SVG('svg');
lines.id = 'lines'; tags.before(lines);
for (const o of ATAGS) { o.line = SVG('path'); o.dot = SVG('circle'); o.dot.setAttribute('r', 5); lines.append(o.line, o.dot); }
const smallTag = tag('The apple we started with<small>8 cm</small>', 'pill');

// ---------- Layout ----------
let W = 1, H = 1, asp = 1, maxRatio = 2, slow = 0;
function resize() {
  W = $('screen').clientWidth; H = $('screen').clientHeight; asp = W / H;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio)); renderer.setSize(W, H, false);
  cam.aspect = asp; cam.updateProjectionMatrix(); qm.uniforms.uAsp.value = asp;
}

const v3 = new THREE.Vector3();
function place(el, p, alpha, dx = 0, dy = 0) {
  el.style.opacity = alpha.toFixed(3); if (alpha < 0.01) return;
  v3.copy(p).project(cam);
  const w = el.offsetWidth / 2, x = clamp((v3.x * 0.5 + 0.5) * W + dx, w + 6, W - w - 6);
  el.style.transform = `translate(${x.toFixed(1)}px,${((0.5 - v3.y * 0.5) * H + dy).toFixed(1)}px) translate(-50%,-50%)`;
}

// ---------- Text ----------
function round2(x) { const e = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / e) * e; }
function magText(s) {
  if (s < 9.95) return '×' + (s < 1.05 ? '1' : s.toFixed(1));
  s = round2(s);
  return '×' + (s < 1e6 ? s.toLocaleString('en-US') : +(s / 1e6).toFixed(s < 1e7 ? 1 : 0) + ' million');
}
function len(m) {
  if (Math.abs(m / EARTH - 1) < 1e-3) return '12,742 km';
  if (m < 0.995) return Math.round(m * 100) + ' cm';
  if (m < 9.95) return m.toFixed(1) + ' m';
  if (m < 995) return Math.round(round2(m)) + ' m';
  return m < 9950 ? (m / 1000).toFixed(1) + ' km' : Math.round(round2(m) / 1000).toLocaleString('en-US') + ' km';
}
const CAPS = [
  [0, 'This is an apple.', 'It is 8 cm wide.'],
  [T.grow, 'Now make it bigger.', 'Everything beside it is drawn to scale.'],
  [T.full - 0.3, 'The apple is now as big as the Earth.', 'It is 160 million times its real size.'],
  [T.dive + 0.4, 'Now look closely at its skin.', ''],
  [0, 'One skin cell is about 8 km wide.', 'That is almost as wide as Mount Everest is tall.'],
  [0, 'Keep going, into the cell.', ''],
  [T.atoms - 2.0, 'These are the atoms.', ''],
  [T.drop + 1.5, 'The atoms are about as big as apples.', 'To be exact: about half as wide as this one.'],
];
let shown = '';
const put = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

// ---------- One frame: everything follows from the time t ----------
let t = 0, clock = 0, shadowKey = '';
function draw() {
  const lnS = glide((t - T.grow) / (T.full - T.grow)) * Math.log(FACTOR), S = Math.exp(lnS), wide = S * APPLE;
  const portrait = asp < 1;
  // View height in enlarged metres during the dive.
  const viewW = portrait ? 2.75 : 3.5, D = Math.max(viewW / asp, portrait ? 0 : 2.05) / (2 * TAN);
  const V0 = 2 * D * TAN * EARTH, V1 = Math.max(0.32, 0.3 / asp);
  const cellT = (() => {        // the moment when about two cells fit on the screen
    const f = Math.log(V0 / (CELL * 2.2)) / Math.log(V0 / V1); return mix(T.dive, T.atoms, f);
  })();
  CAPS[4][0] = cellT - 1.5; CAPS[5][0] = cellT + 1.5;
  const k = glide((t - T.dive) / (T.atoms - T.dive), 0.15), V = V0 * Math.pow(V1 / V0, k);

  renderer.clear();
  const showA = V > 1.2e5, qa = 1 - smooth(Math.log(2.5e5), Math.log(1.6e6), Math.log(V)), showC = V < 3;
  for (const e of tags.children) e.style.opacity = 0;
  lines.style.opacity = 0;

  if (showA) {
    const d = D * V / V0, intro = 1 - smooth(T.grow - 0.6, T.grow + 2, t);
    const cx = (portrait ? 0.62 : 0.66) * (1 - intro) * (d / D), dd = d * mix(1, portrait ? 0.62 : 0.95, intro);
    const lift = (portrait ? 0.06 : 0.02) * d / D;
    cam.near = Math.max(0.002, dd * 0.05); cam.far = 60; cam.updateProjectionMatrix();
    cam.position.set(cx, lift + 0.35 * d / D, 0.5 * (1 - d / D) + dd); cam.lookAt(cx, lift * (d / D), 0.5 * (1 - d / D) * 1);
    cam.updateMatrixWorld();
    apple.rotation.y = 0.5 + Math.min(t, T.dive + 1.5) * 0.16;
    shadow.material.opacity = 1 - smooth(1e3, 3e4, S);
    const others = 1 - smooth(T.dive, T.dive + 0.9, t);
    for (const o of THINGS) {
      const r = o.h / wide, last = o.h === EARTH;
      const a = (1 - (last ? smooth(1.5, 2.7, r) : smooth(2.6, 4.6, r))) * (last ? 1 : smooth(0.09, 0.2, r)) * others * smooth(T.grow, T.grow + 0.5, t);
      o.obj.visible = a > 0.01; if (!o.obj.visible) continue;
      const left = 0.6 + 0.12 * r, x = left + o.w * r / 2;
      o.obj.scale.setScalar(r); o.obj.position.set(x, -0.45 - (last ? 0.05 * r : 0), -0.3 * r * (r > 1 ? 1 : 0));
      for (const m of o.mats) m.opacity = a;
      if (last) o.obj.getObjectByName('ball').rotation.y = -1.9 + t * 0.05;
      place(o.tag, v3.set(x, -0.45, 0).clone(), a * (1 - smooth(1.7, 2.3, r)) * smooth(0.15, 0.3, r), 0, (portrait ? 30 : 38) + (o.name === 'House' ? 14 * r : o.name === 'Mount Everest' ? 30 * r : 0));
    }
    place(appleTag, new THREE.Vector3(0, -0.45, 0), others, 0, portrait ? 21 : 27);
    renderer.render(A, cam);
  }
  if (V < 1.7e6) {
    const u = qm.uniforms; u.uV.value = V; u.uA.value = qa;
    u.uIn.value = 1 - smooth(Math.log(CELL * 0.012), Math.log(CELL * 0.35), Math.log(V));
    u.uEnd.value = 1 - smooth(Math.log(1.6), Math.log(60), Math.log(V));
    renderer.render(Q, qcam);
  }
  if (showC) {
    const dist = V * 100 / (2 * TAN), near = smooth(0, 1, Math.log(3 / V) / Math.log(3 / V1));
    const el = mix(1.5, 0.52, near), az = Math.sin(clock * 0.16) * 0.12 * near;
    const look = new THREE.Vector3(0, 2.4 * near + (portrait ? 1.2 : 0), 2 * near);
    cam.near = dist * 0.1; cam.far = dist * 4 + 60; cam.updateProjectionMatrix();
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(look);
    cam.lookAt(look); cam.updateMatrixWorld();
    const clear = 1 - smooth(Math.log(0.72), Math.log(1.6), Math.log(V));       // atoms come out of the haze
    C.fog.near = mix(-dist * 3, dist * 1.02, clear); C.fog.far = mix(dist * 0.9, dist + mix(120, 62, near), clear);
    // Atoms tremble a little. Real ones do this all the time.
    for (const im of meshes) if (im.castShadow) {
      im.userData.list.forEach((p, i) => im.setMatrixAt(i, m4.makeTranslation(
        p.x + 0.07 * Math.sin(clock * 7 + p.z * 3), p.y + 0.07 * Math.sin(clock * 8.3 + p.x * 3), p.z + 0.07 * Math.cos(clock * 6.1 + p.x * 2))));
      im.instanceMatrix.needsUpdate = true;
    }
    const f = clamp((t - T.drop) / 1.0), rest = R.O + 2.7;
    const fall = 26 * (1 - f * f), b = clamp((t - T.drop - 1.0) / 0.45), hop = b > 0 && b < 1 ? 1.5 * 4 * b * (1 - b) : 0;
    small.visible = t > T.drop; small.position.set(0, rest + fall + hop, 1.5); small.rotation.set(0.12, 0.7, -0.1);
    // Shadows only need a redraw while the apple moves.
    const key = small.visible + small.position.y.toFixed(3);
    if (key !== shadowKey) { shadowKey = key; renderer.shadowMap.needsUpdate = true; }
    const la = smooth(T.drop + 1.5, T.drop + 2.2, t);
    lines.style.opacity = la;
    for (const o of ATAGS) {
      v3.copy(o.p).project(cam);
      const x = (v3.x * 0.5 + 0.5) * W, y = (0.5 - v3.y * 0.5) * H, s = o.r / (V * 100) * H;
      o.dot.setAttribute('cx', x); o.dot.setAttribute('cy', y);
      o.line.setAttribute('d', `M${x} ${y}L${x + o.dx * s} ${y + o.dy * s}`);
      place(o.el, o.p, la, o.dx * s, o.dy * s);
    }
    place(smallTag, small.position.clone().add(new THREE.Vector3(0, 5.2, 0)), la, 0, -26);
    renderer.render(C, cam);
  }

  $('screen').classList.toggle('haze', showC);
  $('screen').classList.toggle('dark', V < 2.2e6 && V > CELL * 0.05);
  put('mag', magText(S));
  put('size', t < T.dive + 0.3 ? `Apple: ${len(wide)} wide` : `View: ${len(V)} high`);
  let c = CAPS[0]; for (const x of CAPS) if (t >= x[0]) c = x;
  if (shown !== c[1]) { shown = c[1]; $('cap').innerHTML = c[1] + (c[2] ? `<small>${c[2]}</small>` : ''); }
  if (document.activeElement !== $('seek') || running) $('seek').value = Math.round(t / T.end * 1000);
}

// ---------- Controls ----------
let running = true, last = 0, visible = true;
function setRunning(on) { running = on; $('pause').textContent = on ? 'Pause' : 'Play'; }
$('pause').addEventListener('click', () => { if (!running && t >= T.end) t = 0; setRunning(!running); });
$('again').addEventListener('click', () => { t = 0; setRunning(true); });
$('seek').addEventListener('input', e => { t = e.target.value / 1000 * T.end; setRunning(false); draw(); });
window.addEventListener('resize', () => { resize(); draw(); });
new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe($('screen'));

const m = location.hash.match(/t=([\d.]+)/);      // for testing a moment
if (m) { t = clock = +m[1]; setRunning(false); }
else if (matchMedia('(prefers-reduced-motion: reduce)').matches) { t = T.end; setRunning(false); }
window.showAt = x => { t = clock = x; running = false; draw(); };

resize();
// Prepare every scene now, so nothing stutters when it first appears.
for (const o of THINGS) for (const m of o.mats) if (m.map && m.map.image) renderer.initTexture(m.map);
renderer.compile(A, cam); renderer.compile(Q, qcam); renderer.compile(C, cam);
{ const t0 = t; for (const x of [6, 12, 16, 26, T.end]) { t = x; draw(); } t = t0; }
draw();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (running && visible) { t = Math.min(T.end, t + dt); clock += dt; draw(); }
  // Slow device: draw fewer pixels.
  slow = running && visible && dt > 0.026 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 25 && maxRatio > 1) { maxRatio = maxRatio > 1.5 ? 1.5 : 1; slow = 0; resize(); draw(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(n => { last = n; loop(n); });
