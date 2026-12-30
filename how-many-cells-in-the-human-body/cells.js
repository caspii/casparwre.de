import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// ---------- The numbers (Sender & Milo 2021, reference adult of 70 kg) ----------
const PER_SECOND = 330e9 / 86400;         // cells that die, and are replaced, each second
const SPARK = 1000;                       // one spark stands for 1,000 cells
const LIFE = 2.2, SPARKS = Math.round(PER_SECOND / SPARK * LIFE);   // sparks alive at any moment, in real time
// How many days until a dot is replaced. u is a random number from 0 to 1.
const ages = max => u => u * max, chance = mean => u => -mean * Math.log(1 - u * 0.9999);
const RENEW = [
  ages(116),            // red blood cells live 116 days
  u => u < 0.75 ? u / 0.75 * 14 : chance(150)((u - 0.75) * 4),   // marrow and white blood cells
  ages(5),              // gut lining
  ages(60),             // skin
  chance(900), chance(700),          // liver, lungs
  chance(3500),         // fat cells: about 10% a year
  chance(1800),         // vessel lining and other cells
  () => 1e9,            // most nerve cells and the eye lens: never
  chance(5000),         // other brain cells
];

const $ = id => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// ---------- Timeline, in seconds ----------
const T = { built: 3.6, blood: 6.5, die: 11.5, born: 17, mark: 22.5, run: 26, stop: 38.5, stay: 39.5, out: 48.5, end: 52 };
const DAY0 = 0.3, DAY1 = 3650;
const dayAt = t => t < T.run ? 0 : DAY0 * Math.pow(DAY1 / DAY0, clamp((t - T.run) / (T.stop - T.run)));
const timeOf = day => T.run + (T.stop - T.run) * Math.log(day / DAY0) / Math.log(DAY1 / DAY0);
const CAPS = [
  [0, 'You are made of 30 trillion cells.', 'Each dot stands for 400 million of them.'],
  [T.blood, '84% of them are red blood cells.', 'They carry oxygen to all the others.'],
  [T.die, 'Every second, 3.8 million of your cells die.', 'Each spark is 1,000 cells. This is the real speed.'],
  [T.born, 'And 3.8 million new ones replace them.', 'Most of them are made inside your bones.'],
  [T.mark, 'Let’s mark all the cells you have today.', 'Blue is old. Gold is new.'],
  [timeOf(3), 'In 5 days, the lining of your gut is new.', ''],
  [timeOf(40), 'In 4 months, almost all your blood is new.', ''],
  [timeOf(500), 'In 10 years, most of your fat cells are new.', ''],
  [T.stay, 'But some cells stay for life.', 'Most nerve cells in your brain are as old as you are.'],
];

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' }); }
catch (e) { window.showStill(); throw e; }
renderer.setClearColor('#02040a', 1);
const scene = new THREE.Scene(), FOV = 24, TAN = Math.tan(FOV / 2 * Math.PI / 180), cam = new THREE.PerspectiveCamera(FOV, 1, 0.05, 40);
const U = {
  uT: { value: 0 }, uFlow: { value: 0 }, uPx: { value: 1 }, uOut: { value: 1 }, uSpot: { value: 0 }, uMark: { value: 0 }, uDay: { value: 0 }, uStay: { value: 0 },
  uDie: { value: 0 }, uBorn: { value: 0 }, uFocus: { value: 5 }, uSoft: { value: 0 }, uDim: { value: 1 },
};
const COLORS = ['#ff2f36', '#ffdca8', '#ff9a2e', '#ffb796', '#e0603c', '#8fd0ff', '#ffe27a', '#d8568c', '#46b4ff', '#8f8cff'];

const blob = `
  float soft(vec2 c, float s){ float d = length(c - .5) * 2.; return mix(exp(-d * d * 5.) * (1. - smoothstep(.8, 1., d)), (1. - smoothstep(.82, 1., d)) * .5, s); }`;
let body, embers, births, renewed = null, total = 0;

