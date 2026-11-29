// Prototipo 3 — Sobrevivir una noche.
// Pregunta que responde: ¿da miedo alejarse del fuego?
import * as THREE from 'three';
import { canvas, drawHuman, drawWolf, drawMammoth, drawPine, drawBirch, drawRock, drawGrass, drawLogs, drawGlow, drawFlame, mulberry, drawBranch, drawBush, drawBed } from './art.js';
import { initAudio, sfx, ambience } from './audio.js';

// ---------- Utilidades ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const DEG = Math.PI / 180;

function hash2(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function heightAt(x, z) {
  let h = (vnoise(x / 70, z / 70) - 0.5) * 22 + (vnoise(x / 22, z / 22) - 0.5) * 5 + (vnoise(x / 7, z / 7) - 0.5) * 0.7;
  const d = Math.hypot(x, z);
  const flat = clamp((d - 8) / 30, 0, 1);
  h *= flat * flat;
  h += Math.pow(Math.max(0, d - 170) / 120, 2) * 90; // montañas al fondo
  return h;
}

// ---------- Render ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1200);
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// Cielo: cúpula con degradado
const skyUniforms = { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(900, 24, 12),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying float vH; void main(){ vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float vH; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.45, vH)), 1.0); }',
  }),
);
scene.add(sky);
scene.fog = new THREE.Fog(0xffffff, 40, 420);

const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2);
scene.add(sun, sun.target);

// Terreno
const SIZE = 640, SEG = 256;
const tGeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
tGeo.rotateX(-Math.PI / 2);
const pos = tGeo.attributes.position, cols = [];
const cA = new THREE.Color('#7f8b45'), cB = new THREE.Color('#a59a58'), cC = new THREE.Color('#5d6b38'), cR = new THREE.Color('#8a8279'), tmp = new THREE.Color();
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i), y = heightAt(x, z);
  pos.setY(i, y);
  tmp.copy(cA).lerp(cB, vnoise(x / 30 + 9, z / 30)).lerp(cC, clamp(vnoise(x / 12, z / 12 + 5) - 0.3, 0, 1));
  if (y > 18) tmp.lerp(cR, clamp((y - 18) / 25, 0, 1));
  cols.push(tmp.r, tmp.g, tmp.b);
}
tGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
tGeo.computeVertexNormals();
scene.add(new THREE.Mesh(tGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));

// ---------- Billboards ----------
function texFrom(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function billboardGeo(w, h) { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); return g; }
function spriteMat(tex, extra = {}) { return new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, ...extra }); }

const billboards = []; // mallas sueltas que miran a cámara
const instanced = [];  // { mesh, items:[{x,y,z,s}] }
const rnd = mulberry(1234);

function scatter(drawFn, variants, count, w, h, opts) {
  for (let v = 0; v < variants; v++) {
    const c = canvas(opts.cw, opts.ch); drawFn(c.getContext('2d'), v * 97 + 3);
    const mesh = new THREE.InstancedMesh(billboardGeo(w, h), spriteMat(texFrom(c)), Math.ceil(count / variants));
    const items = [];
    let tries = 0;
    while (items.length < mesh.count && tries++ < 20000) {
      const x = (rnd() - 0.5) * opts.range * 2, z = (rnd() - 0.5) * opts.range * 2;
      const d = Math.hypot(x, z);
      if (d < opts.clear) continue;
      if (opts.density && vnoise(x / 40 + 3, z / 40) < opts.density) continue;
      items.push({ x, y: heightAt(x, z) - 0.15, z, s: opts.minS + rnd() * (opts.maxS - opts.minS) });
    }
    mesh.count = items.length;
    scene.add(mesh); instanced.push({ mesh, items });
  }
}
scatter(drawPine, 3, 520, 5, 10, { cw: 256, ch: 512, range: 230, clear: 16, minS: 0.7, maxS: 1.4, density: 0.42 });
scatter(drawBirch, 2, 160, 5, 8, { cw: 256, ch: 410, range: 200, clear: 14, minS: 0.7, maxS: 1.2, density: 0.5 });
scatter(drawRock, 2, 160, 2.6, 1.6, { cw: 256, ch: 160, range: 220, clear: 6, minS: 0.5, maxS: 2.2 });
scatter(drawGrass, 3, 3000, 1.1, 0.8, { cw: 128, ch: 96, range: 120, clear: 2, minS: 0.7, maxS: 1.5 });

const dummy = new THREE.Object3D();
let lastYaw = null;
function updateBillboards(yaw) {
  if (lastYaw === null || Math.abs(yaw - lastYaw) > 0.002) {
    lastYaw = yaw;
    for (const { mesh, items } of instanced) {
      items.forEach((it, i) => { dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(0, yaw, 0); dummy.scale.setScalar(it.s); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  for (const b of billboards) b.rotation.y = yaw;
}

// Sombras de contacto (manchas oscuras bajo los personajes)
const blobTex = (() => { const c = canvas(64, 64); drawGlow(c.getContext('2d'), 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0)'); return texFrom(c); })();
function blob(r) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; scene.add(m); return m;
}

// ---------- Personaje ----------
// lienzo cuadrado: deja espacio para la lanza extendida y para caer al suelo
const pCanvas = canvas(384, 384), pCtx = pCanvas.getContext('2d'), pTex = texFrom(pCanvas);
const player = new THREE.Mesh(billboardGeo(2, 2), spriteMat(pTex));
scene.add(player); billboards.push(player);
const pShadow = blob(0.55);
const P = {};
const WOUND_TIME = 50; // segundos que dura una herida en el prototipo (en el juego serían días)

// ---------- Compañero ----------
const NAME = 'Oko';
const kCanvas = canvas(384, 384), kCtx = kCanvas.getContext('2d'), kTex = texFrom(kCanvas);
const mate = new THREE.Mesh(billboardGeo(2, 2), spriteMat(kTex));
scene.add(mate); billboards.push(mate);
const kShadow = blob(0.55);
const K = {};
const K_PAL = { skin: '#a8714a', skinDark: '#7f5134', hair: '#4a2e1a', fur: '#6b6258', furLight: '#8f877b' };

// ---------- Lobo ----------
function wolfTex(phase, pose, eyes = false) { const c = canvas(256, 128); drawWolf(c.getContext('2d'), phase, eyes, pose); return texFrom(c); }
const wolfTx = {
  walk: [0, 1, 2, 3].map((i) => wolfTex((i / 4) * Math.PI * 2, 'walk')),
  crouch: wolfTex(0, 'crouch'), lunge: wolfTex(0, 'lunge'), dead: wolfTex(0, 'dead'),
};
const wolfEyes = { walk: wolfTex(0, 'walk', true), crouch: wolfTex(0, 'crouch', true), lunge: wolfTex(0, 'lunge', true), dead: wolfTex(0, 'dead', true) };
// manada: hasta dos lobos; cada uno elige su presa (tú o tu compañero)
function makeWolf(i) {
  const mat = spriteMat(wolfTx.walk[0], { emissive: 0xffd36a, emissiveMap: wolfEyes.walk, emissiveIntensity: 0 });
  const mesh = new THREE.Mesh(billboardGeo(1.9, 0.95), mat);
  if (i === 1) mesh.scale.y = 0.92; // el segundo, un poco más chico
  scene.add(mesh); billboards.push(mesh);
  return { i, mat, mesh, shadow: blob(0.9) };
}
const wolves = [makeWolf(0), makeWolf(1)];
const W = wolves[0]; // el primero, para las pruebas
const WOLF_HP = 90;
const present = (w) => !['lejos', 'muerto', 'se va', 'huye'].includes(w.state);

// sangre
const BLOOD = 80, bloodGeo = new THREE.BufferGeometry(), bloodPos = new Float32Array(BLOOD * 3), bloodVel = new Float32Array(BLOOD * 3), bloodLife = new Float32Array(BLOOD);
bloodGeo.setAttribute('position', new THREE.BufferAttribute(bloodPos, 3));
scene.add(new THREE.Points(bloodGeo, new THREE.PointsMaterial({ size: 0.07, color: 0x7a0e0a })));
let bloodNext = 0;
function bleed(x, y, z, n, spread = 1) {
  for (let j = 0; j < n; j++) {
    const i = bloodNext = (bloodNext + 1) % BLOOD;
    bloodPos.set([x, y, z], i * 3);
    bloodVel.set([(Math.random() - 0.5) * 3 * spread, Math.random() * 2.5, (Math.random() - 0.5) * 3 * spread], i * 3);
    bloodLife[i] = 0.8 + Math.random() * 0.4;
  }
}

// Lanza en 3D: al atacar o mantenerla firme se ve salir hacia la fiera desde cualquier ángulo de cámara
const spear = new THREE.Group();
const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 2.3, 6), new THREE.MeshLambertMaterial({ color: 0x6b4a2a }));
shaft.rotation.x = Math.PI / 2; shaft.position.z = 0.35;
const tipM = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.36, 6), new THREE.MeshLambertMaterial({ color: 0x9aa1a8 }));
tipM.rotation.x = Math.PI / 2; tipM.position.z = 1.6;
spear.add(shaft, tipM); spear.visible = false; scene.add(spear);
function updateSpear3D(pose, poseT, py) {
  spear.visible = pose === 'thrust' || pose === 'brace';
  if (!spear.visible) return;
  const ext = pose === 'thrust' ? 0.15 + poseT * 1.05 : 0.35;
  const yy = py + P.y + (pose === 'brace' ? 0.95 : 1.15);
  spear.position.set(P.x + Math.sin(P.facing) * ext, yy, P.z + Math.cos(P.facing) * ext);
  spear.rotation.set(pose === 'brace' ? 0.08 : -0.04, P.facing, 0);
}
// destello en el punto del golpe
const impactTex = (() => { const c = canvas(64, 64); drawGlow(c.getContext('2d'), 'rgba(255,250,220,1)', 'rgba(255,180,80,0)'); return texFrom(c); })();
const impact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: impactTex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
impact.visible = false; scene.add(impact); billboards.push(impact);
let impactT = 0;
function showImpact(x, y, z, big) { impact.position.set(x, y, z); impact.visible = true; impactT = big ? 0.32 : 0.22; impact.userData.big = big; }

function reset() {
  Object.assign(P, {
    x: 0, z: 9, facing: Math.PI, phase: 0, speed: 0, sitting: false,
    hp: 100, energy: 100, energyDelay: 0, alive: true,
    leg: 0, arm: 0, bleed: 0, // segundos que le quedan a cada herida
    action: null, iframes: 0, bracing: false, braceT: 0, dodgeCd: 0, downT: 0, whiffT: 0, y: 0, vy: 0, breath: 0, kbx: 0, kbz: 0, hurtT: 0, deadT: 0,
    stats: { dormido: 0, bites: 0, dodged: 0, hits: 0, blocked: 0, time: 0, ramas: 0, fuera: 0, frio: 0, bayas: 0, lobos: 0 },
    warmth: 100, hunger: 70, carry: 0, torch: 0, cause: '', signal: null, dodged: 0,
  });
  P.stats.ordenes = 0;
  Object.assign(K, {
    x: 2.4, z: 7.2, facing: Math.PI, phase: 0, speed: 0, hp: 100, energy: 100, alive: true, deadT: 0,
    leg: 0, arm: 0, bleed: 0, bracing: false, braceT: 0, braceAt: null, iframes: 0, y: 0, downT: 0, whiffT: 0, hurtT: 0, kbx: 0, kbz: 0,
    order: 'follow', hold: null, pending: null, fear: 0, panic: 0, carry: 0, act: null, atkCd: 0, dodged: 0, goal: null, breath: 0, sayT: 0,
    stats: { refused: 0, warns: 0, ramas: 0, hits: 0, bites: 0, kills: 0 },
  });
  clockN.t = 0; FIREST.fuel = 55; FIREST.embers = 0;
  BED.built = false; bedMesh.visible = false; P.sleeping = false;
  for (const b of branches) { b.taken = false; b.m.visible = true; b.m.position.set(b.x, heightAt(b.x, b.z) - 0.05, b.z); }
  for (const b of bushes) { b.full = true; b.mat.map = bushOn; }
  Object.assign(WP, { active: false, next: NIGHT.dusk * 0.8, leave: 0, visits: 0, warned: false, killed: false });
  for (const w of wolves) Object.assign(w, {
    x: 999, z: 999, dir: 1, phase: 0, state: 'lejos', t: 0, home: new THREE.Vector2(40, -35), angle: 0, vx: 0, vz: 0, prey: P, retarget: 0,
    hp: WOLF_HP, impaled: 0, flank: 1, flanks: 0, cooldown: 2.5, lungeDir: null, hasBit: false, flash: 0, tx: undefined, tz: undefined, fled: false, combo: 0,
  });
  ended = null; document.getElementById('end').classList.add('hidden');
}
let ended = null;
// presencia de lobos: no siempre hay; cada cierto tiempo uno puede llegar, y si no encuentra presa, se va
const WP = { active: false, next: 0, leave: 0, visits: 0, warned: false, killed: false };

// ---------- Mamuts a lo lejos ----------

// ---------- Fogata ----------
const FIRE = new THREE.Vector3(0, heightAt(0, 0), 0);
const logsC = canvas(128, 64); drawLogs(logsC.getContext('2d'));
const logs = new THREE.Mesh(billboardGeo(1.4, 0.7), spriteMat(texFrom(logsC)));
logs.position.copy(FIRE); scene.add(logs); billboards.push(logs);
const flameC = canvas(128, 192); drawFlame(flameC.getContext('2d'));
const flameTex = texFrom(flameC);
const flames = [0, 1, 2].map((i) => {
  const m = new THREE.Mesh(billboardGeo(0.9, 1.4), new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  m.position.copy(FIRE).add(new THREE.Vector3((i - 1) * 0.18, 0.15, (i - 1) * 0.05)); scene.add(m); billboards.push(m); return m;
});
const fireLight = new THREE.PointLight(0xff8a3c, 40, 30, 1.6);
fireLight.position.copy(FIRE).add(new THREE.Vector3(0, 1.2, 0));
scene.add(fireLight);
// chispas
const SPARKS = 60, sparkGeo = new THREE.BufferGeometry(), sparkPos = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS);
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
const sparkTex = (() => { const c = canvas(32, 32); drawGlow(c.getContext('2d'), 'rgba(255,200,120,1)', 'rgba(255,120,30,0)'); return texFrom(c); })();
scene.add(new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.12, map: sparkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
for (let i = 0; i < SPARKS; i++) sparkLife[i] = Math.random() * 2;
// piedras alrededor del fuego
const campRock = canvas(256, 160); drawRock(campRock.getContext('2d'), 7);
const campRockTex = texFrom(campRock);
for (let i = 0; i < 3; i++) {
  const a = 2.2 + i * 1.6, m = new THREE.Mesh(billboardGeo(1.6, 1), spriteMat(campRockTex));
  m.position.set(Math.cos(a) * 3.2, heightAt(Math.cos(a) * 3.2, Math.sin(a) * 3.2) - 0.1, Math.sin(a) * 3.2);
  scene.add(m); billboards.push(m);
}

// ---------- Supervivencia ----------
const NIGHT = { dusk: 35, dawnAt: 290, end: 330 }; // segundos: atardecer, noche, amanecer
const clockN = { t: 0 };
const FIREST = { fuel: 55, embers: 0 };
const fireRadius = () => (FIREST.fuel > 0 ? 3 + FIREST.fuel / 100 * 9 : 0); // radio de luz y calor

// ramas para la fogata: más lejos, más abundantes
const branchTex = [0, 1, 2].map((i) => { const c = canvas(192, 96); drawBranch(c.getContext('2d'), i * 31 + 5); return texFrom(c); });
const branches = [];
const branchRnd = mulberry(77);
for (let i = 0; i < 46; i++) {
  const a = branchRnd() * Math.PI * 2, d = 9 + Math.pow(branchRnd(), 0.7) * 48;
  const x = Math.cos(a) * d, z = Math.sin(a) * d;
  const m = new THREE.Mesh(billboardGeo(1.2, 0.6), spriteMat(branchTex[i % 3]));
  scene.add(m); billboards.push(m);
  branches.push({ x, z, m, taken: false });
}
// arbustos con bayas: lejos del fuego
const bushOn = (() => { const c = canvas(192, 160); drawBush(c.getContext('2d'), true); return texFrom(c); })();
const bushGlow = (() => { const c = canvas(192, 160); drawBush(c.getContext('2d'), 'glow'); return texFrom(c); })();
const bushOff = (() => { const c = canvas(192, 160); drawBush(c.getContext('2d'), false); return texFrom(c); })();
const bushes = [0.4, 1.5, 2.6, 3.7, 4.9, 5.8].map((a, i) => {
  const d = 26 + (i % 3) * 9, x = Math.cos(a) * d, z = Math.sin(a) * d;
  const mat = spriteMat(bushOn, { emissive: 0xff5a6a, emissiveMap: bushGlow, emissiveIntensity: 0 }); const m = new THREE.Mesh(billboardGeo(1.8, 1.5), mat);
  m.position.set(x, heightAt(x, z) - 0.1, z); scene.add(m); billboards.push(m);
  return { x, z, m, mat, full: true };
});
// antorcha: llama y luz que siguen al personaje
const torchFlame = new THREE.Mesh(billboardGeo(0.45, 0.7), new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
const torchLight = new THREE.PointLight(0xff9a48, 0, 16, 1.8);
scene.add(torchFlame, torchLight); billboards.push(torchFlame); torchFlame.visible = false;
// ojos en la oscuridad: otros lobos que rondan, solo se ven sus ojos
const eyeTex = (() => { const c = canvas(64, 32); const g = c.getContext('2d'); for (const x of [18, 46]) { const gr = g.createRadialGradient(x, 16, 0, x, 16, 9); gr.addColorStop(0, 'rgba(255,230,140,1)'); gr.addColorStop(1, 'rgba(255,170,40,0)'); g.fillStyle = gr; g.fillRect(x - 10, 6, 20, 20); } return texFrom(c); })();
const shadows = [0, 1, 2].map((i) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), new THREE.MeshBasicMaterial({ map: eyeTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  scene.add(m); billboards.push(m);
  return { m, a: i * 2.1, dist: 0, blink: 0, speed: 0.05 + i * 0.03 };
});
// vaho al respirar con frío
const VAPOR = 24, vaporGeo = new THREE.BufferGeometry(), vaporPos = new Float32Array(VAPOR * 3), vaporLife = new Float32Array(VAPOR);
vaporGeo.setAttribute('position', new THREE.BufferAttribute(vaporPos, 3));
const vaporTex = (() => { const c = canvas(32, 32); drawGlow(c.getContext('2d'), 'rgba(230,240,255,0.6)', 'rgba(230,240,255,0)'); return texFrom(c); })();
scene.add(new THREE.Points(vaporGeo, new THREE.PointsMaterial({ size: 0.35, map: vaporTex, transparent: true, depthWrite: false })));
let vaporNext = 0, vaporT = 0, howlT = 8, crackleT = 0;
// cama: se hace junto al fuego con 3 ramas; dormir hace correr la noche, pero el fuego también se consume
const BED = { built: false, x: 0, z: 0 };
const bedMesh = (() => { const c = canvas(256, 128); drawBed(c.getContext('2d')); const m = new THREE.Mesh(billboardGeo(2.2, 1.1), spriteMat(texFrom(c))); m.visible = false; scene.add(m); billboards.push(m); return m; })();
const SLEEP_SPEED = 10;
function wake(msg) { if (!P.sleeping) return; P.sleeping = false; toast(msg, 2.5); sleepEl.classList.remove('on'); }

// ---------- Mamuts a lo lejos ----------
const mamFrames = [0, 1].map((i) => { const c = canvas(512, 400); drawMammoth(c.getContext('2d'), i * Math.PI); return texFrom(c); });
const mammoths = [0, 1, 2, 3].map((i) => {
  const m = new THREE.Mesh(billboardGeo(6, 4.7), spriteMat(mamFrames[0]));
  m.scale.setScalar(i === 3 ? 0.6 : 1);
  scene.add(m); billboards.push(m);
  return { m, off: i * 13 + (i === 3 ? -5 : 0), z: -95 - (i % 2) * 9, phase: i };
});

// ---------- Día y noche ----------
const TIMES = [
  { name: 'Día', top: '#7fb6e0', bottom: '#e9e2c8', fog: '#d9dccb', sun: '#fff1d6', sunI: 2.4, hemi: 1.1, ground: '#556b33', sunPos: [60, 90, 40], fire: 12 },
  { name: 'Atardecer', top: '#3b4f86', bottom: '#f39a5a', fog: '#e09666', sun: '#ffb070', sunI: 1.8, hemi: 0.55, ground: '#4a3a2a', sunPos: [-120, 18, -60], fire: 30 },
  { name: 'Noche', top: '#050814', bottom: '#162042', fog: '#0c1328', sun: '#8aa2e6', sunI: 0.55, hemi: 0.2, ground: '#10141c', sunPos: [-40, 80, -90], fire: 45 },
];
let timeIdx = 0, timeT = 0; // timeT es continuo entre 0 y 2
const C = (h) => new THREE.Color(h);
function applyTime(t) {
  const i = Math.min(1, Math.floor(t)), f = t - i, A = TIMES[i], B = TIMES[Math.min(2, i + 1)];
  skyUniforms.top.value.copy(C(A.top)).lerp(C(B.top), f);
  skyUniforms.bottom.value.copy(C(A.bottom)).lerp(C(B.bottom), f);
  scene.fog.color.copy(C(A.fog)).lerp(C(B.fog), f);
  sun.color.copy(C(A.sun)).lerp(C(B.sun), f);
  sun.intensity = lerp(A.sunI, B.sunI, f);
  hemi.intensity = lerp(A.hemi, B.hemi, f);
  hemi.groundColor.copy(C(A.ground)).lerp(C(B.ground), f);
  hemi.color.copy(scene.fog.color);
  sun.position.set(...A.sunPos.map((v, k) => lerp(v, B.sunPos[k], f)));
  return lerp(A.fire, B.fire, f);
}

// ---------- Cámara ----------
const user = { yaw: 0, pitch: 14, dist: 6 };
const cam = { yaw: 0, pitch: 14, dist: 6, lookY: 1.45 };
const LIMITS = { pitchMin: 3, pitchMax: 45, distMin: 2.5, distMax: 16 };
const lead = { yaw: 0, dist: 0, pitch: 0, x: 0, z: 0 };
const camTarget = new THREE.Vector3();
let lastLook = -1e9; // última vez que el jugador movió la cámara a mano
let shake = 0, hitstop = 0, mode = 'Exploración';

// ---------- Entrada ----------
const keys = {};
const press = new Set(); // acciones de un solo toque
let showBars = false;
addEventListener('keydown', (e) => {
  initAudio();
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'KeyY') clockN.t += 30; // prueba: adelantar la noche
  if (e.code === 'KeyE') press.add('use');
  if (e.code === 'KeyT') press.add('torch');
  if (e.code === 'KeyZ') press.add('sleep');
  else if (P.sleeping) wake('Te despertaste');
  if (e.code === 'KeyH') document.getElementById('help').classList.toggle('hidden');
  if (e.code === 'KeyB') { showBars = !showBars; document.getElementById('bars').classList.toggle('hidden', !showBars); }
  if (e.code === 'KeyJ') press.add('attack');
  if (e.code === 'Space') { e.preventDefault(); press.add('jump'); }
  if (e.code === 'KeyC') press.add('dodge');
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') shiftDown = performance.now();
  if (e.code === 'KeyL') callWolf();
  const ord = { Digit1: 'follow', Digit2: 'wait', Digit3: 'attack', Digit4: 'flee' }[e.code];
  if (ord) giveOrder(ord);
  if (e.code === 'KeyR' && ended) reset();
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
  // Shift: tocar = esquivar, mantener = correr
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && performance.now() - shiftDown < 220) press.add('dodge');
});
let shiftDown = 0;
document.getElementById('btn-again').onclick = () => reset();
function callWolf(n = 2) { // prueba: llega una manada
  const a = Math.random() * Math.PI * 2;
  wolves.slice(0, n).forEach((w, i) => {
    const b = a + i * 0.9;
    Object.assign(w, { x: P.x + Math.cos(b) * 18, z: P.z + Math.sin(b) * 18, state: 'acecha', cooldown: 2 + i * 2, t: 0, hp: WOLF_HP, impaled: 0, fled: false, vx: 0, vz: 0, prey: P, flanks: 0 });
  });
  WP.active = true; WP.leave = 90; WP.eyes = 0;
  toast(n > 1 ? 'Dos lobos te encontraron' : 'El lobo te encontró');
}
// gestos al compañero: sígueme, espera, ataca, huye
const ORDER_SAY = { follow: 'te sigue', wait: 'espera aquí', attack: 'va por el lobo', flee: 'corre al fuego' };
function giveOrder(type) {
  if (!P.alive || P.downT > 0 || P.sleeping || ended) return;
  P.signal = { type, t: 0 }; P.stats.ordenes++;
  if (!K.alive) return;
  const d = Math.hypot(K.x - P.x, K.z - P.z);
  const dark = night01() > 0.5 && !inLight(K) && !inLight(P) && !(P.torch > 0);
  if (d > (dark ? 14 : 34)) { toast(`${NAME} no te ve: está muy lejos${dark ? ' y está oscuro' : ''}`, 1.8); return; }
  K.pending = { type, t: 0.3 + Math.random() * 0.2 }; // tarda un momento en reaccionar
}

const stick = { x: 0, y: 0, id: null, ox: 0, oy: 0, run: false }; // run: el dedo está en el anillo exterior
const looks = new Map();
const knob = document.getElementById('knob'), base = document.getElementById('stick');
const el = renderer.domElement;
let mouseBrace = false;
el.addEventListener('contextmenu', (e) => e.preventDefault());
el.addEventListener('pointerdown', (e) => {
  initAudio();
  if (e.pointerType === 'mouse') {
    if (document.pointerLockElement !== el) { try { const r = el.requestPointerLock?.(); if (r && r.catch) r.catch(() => {}); } catch { /* */ } }
    if (e.button === 0) press.add('attack');
    if (e.button === 2) mouseBrace = true;
    return;
  }
  el.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && stick.id === null) {
    stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
    base.style.left = `${e.clientX - 60}px`; base.style.top = `${e.clientY - 60}px`; base.classList.add('on');
  } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && e.button === 2) mouseBrace = false; });