function build(buf) {
  const n = buf.byteLength / 12, dv = new DataView(buf);
  const pos = new Float32Array(n * 3), info = new Float32Array(n * 4), dir = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const pal = COLORS.map(c => new THREE.Color(c)), days = new Float32Array(n), kinds = COLORS.map(() => []);
  const oct = (o, out, i) => {
    let x = dv.getInt8(o) / 127, y = dv.getInt8(o + 1) / 127, z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1), b = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; y = b; }
    const l = Math.hypot(x, y, z) || 1; out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l;
  };
  for (let i = 0; i < n; i++) {
    const o = i * 12, k = dv.getUint8(o + 6), u = rnd();
    pos[i * 3] = dv.getInt16(o, true) / 32000; pos[i * 3 + 1] = dv.getInt16(o + 2, true) / 32000 + 0.85; pos[i * 3 + 2] = dv.getInt16(o + 4, true) / 32000;
    if (dv.getInt8(o + 8) || dv.getInt8(o + 9)) oct(o + 8, dir, i * 3);
    oct(o + 10, nor, i * 3); pal[k].toArray(col, i * 3); kinds[k].push(i);
    days[i] = RENEW[k](u); info.set([k, rnd(), days[i], rnd()], i * 4);
  }
  renewed = days.slice().sort(); total = n;
  const g = new THREE.BufferGeometry(), at = (name, a, s) => g.setAttribute(name, new THREE.BufferAttribute(a, s));
  at('position', pos, 3); at('info', info, 4); at('dir', dir, 3); at('nor', nor, 3); at('col', col, 3);
  body = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 info; attribute vec3 dir, nor, col; varying vec3 vC; varying float vS;
      uniform float uT, uFlow, uPx, uOut, uSpot, uMark, uDay, uStay, uFocus, uSoft, uDim;
      vec3 h3(float n){ return fract(sin(vec3(n, n + 17.13, n + 41.7)) * vec3(43758.5453, 22578.1459, 19642.3490)); }
      void main(){
        float kind = info.x, r = info.y, r2 = info.w; vec3 p = position;
        float blood = 1. - step(.5, kind), keep = step(7.5, kind) * (1. - step(8.5, kind)), flows = step(.1, dot(dir, dir));
        // Blood streams along the vessels. Everything else trembles a little.
        float f = fract(r + uFlow * (.5 + .5 * r2)), up = r2 > .5 ? 1. : -1.;
        p += flows * dir * up * (f - .5) * .085; float edge = mix(1., smoothstep(0., .2, f) * smoothstep(1., .8, f), flows);
        p += .0022 * sin(vec3(1.7, 1.3, 1.9) * uT + 6.28 * vec3(r, r2, r + r2));
        // Fly in from space, and out again.
        vec3 s = h3(r * 91.7 + r2 * 13.1) - .5; float o = clamp(uOut * 1.45 - .45 * (1. - p.y / 1.75) - .12 * r, 0., 1.); o = o * o * (3. - 2. * o);
        float a = o * (2.4 + 2. * r); vec3 q = p; q.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * (p.xz * (1. + o * 1.5)); q += normalize(s + .001) * o * (.5 + 2.4 * r2) * vec3(1.35, .8, 1.);
        vec4 mv = modelViewMatrix * vec4(q, 1.);
        vec3 n = normalize(normalMatrix * nor), v = normalize(-mv.xyz); float face = dot(n, v), rim = pow(1. - abs(face), 2.2);
        float solid = kind < .5 ? .30 + 1.7 * rim * (1. - o) + .15 * max(face, 0.) : 1.;
        if (kind < .5 && r2 < .0) solid = 1.;
        // Old cells are blue. New cells are gold and flash when they arrive.
        float isNew = step(info.z, uDay), fresh = isNew * (1. - smoothstep(0., .10, log(max(uDay, .001) / max(info.z, .001)))) * step(.31, uDay);
        vec3 old = mix(vec3(.05, .30, 1.), vec3(.20, .62, 1.), r2), gold = mix(vec3(1., .42, .06), vec3(1., .66, .22), r2);
        vec3 c = mix(col, mix(old, gold, isNew), uMark);
        float k = (.34 + .62 * r2) * solid * mix(1., .72, uMark);
        k *= mix(1., blood > .5 ? 1.25 : .22, uSpot);
        k *= mix(1., keep > .5 ? .95 : .13, uStay);
        k *= mix(1., kind > .5 && kind < 7.5 ? 1.5 : 1., 1. - uSpot);
        c = mix(c, vec3(.25, .68, 1.) * 1.1, uStay * keep);
        c += fresh * vec3(1.6, 1.2, .7) * uMark * (1. - uStay);
        float size = (.0052 + .003 * r2) * mix(1., 1.35, step(.5, kind)) * (1. + fresh * .8 * uMark) * (1. + keep * uStay * .12 * (1. + .9 * sin(uT * 2.2 + r * 40.)));
        float blur = clamp(abs(-mv.z - uFocus) * uSoft + o * .7, 0., 1.);
        float grow = 1. + blur * 5.; vS = blur;
        gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * grow * uPx / -mv.z, 1.2, 90.);
        vC = c * k * edge * uDim / (1. + blur * 11.) * (1. - .35 * o);
      }`,
    fragmentShader: `varying vec3 vC; varying float vS; ${blob} void main(){ gl_FragColor = vec4(vC * soft(gl_PointCoord, vS), 1.); }`,
  }));
  body.frustumCulled = false; scene.add(body);

  // Sparks start where the cells really die or are born. Shares of all replaced cells, in percent.
  const pickAt = (a, i, list) => { const j = list[Math.floor(rnd() * list.length)] * 3; a.set([pos[j], pos[j + 1], pos[j + 2]], i * 3); };
  const spleen = (a, i) => { const d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(Math.cbrt(rnd())); a.set([0.085 + d.x * 0.03, 1.135 + d.y * 0.045, -0.03 + d.z * 0.025], i * 3); };
  const make = (count, choose, frag, vert, own) => {
    const p = new Float32Array(count * 3), q = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) { choose(p, i, rnd() * 100); q.set([(i + rnd()) / count, rnd()], i * 2); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(p, 3)); g2.setAttribute('q', new THREE.BufferAttribute(q, 2));
    const m = new THREE.Points(g2, new THREE.ShaderMaterial({ uniforms: { ...U, ...own }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: vert, fragmentShader: frag }));
    m.frustumCulled = false; scene.add(m); return m;
  };
  const frag = `varying vec3 vC; ${blob} void main(){ gl_FragColor = vec4(vC * soft(gl_PointCoord, 0.), 1.); }`;
  // Old red blood cells are broken down in the spleen, the liver and the marrow.
  embers = make(SPARKS, (a, i, u) => { if (u < 22) spleen(a, i); else if (u < 43) pickAt(a, i, kinds[4]); else if (u < 65) pickAt(a, i, kinds[1]); else if (u < 85.7) pickAt(a, i, rnd() < 0.5 ? kinds[1] : kinds[0]); else if (u < 97.7) pickAt(a, i, kinds[2]); else if (u < 98.8) pickAt(a, i, kinds[3]); else pickAt(a, i, kinds[7]); }, frag, `
    attribute vec2 q; varying vec3 vC; uniform float uT, uPx, uDie;
    void main(){ float k = fract(uT / ${LIFE.toFixed(2)} + q.x), a = q.y * 6.283; vec3 p = position;
      float w = k * k; p.y += .42 * w + .05 * k; p.x += (.05 * k + .15 * w) * cos(a) + .018 * sin(k * 9. + a * 3.); p.z += (.05 * k + .15 * w) * sin(a) + .018 * cos(k * 8. + a * 5.);
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.2, (.0095 - .005 * k) * uPx / -mv.z);
      vC = mix(vec3(1.5, .55, .2), vec3(1.0, .08, .04), smoothstep(0., .45, k)) * smoothstep(0., .04, k) * pow(1. - k, 1.5) * uDie; }`);
  births = make(SPARKS, (a, i, u) => { if (u < 86) pickAt(a, i, kinds[1]); else if (u < 98) pickAt(a, i, kinds[2]); else pickAt(a, i, kinds[3]); }, frag, `
    attribute vec2 q; varying vec3 vC; uniform float uT, uPx, uBorn;
    void main(){ float k = fract(uT / ${LIFE.toFixed(2)} + q.x), a = q.y * 6.283; vec3 p = position; float g = 1. - k;
      p += .05 * g * g * vec3(cos(a), sin(a * 3.), sin(a));
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.2, (.004 + .012 * exp(-pow((k - .55) * 9., 2.))) * uPx / -mv.z);
      vC = vec3(.10, .62, .40) * smoothstep(0., .3, k) * smoothstep(1., .6, k) * (.45 + 1.6 * exp(-pow((k - .55) * 9., 2.))) * uBorn; }`);
}

// Fine dust for depth
{ const n = 900, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set([(rnd() - 0.5) * 7, rnd() * 3.4 - 0.7, (rnd() - 0.5) * 6 - 0.8], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uT, uPx; varying vec3 vC; void main(){ vec3 p = position; p += .06 * sin(uT * .2 + position.yzx * 7.); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = .012 * uPx / -mv.z; vC = vec3(.10, .16, .28) * (.3 + .7 * fract(position.x * 91.)); }`,
    fragmentShader: `varying vec3 vC; ${blob} void main(){ gl_FragColor = vec4(vC * soft(gl_PointCoord, .6), 1.); }` }));
  m.frustumCulled = false; scene.add(m); }