el.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    const mx = e.movementX || 0, my = e.movementY || 0;
    if (Math.abs(mx) > 200 || Math.abs(my) > 200) return;
    if (Math.abs(mx) > 3) lastLook = performance.now();
    user.yaw -= mx * 0.12;
    user.pitch = clamp(user.pitch + my * 0.1, LIMITS.pitchMin, LIMITS.pitchMax);
    return;
  }
  if (e.pointerId === stick.id) {
    const dx = e.clientX - stick.ox, dy = e.clientY - stick.oy, m = Math.min(1, Math.hypot(dx, dy) / 60) / (Math.hypot(dx, dy) || 1);
    stick.x = dx * m; stick.y = dy * m;
    // zona interior: caminar; anillo exterior: correr (con margen para no parpadear entre los dos)
    const sm = Math.hypot(stick.x, stick.y), wasRun = stick.run;
    stick.run = sm > (stick.run ? 0.66 : 0.8);
    knob.classList.toggle('run', stick.run);
    if (stick.run && !wasRun) { try { navigator.vibrate?.(18); } catch { /* sin vibración */ } }
    knob.style.transform = `translate(${stick.x * 40}px, ${stick.y * 40}px)`;
    return;
  }
  const p = looks.get(e.pointerId); if (!p) return;
  if (looks.size === 2) {
    const [a, b] = [...looks.values()];
    const before = Math.hypot(a.x - b.x, a.y - b.y);
    p.x = e.clientX; p.y = e.clientY;
    const after = Math.hypot(a.x - b.x, a.y - b.y);
    if (before > 0) user.dist = clamp(user.dist * (before / after), LIMITS.distMin, LIMITS.distMax);
    return;
  }
  if (Math.abs(e.clientX - p.x) > 2) lastLook = performance.now();
  user.yaw -= (e.clientX - p.x) * 0.15;
  user.pitch = clamp(user.pitch + (e.clientY - p.y) * 0.15, LIMITS.pitchMin, LIMITS.pitchMax);
  p.x = e.clientX; p.y = e.clientY;
});
const release = (e) => {
  if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; stick.run = false; knob.classList.remove('run'); knob.style.transform = ''; base.classList.remove('on'); }
  looks.delete(e.pointerId);
};
el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release);
el.addEventListener('wheel', (e) => { e.preventDefault(); user.dist = clamp(user.dist * Math.exp(e.deltaY * 0.001), LIMITS.distMin, LIMITS.distMax); }, { passive: false });
// botones táctiles
let touchBrace = false;
document.getElementById('t-attack').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); press.add('attack'); });
document.getElementById('t-dodge').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); press.add('dodge'); });
document.getElementById('t-jump').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); press.add('jump'); });
document.getElementById('t-use').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); press.add('use'); });
document.getElementById('t-torch').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); press.add('torch'); });
document.getElementById('t-sleep').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); press.add('sleep'); });
const ordersEl = document.getElementById('orders');
document.getElementById('t-order').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); ordersEl.classList.toggle('on'); });
ordersEl.querySelectorAll('button').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); giveOrder(b.dataset.o); ordersEl.classList.remove('on'); }));
document.getElementById('sleep').addEventListener('pointerdown', () => wake('Te despertaste'));
const tb = document.getElementById('t-brace');
tb.addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); touchBrace = true; });
['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => tb.addEventListener(ev, () => { touchBrace = false; }));

let toastT = 0;
function toast(t, dur = 2) { const n = document.getElementById('toast'); n.textContent = t; n.classList.add('on'); toastT = dur; }

// ---------- Utilidades de combate ----------
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const faceTo = (x, z) => Math.atan2(x - P.x, z - P.z);
const faceFrom = (A, x, z) => Math.atan2(x - A.x, z - A.z);
function inLight(A) { return Math.hypot(A.x - FIRE.x, A.z - FIRE.z) < fireRadius() * 0.85; }
function night01() { const t = clockN.t; return clamp(t / NIGHT.dusk, 0, 1) * (t > NIGHT.dawnAt ? clamp(1 - (t - NIGHT.dawnAt) / 30, 0, 1) : 1); }
function say(msg, dur = 1.8) { if (K.sayT > 0 && !msg.includes('!')) return; toast(msg, dur); K.sayT = 1.2; }
const FIGHT_STATES = new Set(['acecha', 'acerca', 'agacha', 'flanquea', 'salta', 'recupera', 'retrocede', 'aturdido']);

function hurtPlayer(dmg, fromX, fromZ) {
  wake('¡Despierta!');
  P.hp -= dmg; P.hurtT = 0.35; P.stats.bites++;
  const a = Math.atan2(P.x - fromX, P.z - fromZ);
  P.kbx = Math.sin(a) * 6; P.kbz = Math.cos(a) * 6;
  // las heridas se quedan
  const r = Math.random();
  let msg = '';
  if (r < 0.45 && !P.leg) { P.leg = WOUND_TIME; msg = 'Te mordió la pierna'; }
  else if (r < 0.7 && !P.arm) { P.arm = WOUND_TIME; msg = 'Te mordió el brazo'; }
  if (Math.random() < 0.4) { P.bleed = 18; msg = msg ? `${msg} y sangras` : 'Sangras'; }
  // cansado o mordido por la espalda: te tira al suelo
  const fromBehind = Math.abs(angDiff(Math.atan2(fromX - P.x, fromZ - P.z), P.facing)) > 1.9;
  if (P.energy < 30 || fromBehind) { P.downT = 1.0; P.action = null; msg = msg ? `Te derribó · ${msg.toLowerCase()}` : 'Te derribó'; }
  if (msg) toast(msg, 1.6);
  bleed(P.x, heightAt(P.x, P.z) + 1.1, P.z, 14);
  shake = 0.5; hitstop = 0.09; sfx.bite();
  flashEl.style.opacity = 0.55;
  if (P.hp <= 0) die();
}
// hiere al compañero: igual que a ti, con heridas que se quedan
function hurtMate(dmg, W) {
  K.hp -= dmg; K.hurtT = 0.35; K.stats.bites++;
  const a = Math.atan2(K.x - W.x, K.z - W.z);
  K.kbx = Math.sin(a) * 6; K.kbz = Math.cos(a) * 6;
  if (Math.random() < 0.45 && !K.leg) K.leg = WOUND_TIME;
  else if (Math.random() < 0.4 && !K.arm) K.arm = WOUND_TIME;
  if (Math.random() < 0.4) K.bleed = 18;
  const fromBehind = Math.abs(angDiff(faceFrom(K, W.x, W.z), K.facing)) > 1.9;
  if (K.energy < 30 || fromBehind) { K.downT = 1.1; K.act = null; }
  bleed(K.x, heightAt(K.x, K.z) + 1.1, K.z, 14);
  sfx.bite(); sfx.cry(); shake = Math.max(shake, Math.hypot(K.x - P.x, K.z - P.z) < 10 ? 0.25 : 0);
  if (K.hp <= 0) mateDies(); else toast(`¡Mordieron a ${NAME}!${K.downT > 0 ? ' Está en el suelo' : ''}`, 1.6);
}
function mateDies(cause) {
  K.alive = false; K.hp = 0; K.act = null; K.deadT = 0; K.bracing = false; K.cause = cause || 'los lobos';
  sfx.death(); toast(`${NAME} murió`, 3.5);
  for (const w of wolves) if (w.prey === K) w.prey = P;
}
function hurtWolf(W, dmg, kind, A = P) {
  W.hp -= dmg; W.flash = 0.22; if (A === P) P.stats.hits++; else K.stats.hits++;
  showImpact(lerp(A.x, W.x, 0.75), heightAt(W.x, W.z) + 0.6, lerp(A.z, W.z, 0.75), kind === 'impale');
  const a = Math.atan2(W.x - A.x, W.z - A.z);
  W.vx = Math.sin(a) * 9; W.vz = Math.cos(a) * 9;
  bleed(W.x, heightAt(W.x, W.z) + 0.6, W.z, kind === 'impale' ? 24 : 16, 1.4);
  const near = Math.hypot(W.x - P.x, W.z - P.z) < 12;
  if (near) { hitstop = kind === 'impale' ? 0.14 : 0.08; shake = kind === 'impale' ? 0.45 : 0.25; }
  (kind === 'impale' ? sfx.impale : sfx.thud)(); sfx.yelp();
  if (W.hp <= 0) { W.state = 'muerto'; W.t = 0; if (A === K) K.stats.kills++; finish('win', A); return; }
  if (W.hp < WOLF_HP * 0.35 && Math.random() < 0.55) { W.state = 'huye'; W.t = 0; return; }
  if (kind === 'impale') { W.state = 'aturdido'; W.t = 0; }
  else { W.state = 'retrocede'; W.t = 0; }
}
function die() {
  if (!P.cause) P.cause = 'el lobo';
  P.alive = false; P.hp = 0; P.action = null; P.deadT = 0; sfx.death();
  finish('dead');
}
function finish(kind, A = P) {
  if (kind === 'win' || kind === 'fled') { // en la noche, otros lobos vendrán
    P.stats.lobos++; if (kind === 'win') WP.killed = true;
    const left = wolves.filter(present).length;
    toast(kind === 'win' ? `${A === K ? `${NAME} mató al lobo` : 'Mataste al lobo'}${left ? '. Queda otro' : '. La noche sigue.'}` : `El lobo huyó herido${left ? '. Queda otro' : ''}`, 2.2);
    return;
  }
  if (ended) return;
  ended = kind;
  setTimeout(() => {
    const s = P.stats;
    const title = kind === 'dawn' ? (K.alive ? `Amaneció. Sobrevivieron los dos.` : `Amaneció. Sobreviviste, pero ${NAME} no.`) : `Has muerto${P.cause ? ` · ${P.cause}` : ''}`;
    const heridas = [P.leg && 'pierna', P.arm && 'brazo', P.bleed && 'sangrado'].filter(Boolean).join(', ') || 'ninguna';
    document.getElementById('end-title').textContent = title;
    document.getElementById('end-stats').innerHTML =
      `Ramas al fuego: ${s.ramas} · Tiempo fuera de la luz: ${Math.round(s.fuera)} s · Bayas: ${s.bayas} · Dormiste: ${Math.round(s.dormido)} s de noche<br>Mordidas: ${s.bites} · Lobos espantados o muertos: ${s.lobos} · Frío máximo: ${Math.round(s.frio)}%<br>Heridas abiertas: ${heridas}<br>${NAME}: ${K.alive ? `vivo${K.leg || K.arm || K.bleed ? ', herido' : ''}` : 'muerto'} · Gestos: ${s.ordenes} · No se atrevió: ${K.stats.refused} · Avisos: ${K.stats.warns} · Ramas que echó: ${K.stats.ramas} · Golpes a lobos: ${K.stats.hits}`;
    document.getElementById('toast').classList.remove('on');
    document.getElementById('end').classList.remove('hidden');
  }, kind === 'dead' ? 1800 : 1400);
}

// tiempo de espera irregular: casi siempre corto, a veces muy largo (así no se puede medir)
function expRand(min, mean, max) { return Math.min(max, min - Math.log(1 - Math.random()) * mean); }

// ---------- Supervivencia: fuego, frío, hambre ----------
function survival(dt, nearFire, fireR) {
  const night = clamp(clockN.t / NIGHT.dusk, 0, 1) * (clockN.t > NIGHT.dawnAt ? clamp(1 - (clockN.t - NIGHT.dawnAt) / 30, 0, 1) : 1);
  // la leña se consume; sin leña quedan brasas un rato
  if (FIREST.fuel > 0) { FIREST.fuel = Math.max(0, FIREST.fuel - dt * 0.36); if (FIREST.fuel === 0) { FIREST.embers = 40; toast('El fuego se apagó. Quedan brasas: trae leña rápido.', 3); } }
  else if (FIREST.embers > 0) { FIREST.embers -= dt; if (FIREST.embers <= 0) toast('Las brasas se apagaron. Estás a oscuras.', 3); }
  if (!P.alive) return;
  // calor: el fuego calienta; lejos, la noche enfría
  const inLight = nearFire < fireR;
  const warmFire = inLight ? 10 * (1 - nearFire / Math.max(fireR, 0.1)) + 2 : 0;
  const coldRate = 0.3 + night * 1.05;
  P.warmth = clamp(P.warmth + dt * (warmFire - coldRate * (P.torch > 0 ? 0.45 : 1) * (inLight ? 0 : 1)), 0, 100);
  if (!inLight) { P.stats.fuera += dt; P.stats.frio = Math.max(P.stats.frio, 100 - P.warmth); }
  if (P.warmth < 12) { P.hp -= dt * 1.1; if (P.hp <= 0) { P.cause = 'de frío'; die(); } }
  // hambre
  P.hunger = Math.max(0, P.hunger - dt * 0.22);
  if (P.hunger <= 0) { P.hp -= dt * 0.6; if (P.hp <= 0) { P.cause = 'de hambre'; die(); } }
  // antorcha
  if (P.torch > 0) { P.torch = Math.max(0, P.torch - dt); if (P.torch === 0) toast('La antorcha se consumió', 1.5); } // no baja de cero: antes bloqueaba la lanza firme
  // ¿llega un lobo? depende del fuego, de la sangre y de si andas en la oscuridad
  if (!WP.active && clockN.t >= WP.next && clockN.t < NIGHT.dawnAt) {
    const chance = 0.22 + (FIREST.fuel < 25 ? 0.3 : 0) + (P.bleed > 0 ? 0.25 : 0) + (!inLight ? 0.15 : 0) - WP.visits * 0.05;
    if (Math.random() < chance) {
      // con compañero, casi siempre llegan en pareja: un lobo solo ya no basta contra dos
      const n = K.alive && Math.random() < 0.7 ? 2 : 1;
      const a = Math.random() * Math.PI * 2;
      wolves.forEach((w, i) => {
        if (i >= n) { if (w.state !== 'muerto') w.state = 'lejos'; return; }
        const b = a + i * 0.5;
        Object.assign(w, { x: P.x + Math.cos(b) * 45, z: P.z + Math.sin(b) * 45, state: 'merodea', t: 0, hp: WOLF_HP, impaled: 0, fled: false, vx: 0, vz: 0, flanks: 0, prey: P, cooldown: 2.5 + i * 2.5, home: new THREE.Vector2(P.x + Math.cos(b) * 35, P.z + Math.sin(b) * 35) });
      });
      WP.active = true; WP.leave = 60 + Math.random() * 70; WP.visits++; WP.eyes = n === 2 ? 2 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 2); WP.warned = false; WP.killed = false;
      if (Math.random() < 0.65) { sfx.howl(0.2); toast('Un aullido, cerca', 2); } // a veces llega en silencio: solo verás sus ojos
    } else WP.next = clockN.t + expRand(6, 24, 90);
  }
  if (P.sleeping) {
    if (FIREST.fuel < 15) wake('El frío te despertó: el fuego se está apagando');
    else if (wolves.some((w) => present(w) && Math.hypot(P.x - w.x, P.z - w.z) < 28)) wake('Un ruido te despertó');
    else if (P.hunger < 10) wake('El hambre te despertó');
  }
  // si te quedas en la luz y no encuentra presa, pierde interés y se va
  const prowling = wolves.filter((w) => ['merodea', 'acecha'].includes(w.state));
  if (WP.active && prowling.length && prowling.length === wolves.filter(present).length) {
    const bothLit = inLight && (!K.alive || Math.hypot(K.x - FIRE.x, K.z - FIRE.z) < fireR * 0.85); // si los dos se quedan en la luz, la manada pierde interés
    WP.leave -= dt * (bothLit ? 1 : 0.3) * (FIREST.fuel > 40 ? 1.5 : 1);
    if (WP.leave <= 0) for (const w of prowling) { w.state = 'se va'; w.t = 0; }
  }
  if (clockN.t >= NIGHT.dawnAt) for (const w of prowling) { w.state = 'se va'; w.t = 0; } // al amanecer se retiran
  if (WP.active && !wolves.some(present)) { WP.active = false; WP.next = clockN.t + (WP.killed ? 50 : expRand(15, 30, 100)); }
}

function interact(nearFire, fireR) {
  // lo más cercano que se puede usar
  let near = null, nd = 1.6;
  for (const b of branches) if (!b.taken) { const d = Math.hypot(b.x - P.x, b.z - P.z); if (d < nd) { nd = d; near = { kind: 'branch', b }; } }
  for (const b of bushes) if (b.full) { const d = Math.hypot(b.x - P.x, b.z - P.z); if (d < 2 && d < nd + 0.4) { nd = d; near = { kind: 'bush', b }; } }
  const atFire = nearFire < 2.6;
  let prompt = '';
  if (atFire && P.carry > 0) prompt = `E: echar ${P.carry === 1 ? 'la rama' : `las ${P.carry} ramas`} al fuego`;
  else if (near?.kind === 'branch') prompt = P.carry >= 4 ? 'Ya no puedes cargar más ramas' : 'E: recoger rama';
  else if (near?.kind === 'bush') prompt = 'E: comer bayas';
  if (atFire && !P.torch && FIREST.fuel >= 15) prompt += `${prompt ? ' · ' : ''}T: sacar una antorcha`;
  // cama y sueño
  const atBed = BED.built && Math.hypot(P.x - BED.x, P.z - BED.z) < 2.2;
  const wolfNear = wolves.some((w) => present(w) && Math.hypot(P.x - w.x, P.z - w.z) < 30);
  const canSleep = FIREST.fuel >= 50 && !wolfNear && clockN.t > NIGHT.dusk * 0.5 && clockN.t < NIGHT.dawnAt;
  if (atFire && !BED.built && P.carry >= 3) prompt += `${prompt ? ' · ' : ''}Z: hacer una cama (3 ramas)`;
  if (atBed && !P.sleeping) prompt += `${prompt ? ' · ' : ''}${canSleep ? (K.alive && K.order === 'wait' ? `Z: dormir (${NAME} vigila)` : 'Z: dormir') : wolfNear ? 'No puedes dormir con un lobo cerca' : FIREST.fuel < 50 ? 'Para dormir, aviva el fuego' : ''}`;
  if (P.sleeping) prompt = '';
  promptEl.textContent = prompt; promptEl.classList.toggle('on', !!prompt);
  tUse.classList.toggle('show', prompt.includes('E:'));
  tTorch.classList.toggle('show', prompt.includes('T:') || P.torch > 0);
  tSleep.classList.toggle('show', prompt.includes('Z:'));
  if (press.has('sleep')) {
    if (atFire && !BED.built && P.carry >= 3) {
      const a = Math.atan2(P.x - FIRE.x, P.z - FIRE.z); BED.x = FIRE.x + Math.sin(a) * 2.4; BED.z = FIRE.z + Math.cos(a) * 2.4; BED.built = true; P.carry -= 3;
      bedMesh.position.set(BED.x, heightAt(BED.x, BED.z) - 0.05, BED.z); bedMesh.visible = true; sfx.logs(); toast('Hiciste una cama junto al fuego', 2);
    } else if (atBed && canSleep) { P.sleeping = true; P.x = BED.x; P.z = BED.z; P.carry = P.carry; sleepEl.classList.add('on'); }
  }

  if (press.has('use')) {
    if (atFire && P.carry > 0 && (FIREST.fuel > 0 || FIREST.embers > 0)) {
      FIREST.fuel = Math.min(100, FIREST.fuel + P.carry * 16); FIREST.embers = 0;
      P.stats.ramas += P.carry; P.carry = 0; sfx.logs();
      for (let i = 0; i < SPARKS; i++) sparkLife[i] = Math.random() * 0.3; // el fuego se aviva
    } else if (atFire && P.carry > 0) toast('El fuego está muerto: ya no prende', 2);
    else if (near?.kind === 'branch' && P.carry < 4) { near.b.taken = true; near.b.m.visible = false; P.carry++; sfx.snap(); }
    else if (near?.kind === 'bush') { near.b.full = false; near.b.mat.map = bushOff; P.hunger = Math.min(100, P.hunger + 30); P.stats.bayas++; sfx.eat(); toast('Comiste bayas', 1.2); }
  }
  if (press.has('torch')) {
    if (P.torch > 0) { P.torch = 0; toast('Soltaste la antorcha', 1.2); }
    else if (atFire && FIREST.fuel >= 15) { P.torch = 75; FIREST.fuel -= 8; sfx.crackle(0.3); toast('Antorcha encendida: no podrás usar la lanza firme', 2); }
  }
}

function nightVisuals(dt, py, fireR, night) {
  // antorcha en la mano
  torchFlame.visible = P.torch > 0;
  const hx = P.x + Math.cos(P.facing) * 0.35, hz = P.z - Math.sin(P.facing) * 0.35;
  torchFlame.position.set(hx, py + P.y + 1.55, hz);
  torchFlame.scale.setScalar(0.85 + Math.sin(elapsed * 14) * 0.1);
  torchLight.position.set(hx, py + P.y + 2.4, hz);
  torchLight.intensity = P.torch > 0 ? 9 + Math.sin(elapsed * 17) * 1.5 : 0;
  // ojos en la oscuridad: rondan fuera de la luz y se acercan si el fuego se debilita
  for (const S of shadows) {
    S.a += dt * S.speed;
    const want = Math.max(fireR, 3) + 4 + Math.sin(elapsed * 0.3 + S.a) * 3 + (FIREST.fuel > 40 ? 6 : 0);
    S.dist = damp(S.dist || 30, want, 0.3, dt);
    const x = FIRE.x + Math.cos(S.a) * S.dist, z = FIRE.z + Math.sin(S.a) * S.dist;
    S.m.position.set(x, heightAt(x, z) + 0.55, z);
    S.blink -= dt; if (S.blink < -3 - Math.random() * 4) S.blink = 0.15;
    const close = Math.hypot(x - P.x, z - P.z) < 7 || (P.torch > 0 && Math.hypot(x - P.x, z - P.z) < 12);
    S.m.visible = WP.active && night > 0.6 && S.blink <= 0 && !close && shadows.indexOf(S) < WP.eyes;
  }
  // vaho al respirar con frío
  vaporT -= dt;
  if (P.alive && P.warmth < 70 && night > 0.3 && vaporT <= 0) {
    vaporT = 1.1 - (70 - P.warmth) / 140;
    for (let j = 0; j < 3; j++) { const i = vaporNext = (vaporNext + 1) % VAPOR; vaporPos.set([P.x + Math.sin(P.facing) * 0.3, py + P.y + 1.62, P.z + Math.cos(P.facing) * 0.3], i * 3); vaporLife[i] = 1.2; }
  }
  for (let i = 0; i < VAPOR; i++) { if (vaporLife[i] <= 0) continue; vaporLife[i] -= dt; vaporPos[i * 3 + 1] += dt * 0.25; vaporPos[i * 3] += Math.sin(P.facing) * dt * 0.3; vaporPos[i * 3 + 2] += Math.cos(P.facing) * dt * 0.3; if (vaporLife[i] <= 0) vaporPos[i * 3 + 1] = -999; }
  vaporGeo.attributes.position.needsUpdate = true;
  // sonidos de la noche: aullidos lejanos y el fuego que crepita
  howlT -= dt;
  if (night > 0.6 && howlT <= 0) { howlT = expRand(8, 28, 90); if (Math.random() < 0.6) sfx.howl(FIREST.fuel < 25 ? 0.14 : 0.04 + Math.random() * 0.05); } // aullidos lejanos sin ritmo fijo
  crackleT -= dt;
  const nearFire = Math.hypot(P.x - FIRE.x, P.z - FIRE.z);
  if (FIREST.fuel > 0 && crackleT <= 0) { crackleT = 0.08 + Math.random() * 0.5 / (0.3 + FIREST.fuel / 100); sfx.crackle(0.12 * clamp(1 - nearFire / 20, 0, 1)); }
  for (const b of bushes) b.mat.emissiveIntensity = b.full ? night * 0.9 : 0; // los frutos rojos se distinguen de noche
}

// ---------- Bucle ----------
const clock = new THREE.Clock();
const fwd = new THREE.Vector3(), right = new THREE.Vector3();
const tUse = document.getElementById('t-use'), tTorch = document.getElementById('t-torch'), tSleep = document.getElementById('t-sleep'), sleepEl = document.getElementById('sleep');
const flashEl = document.getElementById('flash'), hurtEl = document.getElementById('hurt'), frostEl = document.getElementById('frost'), hungerEl = document.getElementById('hungry'), promptEl = document.getElementById('prompt');
let exposure = 1, elapsed = 0;