// ---------- Picture finish ----------
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.55, 0.3);
const finish = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uT: U.uT },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse; uniform float uT;
    void main(){ vec3 c = texture2D(tDiffuse, v).rgb; vec2 q = v - .5; c += vec3(.006, .012, .030) * exp(-dot(q, q) * 5.);
      c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + fract(uT) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .02; gl_FragColor = vec4(c, 1.); }` });
composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(finish);

// ---------- Camera: [time, height of the point we look at, view height, turn] ----------
let W = 1, H = 1, asp = 1, tall = false, maxRatio = 1.75, slow = 0, shots = [];
function plan() {
  tall = asp < 1;
  // How much of the screen height the text leaves free, so the figure sits between the texts.
  const full = tall ? Math.max(3.12, 1.05 / asp) : 2.75, y = tall ? 0.72 : 0.62, near = tall ? 1.25 : 1;
  shots = [[0, y, full * 1.12, -0.7], [T.built, y, full, -0.25], [T.blood, y + 0.02, full * 0.96, 0.05], [T.blood + 2.5, 0.98, 1.65 * near, 0.45], [T.die, 0.98, 1.6 * near, 0.62], [T.die + 2.5, 1.02, 1.5 * near, 0.25], [T.born, 1.0, 1.55 * near, -0.35], [T.born + 3, 0.98, 1.65 * near, -0.6],
    [T.mark + 1.5, y, full * 0.97, -0.35], [T.run + 3, y, full * 0.95, 0.15], [T.stop, y, full * 0.93, 0.75], [T.stay + 3.4, 1.53, 0.66 * near, 0.55], [T.out - 1, 1.535, 0.58 * near, 0.2], [T.end, y, full * 1.12, -0.7]];
  // On phones, keep the head below the title and the counter.
  if (tall) for (const s of shots) if (s[2] > 1) s[1] = 1.75 - 0.28 * s[2];
}
function shot(t, j) {
  let i = 0; while (i < shots.length - 2 && t >= shots[i + 1][0]) i++;
  const v = k => j === 2 ? Math.log(shots[k][j]) : shots[k][j], m = k => k <= 0 || k >= shots.length - 1 ? 0 : (v(k + 1) - v(k - 1)) / (shots[k + 1][0] - shots[k - 1][0]) * 0.8;
  const h = shots[i + 1][0] - shots[i][0], x = clamp((t - shots[i][0]) / h), x2 = x * x, x3 = x2 * x;
  const r = (2 * x3 - 3 * x2 + 1) * v(i) + (x3 - 2 * x2 + x) * h * m(i) + (3 * x2 - 2 * x3) * v(i + 1) + (x3 - x2) * h * m(i + 1);
  return j === 2 ? Math.exp(r) : r;
}
function resize() {
  W = $('screen').clientWidth; H = $('screen').clientHeight; asp = W / H; const pr = Math.min(window.devicePixelRatio || 1, maxRatio);
  renderer.setPixelRatio(pr); renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H); bloom.setSize(W * pr / 2, H * pr / 2);
  cam.aspect = asp; cam.updateProjectionMatrix(); U.uPx.value = H * pr / (2 * TAN); plan();
}

// ---------- One frame: everything follows from the time t ----------
let t = 0, clock = 0, shown = '', ready = false;
const put = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
const count = d => { let a = 0, b = total; while (a < b) { const m = (a + b) >> 1; if (renewed[m] <= d) a = m + 1; else b = m; } return a; };
function draw() {
  if (!body) return;
  const day = dayAt(t), back = smooth(T.out, T.out + 0.8, t);
  U.uT.value = clock % 3600; U.uFlow.value = (clock * 0.55) % 1000;
  U.uOut.value = t < T.out ? 1 - smooth(0.2, T.built, t) : smooth(T.out, T.end - 0.1, t);
  U.uSpot.value = smooth(T.blood, T.blood + 1, t) * (1 - smooth(T.die - 0.3, T.die + 0.7, t));
  U.uDim.value = 1 - 0.66 * smooth(T.die - 0.2, T.die + 0.8, t) * (1 - smooth(T.mark, T.mark + 1, t));
  U.uDie.value = smooth(T.die, T.die + 0.8, t) * (1 - smooth(T.mark - 0.4, T.mark + 0.5, t)) * mix(1, 0.3, smooth(T.born, T.born + 1, t));
  U.uBorn.value = smooth(T.born, T.born + 0.8, t) * (1 - smooth(T.mark - 0.4, T.mark + 0.5, t));
  U.uMark.value = smooth(T.mark, T.mark + 1.2, t) * (1 - back); U.uDay.value = day;
  U.uStay.value = smooth(T.stay - 0.4, T.stay + 1.4, t) * (1 - back);
  const y = shot(t, 1), h = shot(t, 2), a = shot(t, 3) + 0.04 * Math.sin(clock * 0.3), d = h / (2 * TAN), low = tall ? 0.03 * h : 0;
  cam.position.set(Math.sin(a) * d, y - low + 0.05 * h, Math.cos(a) * d); cam.lookAt(0, y - low, 0); cam.updateMatrixWorld();
  U.uFocus.value = d; U.uSoft.value = 0.35 / Math.pow(h, 1.6);
  bloom.strength = mix(0.3, 0.42, U.uStay.value);
  composer.render();

  let c = CAPS[0]; for (const x of CAPS) if (t >= x[0]) c = x;
  if (t > T.end - 1.6) c = CAPS[0];
  if (shown !== c[1]) { shown = c[1]; const e = $('cap'); e.innerHTML = c[1] + (c[2] ? `<small>${c[2]}</small>` : ''); if (ready) { e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); } }
  const show = t > T.run - 0.4 && t < T.out;
  $('time').classList.toggle('on', show);
  if (show) {
    const D = Math.max(1, Math.round(day)), share = count(day) / total * 100;
    put('when', D < 60 ? `Day ${D}` : D < 700 ? `Month ${Math.round(D / 30.4)}` : `Year ${Math.round(D / 365)}`);
    put('new', `${share < 99 ? Math.round(share) : share.toFixed(1)}% new`); $('bar').style.transform = `scaleX(${share / 100})`;
  }
  $('seek').value = Math.round(t / T.end * 1000);
}

// ---------- The live counter runs in real time, whatever the animation does ----------
const opened = Date.now();
setInterval(() => put('live', Math.round((Date.now() - opened) / 1000 * PER_SECOND).toLocaleString('en-US')), 50);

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
else if (matchMedia('(prefers-reduced-motion: reduce)').matches) { t = 46; setRunning(false); }
window.showAt = x => { t = clock = x; running = false; draw(); };

resize();
fetch('body.bin?v=1').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => {
  build(b); ready = true; draw(); $('screen').classList.add('on');
  requestAnimationFrame(n => { last = n; loop(n); });
}).catch(e => { console.error(e); window.showStill(); });
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (running && visible) { t += dt; if (t >= T.end) t = 0; clock += dt; draw(); }
  slow = running && visible && dt > 0.026 ? slow + 1 : Math.max(0, slow - 1);      // slow device: draw fewer pixels
  if (slow > 25 && maxRatio > 0.75) { maxRatio = maxRatio > 1.25 ? 1.25 : maxRatio > 1 ? 1 : 0.75; slow = 0; resize(); draw(); }
  requestAnimationFrame(loop);
}