function update(dtReal) {
  let dt = dtReal;
  if (hitstop > 0) { hitstop -= dtReal; dt = dtReal * 0.06; } // golpe con peso: el tiempo casi se detiene
  if (P.sleeping) { dt = dtReal * SLEEP_SPEED; P.stats.dormido += dt; } // dormido, la noche corre
  elapsed += dt;
  // la noche avanza sola: atardecer -> noche -> amanecer
  if (P.alive && !ended) clockN.t += dt;
  const tn = clockN.t;
  timeT = tn < NIGHT.dusk ? 1 + tn / NIGHT.dusk : tn < NIGHT.dawnAt ? 2 : Math.max(0, 2 - (tn - NIGHT.dawnAt) / (NIGHT.end - NIGHT.dawnAt) * 2);
  timeIdx = timeT > 1.5 ? 2 : timeT > 0.5 ? 1 : 0;
  if (tn >= NIGHT.end && P.alive && !ended) finish('dawn');
  applyTime(timeT);
  const night = clamp(timeT - 1, 0, 1);


  camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  right.set(-fwd.z, 0, fwd.x);

  // la fiera que te amenaza a ti: para la cámara, para encararla y para apuntar la lanza
  let W = wolves[0], wbest = 1e9;
  for (const w of wolves) if (present(w)) { const sc = Math.hypot(P.x - w.x, P.z - w.z) - (w.prey === P && FIGHT_STATES.has(w.state) ? 6 : 0); if (sc < wbest) { wbest = sc; W = w; } }
  const wd = Math.hypot(P.x - W.x, P.z - W.z);
  const fighting = FIGHT_STATES.has(W.state) && wd < 24;
  if (P.signal) { P.signal.t += dt; if (P.signal.t > 0.9) P.signal = null; }
  if (fighting && P.alive && !ended) P.stats.time += dt;

  // ---------------- Jugador ----------------
  P.iframes -= dt; P.hurtT -= dt; P.energyDelay -= dt; P.dodgeCd -= dt; P.downT -= dt; P.whiffT -= dt;
  P.leg = Math.max(0, P.leg - dt); P.arm = Math.max(0, P.arm - dt);
  if (P.bleed > 0) { P.bleed = Math.max(0, P.bleed - dt); P.hp -= dt * 0.7; if (P.hp <= 0) P.cause = 'desangrado'; if (Math.random() < dt * 4) bleed(P.x, heightAt(P.x, P.z) + 0.9, P.z, 1, 0.2); if (P.hp <= 0 && P.alive) die(); }
  const nearFire = Math.hypot(P.x - FIRE.x, P.z - FIRE.z);
  const fireR = fireRadius();
  if (nearFire < Math.min(4, fireR) && P.alive && P.hunger > 20) P.hp = Math.min(100, P.hp + dt * 1.2);
  survival(dt, nearFire, fireR);

  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
  let iz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y;
  const mag = Math.min(1, Math.hypot(ix, iz));
  const mx = fwd.x * iz + right.x * ix, mz = fwd.z * iz + right.z * ix;
  const exhausted = P.energy < 5;
  const wasBracing = P.bracing;
  P.bracing = P.alive && !P.action && P.y <= 0 && !P.torch && (keys.KeyK || mouseBrace || touchBrace) && P.energy > (wasBracing ? 0 : 15); // agotado no puede volver a levantarla
  if (P.bracing && !wasBracing) P.braceT = 0;
  if (P.bracing) P.braceT += dt;
  // cansancio gradual: 0 descansado, 1 agotado
  const fatigue = clamp(1 - P.energy / 70, 0, 1);

  const down = P.downT > 0 || P.sleeping; // derribado o dormido: no puedes hacer nada
  if (P.alive && !down) {
    // acciones
    if (press.has('attack') && !P.action && !P.bracing && P.energy >= 8 && !(P.signal && P.signal.t < 0.4)) { // haciendo un gesto no puedes atacar
      P.action = { type: 'thrust', t: 0, dur: P.arm ? 0.7 : 0.52, hit: false };
      P.energy -= 14; P.energyDelay = 0.5; sfx.whoosh();
      if (wd < 7 && W.state !== 'muerto') P.facing = faceTo(W.x, W.z); // apunta solo si la fiera está cerca
      for (const w of wolves) wolfSeesThrust(w, P);
    }
    if (press.has('dodge') && !P.action && P.energy >= 12 && P.y <= 0 && P.dodgeCd <= 0) {
      const d = mag > 0.1 ? Math.atan2(mx, mz) : P.facing + Math.PI; // sin dirección: salto hacia atrás
      P.action = { type: 'dodge', t: 0, dur: 0.38, dir: d };
      P.iframes = 0.2; P.energy -= 20; P.energyDelay = 0.5; P.dodgeCd = 0.75; sfx.whoosh();
    }
    if (press.has('jump') && P.y <= 0 && !P.action && P.energy >= 5) {
      P.vy = P.leg ? 3.6 : 5.4; P.energy -= 6; P.energyDelay = 0.3;
    }
  }
  if (P.alive && !down) interact(nearFire, fireR);
  else { promptEl.classList.remove('on'); for (const t of [tUse, tTorch, tSleep]) t.classList.remove('show'); }
  press.clear();

  let target = 0;
  if (P.alive && !P.action && !down) {
    const run = (keys.ShiftLeft || keys.ShiftRight || stick.run) && !exhausted && !P.leg && !P.bracing;
    const stickWalk = stick.id !== null && !run ? Math.min(1, Math.hypot(stick.x, stick.y) / 0.66) / Math.max(mag, 0.01) : 1; // en la zona interior, cuanto más empujas más rápido caminas
    const walk = P.leg ? 2.0 : 3.2;
    target = mag > 0.1 ? (run ? 6.6 : walk * stickWalk) * mag * (1 - 0.25 * fatigue) * (1 - 0.06 * P.carry) * (P.warmth < 25 ? 0.8 : 1) : 0;
    if (P.bracing) target = Math.min(target, 1.1);
    if (exhausted) target = Math.min(target, 1.6);
    if (run && mag > 0.1) { P.energy -= dt * 7; P.energyDelay = 0.4; }
    if (P.bracing) { P.energy -= dt * 4; P.energyDelay = 0.4; }
    if (mag > 0.1 && !(P.bracing && wd < 8)) P.facing += angDiff(Math.atan2(mx, mz), P.facing) * Math.min(1, dt * 12);
    const watching = FIGHT_STATES.has(W.state) && wd < 12 && mag < 0.1; // quieto ante una fiera, la encaras
    if ((P.bracing && wd < 8) || watching) { const d = angDiff(faceTo(W.x, W.z), P.facing); P.facing += clamp(d, -4 * dt, 4 * dt); } // gira hacia ella, pero no al instante
  }
  P.speed = damp(P.speed, target, 14, dt);
  let vx = Math.sin(P.facing) * P.speed, vz = Math.cos(P.facing) * P.speed;

  if (P.action) {
    const A = P.action; A.t += dt;
    if (A.type === 'thrust') {
      const lunge = A.t > 0.1 && A.t < 0.28 ? 4.5 : 0; // paso al frente al clavar
      vx = vx * 0.3 + Math.sin(P.facing) * lunge; vz = vz * 0.3 + Math.cos(P.facing) * lunge;
      for (const W of wolves) if (!A.hit && A.t > 0.12 && A.t < 0.32 && W.state !== 'muerto' && W.state !== 'lejos') {
        const wd = Math.hypot(P.x - W.x, P.z - W.z);
        const a = faceTo(W.x, W.z);
        if (wd < 3.0 && Math.abs(angDiff(a, P.facing)) < 1.1) {
          A.hit = true;
          const counter = W.state === 'recupera'; // golpe justo después de su salto: el momento débil
          const dmg = 15 * (P.arm ? 0.6 : 1) * (counter ? 1.5 : 1);
          if (counter) toast('¡Contraataque!', 1);
          if (W.state === 'salta') { W.hp -= dmg; W.flash = 0.22; P.stats.hits++; showImpact(lerp(P.x, W.x, 0.75), heightAt(W.x, W.z) + 0.6, lerp(P.z, W.z, 0.75), false); sfx.thud(); bleed(W.x, heightAt(W.x, W.z) + 0.6, W.z, 12, 1.4); if (W.hp <= 0) { W.state = 'muerto'; W.t = 0; finish('win'); } } // ya saltó: lo hieres pero sigue de largo y te muerde
          else if (W.state === 'agacha') { // agachado está firme: el golpe lo hiere menos y salta sobre ti
            W.hp -= dmg * 0.5; W.flash = 0.22; P.stats.hits++; sfx.thud(); showImpact(lerp(P.x, W.x, 0.75), heightAt(W.x, W.z) + 0.6, lerp(P.z, W.z, 0.75), false);
            if (W.hp <= 0) { W.state = 'muerto'; W.t = 0; finish('win'); }
            else { W.state = 'salta'; W.t = 0; W.hasBit = false; W.missed = false; W.lungeDir = Math.atan2(P.x - W.x, P.z - W.z); }
          }
          else hurtWolf(W, dmg, 'hit', P);
        }
      }
    } else if (A.type === 'dodge') {
      const sp = (P.leg ? 5.5 : 8.5) * Math.pow(clamp(1 - A.t / A.dur, 0, 1), 1.5);
      vx = Math.sin(A.dir) * sp; vz = Math.cos(A.dir) * sp;
    }
    if (A.t >= A.dur) { if (A.type === 'thrust' && !A.hit) P.whiffT = 0.6; P.action = null; } // fallar deja un hueco
  }
  if (!P.alive || P.downT > 0 || P.sleeping) { vx = 0; vz = 0; if (!P.alive) P.deadT += dt; }
  P.x += (vx + P.kbx) * dt; P.z += (vz + P.kbz) * dt;
  P.kbx *= Math.pow(0.002, dt); P.kbz *= Math.pow(0.002, dt);
  const pr = Math.hypot(P.x, P.z); if (pr > 200) { P.x *= 200 / pr; P.z *= 200 / pr; }
  const fd = Math.hypot(P.x - FIRE.x, P.z - FIRE.z); if (fd < 1.2) { P.x = FIRE.x + (P.x - FIRE.x) / fd * 1.2; P.z = FIRE.z + (P.z - FIRE.z) / fd * 1.2; }
  if (P.energyDelay <= 0 && !P.action) P.energy = Math.min(100, P.energy + dt * (P.bleed ? 16 : 26) * (P.hunger < 25 ? 0.5 : 1) * (P.warmth < 15 ? 0.5 : 1));
  P.energy = Math.max(0, P.energy);
  P.phase += Math.hypot(vx, vz) * dt * 2.6;
  if (P.y > 0 || P.vy > 0) { P.vy -= 16 * dt; P.y = Math.max(0, P.y + P.vy * dt); if (P.y === 0) { P.vy = 0; sfx.step(); } }
  P.breath += dt * (2 + 7 * fatigue);
  const py = heightAt(P.x, P.z);
  player.position.set(P.x, py - 0.05 + P.y, P.z);
  pShadow.position.set(P.x, py + 0.04, P.z);

  const facingV = new THREE.Vector3(Math.sin(P.facing), 0, Math.cos(P.facing));
  const f = -facingV.dot(fwd), s = facingV.dot(right);
  let pose = 'normal', poseT = 0;
  if (!P.alive) pose = 'dead';
  else if (P.downT > 0 || P.sleeping) pose = 'dead'; // en el suelo o acostado
  else if (P.hurtT > 0) pose = 'hurt';
  else if (P.action?.type === 'thrust') { pose = 'thrust'; const t = P.action.t; poseT = t < 0.1 ? 0 : t < 0.22 ? (t - 0.1) / 0.12 : 1 - (t - 0.22) / (P.action.dur - 0.22); }
  else if (P.action?.type === 'dodge') pose = 'dodge';
  else if (P.bracing) pose = 'brace';
  const signal = P.signal && pose === 'normal' ? P.signal.type : null;
  drawHuman(pCtx, f, s, P.phase, clamp(Math.hypot(vx, vz) / 3, 0, 1.3), { signal, signalT: P.signal?.t || 0, pose, poseT: clamp(poseT, 0, 1), limp: P.leg > 0, armHurt: P.arm > 0 && pose === 'normal', noSpear: pose === 'thrust' || pose === 'brace', breath: P.breath, carry: P.carry, torch: P.torch > 0 && pose === 'normal', shiver: P.alive ? clamp((45 - P.warmth) / 45, 0, 1) : 0, fatigue: P.alive ? fatigue : 0, air: P.y > 0.05 });
  updateSpear3D(pose, poseT, py);
  nightVisuals(dt, py, fireRadius(), night);
  pTex.needsUpdate = true;

  // ---------------- Lobo ----------------
  for (const w of wolves) updateWolf(w, dt, night);
  updateMate(dt, night);
  drawMate(fwd, right);
  const wy = heightAt(W.x, W.z);

  // ---------------- Mamuts y fuego ----------------
  for (const M of mammoths) {
    const x = ((elapsed * 1.4 + M.off + 220) % 440) - 220;
    M.phase += dt * 1.4;
    M.m.position.set(x, heightAt(x, M.z) - 0.3, M.z);
    M.m.material.map = mamFrames[Math.floor(M.phase) % 2];
  }
  const flick = 0.85 + Math.sin(elapsed * 13) * 0.08 + Math.sin(elapsed * 7.3) * 0.07;
  const fuel01 = FIREST.fuel / 100, ember = FIREST.fuel <= 0 && FIREST.embers > 0;
  fireLight.intensity = (ember ? 3 : 8 + fuel01 * 55) * flick;
  fireLight.distance = ember ? 4 : 6 + fuel01 * 26;
  fireLight.color.setHex(ember ? 0xff4a10 : 0xff8a3c);
  flames.forEach((m, i) => { const k = (ember ? 0.12 : 0.35 + fuel01 * 0.9) * flick * (1 - i * 0.18); m.visible = FIREST.fuel > 0 || ember; m.scale.set(k, k * (1 + Math.sin(elapsed * 9 + i) * 0.12), 1); });
  for (let i = 0; i < SPARKS; i++) {
    sparkLife[i] -= dt;
    if (sparkLife[i] <= 0 && FIREST.fuel > 3) { sparkLife[i] = 1 + Math.random() * 1.5; sparkPos[i * 3] = FIRE.x + (Math.random() - 0.5) * 0.4; sparkPos[i * 3 + 1] = FIRE.y + 0.4; sparkPos[i * 3 + 2] = FIRE.z + (Math.random() - 0.5) * 0.4; }
    sparkPos[i * 3] += Math.sin(elapsed * 3 + i) * dt * 0.3; sparkPos[i * 3 + 1] += dt * 1.6;
  }
  sparkGeo.attributes.position.needsUpdate = true;
  for (let i = 0; i < BLOOD; i++) {
    if (bloodLife[i] <= 0) continue;
    bloodLife[i] -= dt;
    bloodVel[i * 3 + 1] -= 9 * dt;
    for (let a = 0; a < 3; a++) bloodPos[i * 3 + a] += bloodVel[i * 3 + a] * dt;
    const gy = heightAt(bloodPos[i * 3], bloodPos[i * 3 + 2]) + 0.02;
    if (bloodPos[i * 3 + 1] < gy) { bloodPos[i * 3 + 1] = gy; bloodVel[i * 3] = bloodVel[i * 3 + 1] = bloodVel[i * 3 + 2] = 0; }
    if (bloodLife[i] <= 0) bloodPos[i * 3 + 1] = -999;
  }
  bloodGeo.attributes.position.needsUpdate = true;
  if (impactT > 0) { impactT -= dtReal; const k = impact.userData.big ? 2.4 : 1.6; impact.scale.setScalar(k * (1.2 - impactT * 2)); impact.material.opacity = clamp(impactT * 5, 0, 1); if (impactT <= 0) impact.visible = false; }

  // ---------------- Cámara ----------------
  const engaged = ['acerca', 'agacha', 'salta', 'recupera', 'flanquea', 'aturdido', 'retrocede'].includes(W.state);
  const insideLight = Math.hypot(P.x - FIRE.x, P.z - FIRE.z) < fireRadius() * 0.85;
  const tension = fighting && W.state !== 'muerto' && P.alive && (engaged || !insideLight); // dentro de la luz, que ronde no es tensión
  mode = !P.alive ? 'Muerte' : tension ? 'Tensión' : 'Exploración';
  const vFwd = (vx * fwd.x + vz * fwd.z) / 6.2, vSide = (vx * right.x + vz * right.z) / 6.2;
  lead.dist = damp(lead.dist, clamp(-vFwd, 0, 1) * 0.22, 1.1, dt);
  lead.pitch = damp(lead.pitch, clamp(-vFwd, 0, 1) * 3, 1.1, dt);
  lead.yaw = damp(lead.yaw, tension ? 0 : -vSide * 16, 0.9, dt);
  lead.x = damp(lead.x, tension ? 0 : vx * 0.45, 1.5, dt); lead.z = damp(lead.z, tension ? 0 : vz * 0.45, 1.5, dt);
  const want = { yaw: user.yaw + lead.yaw, pitch: user.pitch + lead.pitch, dist: user.dist * (1 + lead.dist), lookY: 1.45 };
  if (tension) {
    want.pitch = 13; want.dist = clamp(wd * 0.25 + 4.5, 6, 9); want.lookY = 1.3;
    const toThreat = Math.atan2(-(W.x - P.x), -(W.z - P.z)) / DEG + 32; // tres cuartos: se ve la lanza y la fiera
    if (performance.now() - lastLook > 2500) user.yaw += angDiff(toThreat * DEG, user.yaw * DEG) / DEG * (1 - Math.exp(-1.6 * dt)); // si miras a otro lado, te deja
    want.yaw = user.yaw;
  }
  if (!P.alive) { want.pitch = 40; want.dist = 5 + P.deadT * 0.6; want.lookY = 0.4; user.yaw += dt * 6; want.yaw = user.yaw; }
  const k = tension ? 3 : 1.6;
  cam.yaw = damp(cam.yaw, want.yaw, k * 1.5, dtReal); cam.pitch = damp(cam.pitch, want.pitch, k, dtReal);
  cam.dist = damp(cam.dist, want.dist, k, dtReal); cam.lookY = damp(cam.lookY, want.lookY, k, dtReal);
  const focus = tension ? 0.15 : 0;
  camTarget.lerp(new THREE.Vector3(lerp(P.x + lead.x, W.x, focus), lerp(py, wy, focus) + cam.lookY, lerp(P.z + lead.z, W.z, focus)), 1 - Math.exp(-(tension ? 3 : 8) * dtReal));
  const yr = cam.yaw * DEG, pr2 = cam.pitch * DEG, h = Math.cos(pr2) * cam.dist;
  camera.position.set(camTarget.x + Math.sin(yr) * h, camTarget.y + Math.sin(pr2) * cam.dist, camTarget.z + Math.cos(yr) * h);
  const ground = heightAt(camera.position.x, camera.position.z) + 0.6;
  if (camera.position.y < ground) camera.position.y = ground;
  camera.lookAt(camTarget);
  if (shake > 0) { shake -= dtReal; const a = shake * 0.25; camera.position.x += (Math.random() - 0.5) * a; camera.position.y += (Math.random() - 0.5) * a; }
  sky.position.copy(camera.position);
  updateBillboards(Math.atan2(camera.position.x - camTarget.x, camera.position.z - camTarget.z));
  sun.target.position.copy(camTarget);

  // ojos que se adaptan a la oscuridad
  const nf = Math.max(clamp(1 - (nearFire - 2) / Math.max(2, fireR * 1.2), 0, 1) * Math.min(1, FIREST.fuel / 25), P.torch > 0 ? 0.55 : 0);
  const targetExp = lerp(1, lerp(3.6, 0.85, nf), night);
  exposure = damp(exposure, targetExp, targetExp > exposure ? 0.45 : 2.5, dtReal);
  renderer.toneMappingExposure = exposure;

  // sonido
  let growl = 0;
  for (const w of wolves) { const d = Math.hypot(P.x - w.x, P.z - w.z), g = w.state === 'agacha' ? 1 : w.state === 'flanquea' ? 0.7 : w.state === 'acerca' ? 0.45 : w.state === 'acecha' && d < 14 ? 0.2 : 0; growl = Math.max(growl, g * clamp(1.5 - d / 16, 0, 1)); }
  const dark = night > 0.5 && nearFire > fireR && !P.torch ? 0.25 : 0;
  const fear = !P.alive ? 0 : clamp((tension ? 0.45 : 0) + dark + (1 - P.hp / 100) * 0.6, 0, 1);
  ambience(growl, fear, dt, P.alive ? fatigue : 0);

  // interfaz: sin barras; el daño se lee en la pantalla y en el cuerpo
  flashEl.style.opacity = Math.max(0, parseFloat(flashEl.style.opacity || 0) - dtReal * 2.2);
  hurtEl.style.opacity = clamp((1 - P.hp / 100) * 1.1 + (P.bleed ? 0.15 + Math.sin(elapsed * 6) * 0.08 : 0), 0, 0.95);
  renderer.domElement.style.filter = fatigue > 0.05 ? `saturate(${1 - fatigue * 0.65})` : '';
  document.getElementById('mode').textContent = mode;
  document.getElementById('mode').className = tension ? 'tension' : '';
  document.getElementById('vignette').style.opacity = tension ? 0.7 : 0;
  document.getElementById('time').textContent = clockN.t < NIGHT.dusk ? 'Atardecer' : clockN.t < NIGHT.dawnAt ? 'Noche' : 'Amanecer';
  document.getElementById('bar-hp').style.width = `${Math.max(0, P.hp)}%`;
  document.getElementById('bar-en').style.width = `${P.energy}%`;
  document.getElementById('bar-wolf').style.width = `${Math.max(0, W.hp / WOLF_HP * 100)}%`;
  document.getElementById('bar-state').textContent = `Lobos: ${wolves.map((w) => `${w.state}${present(w) ? `→${w.prey === K ? NAME : 'tú'}` : ''}`).join(' · ')}`;
  document.getElementById('bar-mate').style.width = `${Math.max(0, K.hp)}%`;
  document.getElementById('bar-fear').style.width = `${K.fear * 100}%`;
  document.getElementById('bar-order').textContent = `${NAME}: ${K.alive ? (K.panic > 0 ? 'pánico' : K.order) : 'muerto'} · ramas ${K.carry}`;
  document.getElementById('bar-warm').style.width = `${P.warmth}%`;
  document.getElementById('bar-food').style.width = `${P.hunger}%`;
  document.getElementById('bar-fuel').style.width = `${FIREST.fuel}%`;
  frostEl.style.opacity = P.alive ? clamp((60 - P.warmth) / 60, 0, 0.9) : 0;
  hungerEl.style.opacity = P.alive ? clamp((25 - P.hunger) / 25, 0, 0.6) * (0.7 + Math.sin(elapsed * 2) * 0.3) : 0;
  if (toastT > 0) { toastT -= dtReal; if (toastT <= 0) document.getElementById('toast').classList.remove('on'); }
}

// el lobo reacciona a las estocadas: si no ve peligro real, salta hacia atrás
function wolfSeesThrust(W, A) {
  const wd = Math.hypot(A.x - W.x, A.z - W.z);
  if (['acecha', 'acerca', 'flanquea'].includes(W.state) && wd < 4.5 && Math.random() < 0.55) {
    const a = Math.atan2(W.x - A.x, W.z - A.z);
    W.vx = Math.sin(a) * 10; W.vz = Math.cos(a) * 10; W.state = 'retrocede'; W.t = 0.4;
  }
}
function crouch(W, tell) { W.state = 'agacha'; W.t = 0; W.tell = tell; W.feint = false; }
const ATTACKING = ['acerca', 'agacha', 'salta'];
// elige presa: el que está solo, a oscuras, herido o sangrando
function choosePrey(W) {
  let best = P, bs = -1e9;
  for (const A of [P, K]) {
    if (!A.alive) continue;
    const d = Math.hypot(A.x - W.x, A.z - W.z), other = A === P ? K : P;
    const alone = other.alive ? Math.min(1, Math.hypot(A.x - other.x, A.z - other.z) / 15) : 1;
    const sc = -d * 0.15 + (inLight(A) ? 0 : 3) + alone * 2 + (1 - A.hp / 100) * 2.5 + (A.bleed > 0 ? 1.5 : 0) + (A.downT > 0 ? 2 : 0) + (A === W.prey ? 1 : 0)
      - (wolves.some((o) => o !== W && present(o) && o.prey === A) ? 3 : 0); // la manada se reparte
    if (sc > bs) { bs = sc; best = A; }
  }
  return best;
}

function updateWolf(W, dt, night) {
  W.t += dt; W.flash -= dt; W.cooldown -= dt; W.retarget -= dt;
  if (!W.prey || !W.prey.alive) W.prey = choosePrey(W);
  if (W.retarget <= 0 && ['merodea', 'acecha', 'retrocede'].includes(W.state)) { W.prey = choosePrey(W); W.retarget = 2.5 + Math.random() * 2; }
  const T = W.prey; // a quién caza
  const wd = Math.hypot(T.x - W.x, T.z - W.z);
  const toP = Math.atan2(T.x - W.x, T.z - W.z);
  const fR = fireRadius();
  // dentro de la luz estás a salvo; con antorcha, a medias
  const preyByFire = Math.hypot(T.x - FIRE.x, T.z - FIRE.z) < fR * 0.85;
  const torchScare = (T.torch || 0) > 0 && wd < 3.5;
  const facingW = faceFrom(T, W.x, W.z);
  // ¿la lanza firme le apunta? entonces no se lanza de frente
  const guarded = T.bracing && Math.abs(angDiff(facingW, T.facing)) < 0.6;
  const wary = W.impaled > 0 && T.bracing;
  const backTurned = Math.abs(angDiff(facingW, T.facing)) > 1.8; // le da la espalda
  // en manada se turnan: mientras uno ataca, el otro rodea, salvo que la presa le dé la espalda
  const partnerBusy = wolves.some((o) => o !== W && o.prey === T && ATTACKING.includes(o.state));
  const tellRange = () => (night > 0.5 ? 0.4 + Math.random() * 0.25 : 0.5 + Math.random() * 0.3);
  // castiga errores: estocada al aire cerca de él = mordida casi sin aviso
  if (T.whiffT > 0 && wd < 4.5 && ['acecha', 'acerca', 'flanquea', 'recupera', 'retrocede'].includes(W.state) && T.alive) { T.whiffT = 0; crouch(W, 0.2); }
  let tx = W.x, tz = W.z, sp = 0, pose = 'walk', faceP = false;
  const goto = (x, z, s) => { tx = x; tz = z; sp = s; };

  switch (W.state) {
    case 'merodea': {
      if (clockN.t > NIGHT.dusk * 0.7 && T.alive) {
        // de noche te huele y se acerca, sin entrar a la luz
        const a2 = Math.atan2(W.z - T.z, W.x - T.x);
        goto(T.x + Math.cos(a2) * 20, T.z + Math.sin(a2) * 20, 2.6);
      } else {
        if (W.tx === undefined || W.t > 6) { W.t = 0; W.tx = W.home.x + (Math.random() - 0.5) * 30; W.tz = W.home.y + (Math.random() - 0.5) * 30; }
        goto(W.tx, W.tz, 1.6);
      }
      if (wd < 30 && T.alive && clockN.t > NIGHT.dusk * 0.7) { W.state = 'acecha'; W.t = 0; W.cooldown = 2.5 + W.i * 2; }
      break;
    }
    case 'acecha': { // rodea a distancia y espera su momento
      if (!T.alive) { W.state = 'merodea'; break; }
      W.angle += dt * 0.4 * (W.i ? -1 : 1);
      const r = preyByFire ? fR + 2.5 : 10;
      const cx = preyByFire ? FIRE.x : T.x, cz = preyByFire ? FIRE.z : T.z;
      if (W.t < 0.1) W.angle = Math.atan2(W.z - cz, W.x - cx);
      goto(cx + Math.cos(W.angle) * r, cz + Math.sin(W.angle) * r, 3.4);
      if ((W.cooldown <= 0 || (backTurned && W.cooldown < 1)) && !preyByFire && wd < 16 && (!partnerBusy || (backTurned && Math.random() < dt * 0.4))) { W.state = 'acerca'; W.t = 0; } // en pareja, casi siempre espera su turno
      if (wd > 40) { W.state = 'merodea'; W.t = 0; }
      if (torchScare) { W.state = 'retrocede'; W.t = 0.3; }
      break;
    }
    case 'acerca': { // se acerca de frente, gruñendo
      faceP = true;
      goto(T.x - Math.sin(toP) * 4.2, T.z - Math.cos(toP) * 4.2, 3.2);
      if ((guarded || wary) && wd < 7) { W.state = 'flanquea'; W.t = 0; W.flank = Math.random() < 0.5 ? 1 : -1; W.flanks++; break; }
      if (backTurned && wd < 6.5 && !partnerBusy) { crouch(W, 0.3); break; } // por la espalda: casi sin aviso
      if (wd < 5) { crouch(W, tellRange()); W.feint = Math.random() < 0.15; }
      if (preyByFire) { W.state = 'acecha'; W.t = 0; W.cooldown = 3; }
      if (W.t > 5) { W.state = 'acecha'; W.t = 0; W.cooldown = 1; }
      break;
    }
    case 'agacha': { // la señal: se agacha, orejas atrás, lomo erizado
      pose = 'crouch'; faceP = true;
      const tell = W.tell ?? 0.7;
      if (W.t > tell) {
        if (W.feint) { W.state = 'retrocede'; W.t = 0; }
        else if ((guarded || wary) && T.braceT >= 0.25) { W.state = 'flanquea'; W.t = 0; W.flank = Math.random() < 0.5 ? 1 : -1; W.flanks++; } // vio la lanza con tiempo: no salta
        else {
          W.state = 'salta'; W.t = 0; W.hasBit = false; W.missed = false;
          // apunta a donde va a estar, no a donde está
          const lx = T.x + Math.sin(T.facing) * T.speed * 0.25, lz = T.z + Math.cos(T.facing) * T.speed * 0.25;
          W.lungeDir = Math.atan2(lx - W.x, lz - W.z);
        }
      }
      break;
    }
    case 'flanquea': { // ve la lanza: rodea buscando un costado, o espera a que se canse
      faceP = true;
      const a = Math.atan2(W.z - T.z, W.x - T.x) + W.flank * dt * 1.5;
      goto(T.x + Math.cos(a) * 4.6, T.z + Math.sin(a) * 4.6, 5.5);
      if (W.flanks >= 3) { W.state = 'retrocede'; W.t = 0; W.flanks = 0; break; } // no encuentra hueco: se retira un momento
      if (!guarded && !wary && wd < 6 && W.t > 0.25) crouch(W, backTurned ? 0.3 : 0.4); // encontró un hueco: ataca rápido
      else if (W.t > 2.6) { W.state = 'retrocede'; W.t = 0; }
      else if (W.t > 1.3 && Math.random() < dt * 0.8) W.flank *= -1; // cambia de lado para engañar
      break;
    }
    case 'salta': {
      pose = 'lunge';
      const v = 11;
      // al inicio del salto corrige el rumbo: esquivar antes de tiempo no sirve
      if (W.t < 0.18) W.lungeDir += clamp(angDiff(toP, W.lungeDir), -5 * dt, 5 * dt);
      W.vx = Math.sin(W.lungeDir) * v; W.vz = Math.cos(W.lungeDir) * v;
      // muerde a su presa; al otro solo si se le atraviesa de lleno
      for (const A of [T, T === P ? K : P]) {
        if (W.hasBit || !A.alive || Math.hypot(A.x - W.x, A.z - W.z) >= (A === T ? 1.35 : 0.75)) continue;
        W.hasBit = true;
        const facing = Math.abs(angDiff(faceFrom(A, W.x, W.z), A.facing)) < 0.5;
        if (A.iframes > 0 || A.y > 0.55) { A.dodged++; if (A === P) toast(P.y > 0.55 ? '¡Lo saltaste!' : '¡Esquivado!', 0.8); }
        else if (A.bracing && facing) {
          if (A === P) { P.stats.blocked++; toast('¡Se clavó en tu lanza!', 1.2); } else say(`¡Se clavó en la lanza de ${NAME}!`, 1.4);
          A.energy -= 12; W.impaled = (W.impaled || 0) + 1; hurtWolf(W, 20, 'impale', A);
          if (Math.random() < 0.35) { A.hp -= 8; A.hurtT = 0.3; sfx.bite(); if (A === P) { flashEl.style.opacity = 0.4; toast('Se clavó, pero alcanzó a morderte', 1.4); if (P.hp <= 0) die(); } else if (K.hp <= 0) mateDies(); }
          return;
        }
        else if (A === P) hurtPlayer(night > 0.5 ? 24 : 20, W.x, W.z);
        else hurtMate(night > 0.5 ? 24 : 20, W);
      }
      if (W.t > 0.42) { W.state = 'recupera'; W.t = 0; W.missed = !W.hasBit || T.dodged > (W.dodgedSeen || 0); W.dodgedSeen = T.dodged; }
      break;
    }
    case 'recupera': { // tras el salto queda expuesto un momento
      faceP = true;
      W.vx *= Math.pow(0.001, dt); W.vz *= Math.pow(0.001, dt);
      // si falló, a veces vuelve a morder enseguida
      if (W.missed && W.combo < 1 && W.t > 0.15 && wd < 4 && Math.random() < 0.45) { W.combo++; crouch(W, 0.22); break; }
      if (W.t > 0.6) { W.state = 'retrocede'; W.t = 0; W.combo = 0; }
      break;
    }
    case 'aturdido': {
      W.vx *= Math.pow(0.01, dt); W.vz *= Math.pow(0.01, dt);
      if (W.t > 1.4) { W.state = 'retrocede'; W.t = 0; }
      break;
    }
    case 'retrocede': {
      goto(T.x - Math.sin(toP) * 9, T.z - Math.cos(toP) * 9, 4.5);
      if (W.t > 1.3) { W.state = 'acecha'; W.t = 0; W.cooldown = (night > 0.5 ? 0.8 : 1.3) + Math.random() * 1.2; }
      break;
    }
    case 'huye': {
      goto(W.x + Math.sin(toP + Math.PI) * 20, W.z + Math.cos(toP + Math.PI) * 20, 6);
      if (W.t > 0.3 && !W.fled) { W.fled = true; finish('fled'); }
      if (W.t > 8) { W.state = 'lejos'; }
      break;
    }
    case 'muerto': pose = 'dead'; W.vx *= Math.pow(0.001, dt); W.vz *= Math.pow(0.001, dt); break;
    case 'se va': { // se aleja y desaparece en la oscuridad
      goto(W.x - Math.sin(toP) * 30, W.z - Math.cos(toP) * 30, 3);
      if (W.t > 12 || wd > 60) W.state = 'lejos';
      break;
    }
    case 'lejos': W.x = 999; W.z = 999; break;
  }

  if (sp > 0) {
    const dx = tx - W.x, dz = tz - W.z, l = Math.hypot(dx, dz);
    const v = l > 0.4 ? sp : 0;
    W.vx = damp(W.vx, l > 0 ? (dx / l) * v : 0, 5, dt); W.vz = damp(W.vz, l > 0 ? (dz / l) * v : 0, 5, dt);
  } else if (!['salta', 'recupera', 'aturdido', 'muerto'].includes(W.state)) {
    W.vx = damp(W.vx, 0, 6, dt); W.vz = damp(W.vz, 0, 6, dt);
  }
  if (W.state !== 'muerto' && W.state !== 'lejos') {
    // no atraviesa a nadie ni entra al fuego
    for (const A of [P, K]) {
      const d = Math.hypot(A.x - W.x, A.z - W.z);
      if (W.state !== 'salta' && d < 1.6 && A.alive) { const a = Math.atan2(A.x - W.x, A.z - W.z); W.vx -= Math.sin(a) * 3; W.vz -= Math.cos(a) * 3; }
    }
    for (const o of wolves) if (o !== W && present(o)) { const d = Math.hypot(o.x - W.x, o.z - W.z); if (d < 1.8 && d > 0) { W.vx += (W.x - o.x) / d * 2; W.vz += (W.z - o.z) / d * 2; } }
  }
  const fdw = Math.hypot(W.x - FIRE.x, W.z - FIRE.z);
  const repel = FIREST.fuel > 0 ? fR : FIREST.embers > 0 ? 2.5 : 0;
  const pd = Math.hypot(P.x - W.x, P.z - W.z);
  if (P.torch > 0 && W.state !== 'muerto' && W.state !== 'salta' && pd < 3) { const a = Math.atan2(P.x - W.x, P.z - W.z); W.vx -= Math.sin(a) * 60 * dt; W.vz -= Math.cos(a) * 60 * dt; } // la antorcha lo mantiene a raya
  if (fdw < repel && W.state !== 'muerto') { const a = Math.atan2(W.x - FIRE.x, W.z - FIRE.z); W.vx += Math.sin(a) * 6 * dt * 10; W.vz += Math.cos(a) * 6 * dt * 10; }
  W.x += W.vx * dt; W.z += W.vz * dt;
  const wspeed = Math.hypot(W.vx, W.vz);
  W.phase += wspeed * dt * 3;
  const wy = heightAt(W.x, W.z);
  W.mesh.position.set(W.x, wy - 0.05, W.z); W.shadow.position.set(W.x, wy + 0.04, W.z);
  W.mesh.visible = W.shadow.visible = W.state !== 'lejos';
  const sx = faceP || W.state === 'salta' ? (T.x - W.x) * right.x + (T.z - W.z) * right.z : W.vx * right.x + W.vz * right.z;
  if (Math.abs(sx) > 0.15 && W.state !== 'muerto') W.dir = Math.sign(sx);
  W.mesh.scale.x = W.dir;
  W.mat.map = pose === 'walk' ? wolfTx.walk[wspeed > 0.3 ? Math.floor(W.phase) % 4 : 0] : wolfTx[pose];
  W.mat.emissiveMap = wolfEyes[pose];
  W.mat.emissiveIntensity = W.state === 'muerto' ? 0 : Math.max(night * 3, pose === 'crouch' ? 1.2 : 0);
  W.mat.color.setScalar(W.flash > 0 ? 3 : 1);
}

// ---------- Compañero: te sigue y obedece gestos, pero tiene miedo y voluntad propia ----------
function updateMate(dt, night) {
  K.sayT -= dt;
  if (!K.alive) { K.deadT += dt; return; }
  K.iframes -= dt; K.hurtT -= dt; K.downT -= dt; K.whiffT -= dt; K.atkCd -= dt;
  K.leg = Math.max(0, K.leg - dt); K.arm = Math.max(0, K.arm - dt);
  if (K.bleed > 0) { K.bleed = Math.max(0, K.bleed - dt); K.hp -= dt * 0.7; if (Math.random() < dt * 4) bleed(K.x, heightAt(K.x, K.z) + 0.9, K.z, 1, 0.2); if (K.hp <= 0) { mateDies('desangrado'); return; } }
  const lit = inLight(K), fireD = Math.hypot(K.x - FIRE.x, K.z - FIRE.z);
  if (fireD < Math.min(4, fireRadius())) K.hp = Math.min(100, K.hp + dt * 1.2);
  // la fiera más cercana y la que lo caza a él
  let nw = null, nd = 1e9;
  for (const w of wolves) if (present(w)) { const d = Math.hypot(w.x - K.x, w.z - K.z); if (d < nd) { nd = d; nw = w; } }
  const hunter = wolves.find((w) => w.prey === K && ['acerca', 'agacha', 'salta', 'flanquea'].includes(w.state));
  const pd = Math.hypot(P.x - K.x, P.z - K.z);
  // miedo: fieras cerca, oscuridad, heridas; lo calma estar contigo y en la luz
  const youFight = P.alive && pd < 7 && wolves.some((w) => w.prey === P && FIGHT_STATES.has(w.state)); // pelear a tu lado le da valor
  const tf = (nw ? clamp(1 - nd / 14, 0, 1) * 0.45 : 0) + (night > 0.5 && !lit ? 0.15 : 0) + (1 - K.hp / 100) * 0.6 + (hunter ? 0.15 : 0) + (K.leg ? 0.1 : 0)
    - (P.alive && pd < 6 ? 0.2 : 0) - (youFight ? 0.15 : 0) - (lit ? 0.15 : 0) + (!P.alive ? 0.5 : 0) + (wolves.filter(present).length > 1 ? 0.1 : 0);
  K.fear = damp(K.fear, clamp(tf, 0, 1), 1.5, dt);
  // avisa cuando ve lobos (de noche ve sus ojos de lejos): si duermes, te despierta
  if (nw && nd < 40 && !WP.warned && night > 0.3) {
    WP.warned = true; K.stats.warns++; sfx.shout();
    if (P.sleeping) wake(`${NAME} te despierta: ¡lobos!`); else say(`${NAME} grita: ¡lobos!`, 2);
  }
  // pánico: huye solo, le ordenes lo que le ordenes
  if (K.panic <= 0 && (K.hp < 28 || K.fear > 0.92) && nw && nd < 12) { K.panic = 4 + Math.random() * 3; say(`¡${NAME} huye aterrado!`, 1.8); }
  K.panic = Math.max(0, K.panic - dt);
  // recibe el gesto
  if (K.pending && (K.pending.t -= dt) <= 0) {
    const o = K.pending.type; K.pending = null; sfx.grunt();
    if (o === 'attack' && !nw) { say(`${NAME}: no hay nada que atacar`, 1.6); K.order = 'follow'; }
    else if (o === 'attack' && K.fear > 0.72) { K.stats.refused++; K.order = 'wait'; K.hold = { x: K.x, z: K.z }; say(`${NAME} no se atreve: tiene miedo`, 2); }
    else {
      K.order = o; if (o === 'wait') K.hold = { x: K.x, z: K.z };
      say(`${NAME} ${o === 'wait' && Math.hypot(K.x - FIRE.x, K.z - FIRE.z) < 4.5 ? 'cuida el fuego' : ORDER_SAY[o]}`, 1.6);
    }
  }
  if (K.order === 'attack' && K.fear > 0.88 && K.panic <= 0) { K.order = 'wait'; K.hold = { x: K.x, z: K.z }; K.stats.refused++; say(`${NAME} retrocede: tiene miedo`, 1.8); }
  const order = K.panic > 0 ? 'flee' : K.order;
  const near = (x, z, r) => { let best = null, bd = r; for (const b of branches) if (!b.taken) { const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } } return best; };
  let tx = K.x, tz = K.z, sp = 0, face = null, brace = false;
  const goTo = (x, z, s, stop = 0.6) => { tx = x; tz = z; sp = Math.hypot(x - K.x, z - K.z) > stop ? s : 0; };
  switch (order) {
    case 'follow': {
      // detrás, a un costado; con fieras cerca se abre a tu lado para no estorbar
      let back = P.facing + Math.PI + 0.7, r = 2.4;
      if (nw && nd < 14) { const th = Math.atan2(nw.x - P.x, nw.z - P.z), side = angDiff(Math.atan2(K.x - P.x, K.z - P.z), th) > 0 ? 1 : -1; back = th + side * 1.7; r = 3.4; }
      const fx = P.x + Math.sin(back) * r, fz = P.z + Math.cos(back) * r, d = Math.hypot(fx - K.x, fz - K.z);
      // de paso recoge ramas cercanas, si no hay peligro
      const br = !nw && K.carry < 3 && pd < 9 ? near(K.x, K.z, 4) : null;
      if (br) { goTo(br.x, br.z, 3.4, 0.3); if (Math.hypot(br.x - K.x, br.z - K.z) < 0.9) { br.taken = true; br.m.visible = false; K.carry++; sfx.snap(); } }
      else goTo(fx, fz, d > 7 ? 6.3 : clamp(P.speed + 0.8, 2.6, 6.3), 0.9);
      if (nw && nd < 7) face = nw; // a tu lado, mirando a la fiera
      // si te atacan junto a él, ayuda sin que se lo pidas: pica al lobo cuando queda expuesto
      if (nw && nd < 3.2 && nw.prey === P && ['recupera', 'aturdido'].includes(nw.state) && K.fear < 0.6 && K.atkCd <= 0 && !K.act && K.energy > 20 && K.downT <= 0) {
        face = nw; K.facing = faceFrom(K, nw.x, nw.z); K.act = { t: 0, dur: 0.55, hit: false, tgt: nw }; K.atkCd = 1.4 + Math.random(); K.energy -= 14; sfx.whoosh();
      }
      break;
    }
    case 'wait': {
      const h = K.hold || { x: K.x, z: K.z };
      const atFire = Math.hypot(h.x - FIRE.x, h.z - FIRE.z) < 4.5;
      goTo(h.x, h.z, 3.2);
      if (atFire && !nw && (FIREST.fuel > 0 || FIREST.embers > 0)) { // cuida el fuego: echa leña y recoge la que está cerca de la luz
        if (K.carry > 0 && FIREST.fuel < 75) goTo(FIRE.x + (K.x - FIRE.x) / Math.max(fireD, 0.1) * 1.8, FIRE.z + (K.z - FIRE.z) / Math.max(fireD, 0.1) * 1.8, 3.2, 0.3);
        else if (K.carry < 2 && FIREST.fuel < 88) { const br = near(FIRE.x, FIRE.z, Math.max(fireRadius() + 6, 16)); /* se asoma un poco a la oscuridad: ahí es vulnerable */ if (br) { goTo(br.x, br.z, 3.2, 0.3); if (Math.hypot(br.x - K.x, br.z - K.z) < 0.9) { br.taken = true; br.m.visible = false; K.carry++; sfx.snap(); } } }
      }
      if (nw && nd < 9) face = nw;
      break;
    }
    case 'attack': {
      const tgt = wolves.filter(present).sort((a, b) => (a.prey === P ? -5 : 0) + Math.hypot(a.x - K.x, a.z - K.z) - ((b.prey === P ? -5 : 0) + Math.hypot(b.x - K.x, b.z - K.z)))[0];
      if (!tgt) { K.order = 'follow'; break; }
      const a = Math.atan2(K.x - tgt.x, K.z - tgt.z), d = Math.hypot(tgt.x - K.x, tgt.z - K.z);
      goTo(tgt.x + Math.sin(a) * 2.3, tgt.z + Math.cos(a) * 2.3, 5.4, 0.4); face = tgt;
      // golpea cuando la fiera está distraída con otro o expuesta tras saltar
      const opening = tgt.prey !== K || ['recupera', 'aturdido', 'retrocede'].includes(tgt.state);
      if (d < 3.1 && K.atkCd <= 0 && !K.act && K.energy > 15 && opening && K.downT <= 0) {
        K.act = { t: 0, dur: K.arm ? 0.7 : 0.55, hit: false, tgt }; K.atkCd = 1.0 + Math.random() * 0.9; K.energy -= 14; sfx.whoosh(); wolfSeesThrust(tgt, K);
      }
      break;
    }
    case 'flee': {
      if (FIREST.fuel > 0) { const a = Math.atan2(K.x - FIRE.x, K.z - FIRE.z); goTo(FIRE.x + Math.sin(a) * 2.2, FIRE.z + Math.cos(a) * 2.2, 6.3); }
      else if (nw) { const a = Math.atan2(K.x - nw.x, K.z - nw.z); goTo(K.x + Math.sin(a) * 10, K.z + Math.cos(a) * 10, 6.3); }
      if (nw && nd < 4 && K.panic <= 0) face = nw;
      break;
    }
  }
  // defensa propia: es humano, no un muro. A veces levanta la lanza justo a tiempo, a veces antes (y el lobo lo rodea), a veces nunca
  let slowTurn = false;
  if (hunter && K.panic <= 0) {
    face = hunter;
    if (hunter.state === 'acerca') { if (K.early == null) K.early = Math.random() < 0.35; brace = K.early && Math.hypot(hunter.x - K.x, hunter.z - K.z) < 6; }
    else if (hunter.state === 'agacha') { if (K.braceAt == null) { const r = Math.random() + K.fear * 0.25; K.braceAt = r < 0.45 ? (hunter.tell ?? 0.6) - 0.12 - Math.random() * 0.1 : r < 0.7 ? 0.02 : 99; } brace = hunter.t >= K.braceAt; }
    else if (hunter.state === 'salta') brace = K.braceAt != null && K.braceAt < 50;
    else if (hunter.state === 'flanquea') { brace = K.bracing && Math.random() > dt * (0.5 + K.fear); slowTurn = true; K.braceAt = null; } // lo rodea: gira tarde y a veces baja la guardia
  } else { K.braceAt = null; K.early = null; }
  const wasBr = K.bracing;
  K.bracing = brace && !K.act && K.downT <= 0 && K.energy > (wasBr ? 0 : 20);
  if (K.bracing && !wasBr) K.braceT = 0;
  if (K.bracing) { K.braceT += dt; K.energy -= dt * 5; }
  // movimiento
  const fatigue = clamp(1 - K.energy / 70, 0, 1);
  let target = sp * (K.leg ? 0.55 : 1) * (1 - 0.25 * fatigue) * (1 - 0.06 * K.carry);
  if (K.bracing) target = Math.min(target, 1.1);
  if (K.downT > 0) target = 0;
  K.speed = damp(K.speed, target, 10, dt);
  const dirA = Math.atan2(tx - K.x, tz - K.z);
  const turn = slowTurn ? 1.1 : 4;
  if (face && (K.bracing || Math.hypot(face.x - K.x, face.z - K.z) < 5 || target < 0.5)) K.facing += clamp(angDiff(faceFrom(K, face.x, face.z), K.facing), -turn * dt, turn * dt);
  else if (target > 0.3) K.facing += angDiff(dirA, K.facing) * Math.min(1, dt * 10);
  let vx = target > 0 ? Math.sin(dirA) * K.speed : 0, vz = target > 0 ? Math.cos(dirA) * K.speed : 0;
  if (target > 4.5) { K.energy -= dt * 5; }
  if (K.act) {
    const A = K.act; A.t += dt;
    const lunge = A.t > 0.1 && A.t < 0.28 ? 4 : 0;
    vx = vx * 0.3 + Math.sin(K.facing) * lunge; vz = vz * 0.3 + Math.cos(K.facing) * lunge;
    const w = A.tgt;
    if (!A.hit && A.t > 0.12 && A.t < 0.32 && present(w) && Math.hypot(w.x - K.x, w.z - K.z) < 3 && Math.abs(angDiff(faceFrom(K, w.x, w.z), K.facing)) < 1.1) {
      A.hit = true;
      const counter = w.state === 'recupera';
      if (w.state === 'salta' || w.state === 'agacha') { w.hp -= 7; w.flash = 0.22; sfx.thud(); if (w.hp <= 0) { w.state = 'muerto'; w.t = 0; K.stats.kills++; finish('win', K); } }
      else { hurtWolf(w, 12 * (K.arm ? 0.6 : 1) * (counter ? 1.5 : 1), 'hit', K); if (w.state !== 'muerto' && Math.random() < 0.6) { w.prey = K; } } // herido, se vuelve contra él
    }
    if (A.t >= A.dur) { if (!A.hit) K.whiffT = 0.6; K.act = null; }
  }
  if (K.downT > 0) { vx = 0; vz = 0; }
  K.x += (vx + K.kbx) * dt; K.z += (vz + K.kbz) * dt;
  K.kbx *= Math.pow(0.002, dt); K.kbz *= Math.pow(0.002, dt);
  // no se encima contigo ni entra al fuego
  const dp = Math.hypot(K.x - P.x, K.z - P.z); if (dp < 0.9 && dp > 0) { K.x = P.x + (K.x - P.x) / dp * 0.9; K.z = P.z + (K.z - P.z) / dp * 0.9; }
  const fd = Math.hypot(K.x - FIRE.x, K.z - FIRE.z); if (fd < 1.2) { K.x = FIRE.x + (K.x - FIRE.x) / fd * 1.2; K.z = FIRE.z + (K.z - FIRE.z) / fd * 1.2; }
  if (!K.act && !K.bracing) K.energy = Math.min(100, K.energy + dt * (K.bleed ? 14 : 22));
  K.energy = Math.max(0, K.energy);
  // echa leña al pasar junto al fuego
  if (fd < 2.7 && K.carry > 0 && FIREST.fuel < 90 && (FIREST.fuel > 0 || FIREST.embers > 0)) {
    FIREST.fuel = Math.min(100, FIREST.fuel + K.carry * 16); FIREST.embers = 0; K.stats.ramas += K.carry; K.carry = 0; sfx.logs();
    for (let i = 0; i < SPARKS; i++) sparkLife[i] = Math.random() * 0.3;
    if (!P.sleeping) say(`${NAME} echó leña al fuego`, 1.4);
  }
  K.phase += Math.hypot(vx, vz) * dt * 2.6;
  K.breath += dt * (2 + 7 * fatigue + 4 * K.fear);
  K.fatigue = fatigue; K.vel = Math.hypot(vx, vz);
}
function drawMate(fwd, right) {
  const ky = heightAt(K.x, K.z);
  mate.position.set(K.x, ky - 0.05, K.z); kShadow.position.set(K.x, ky + 0.04, K.z);
  const fv = new THREE.Vector3(Math.sin(K.facing), 0, Math.cos(K.facing));
  let pose = 'normal', poseT = 0;
  if (!K.alive || K.downT > 0) pose = 'dead';
  else if (K.hurtT > 0) pose = 'hurt';
  else if (K.act) { pose = 'thrust'; const t = K.act.t; poseT = clamp(t < 0.1 ? 0 : t < 0.22 ? (t - 0.1) / 0.12 : 1 - (t - 0.22) / (K.act.dur - 0.22), 0, 1); }
  else if (K.bracing) pose = 'brace';
  drawHuman(kCtx, -fv.dot(fwd), fv.dot(right), K.phase, clamp((K.vel || 0) / 3, 0, 1.3), {
    pose, poseT, pal: K_PAL, band: '#b0482c', limp: K.leg > 0, armHurt: K.arm > 0 && pose === 'normal', breath: K.breath, carry: K.carry,
    fatigue: K.alive ? K.fatigue || 0 : 0, shiver: K.alive && pose !== 'dead' ? clamp((K.fear - 0.45) * 0.9, 0, 0.5) : 0, // el miedo se le ve: tiembla
  });
  kTex.needsUpdate = true;
}

function frame() {
  const dt = Math.min(0.1, clock.getDelta()); // con pocos cuadros por segundo el juego no se pone en cámara lenta
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
reset();
camTarget.set(P.x, heightAt(P.x, P.z) + 1.45, P.z);
requestAnimationFrame(frame);
window.__clan = { sim: (sec, fn) => { for (let t = 0; t < sec; t += 1 / 30) { if (fn && fn() === false) break; update(1 / 30); } }, BED, WP, clockN, FIREST, branches, P, W, K, wolves, giveOrder, callWolf, user, setTime: (i) => { timeIdx = i; timeT = i; }, callWolf, press, keys, reset };
