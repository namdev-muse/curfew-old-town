// Curfew in the Old Town v0.5.1 — 3D moonlit stealth puzzle.
// Step the night porter one cobble at a time, deliver every parcel
// to its marked door, reach the town gate, and stay out of the
// watchmen's lantern light. Three.js 0.160.0 via unpkg import map;
// sim in physics.js.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  VERSION, LEVELS, SEALED_STREETS, DIRS, DIR_ORDER, WAIT, THROW,
  initialState, step, guardsAt, guardsOf, visionCells, legalActions,
  inShadow, bellCountdown, pebbleThrow,
} from './physics.js?v=0.5.1';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const UNLOCK_ALL = params.get('unlock') === '1';

// ---------- settings + progress ----------
const settings = Object.assign(
  { shake: 60, flash: false, volume: 70, muted: false },
  JSON.parse(localStorage.getItem('curfew-old-town-settings') || '{}'));
const progress = Object.assign({ best: {}, last: 1 },
  JSON.parse(localStorage.getItem('curfew-old-town-progress') || '{}'));
function saveSettings() {
  localStorage.setItem('curfew-old-town-settings', JSON.stringify(settings));
}
function saveProgress() {
  localStorage.setItem('curfew-old-town-progress', JSON.stringify(progress));
}

// ---------- audio: synthesized night sounds ----------
let audio = null;
function ensureAudio() {
  if (audio) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = settings.muted ? 0 : settings.volume / 100 * 0.9;
  master.connect(ctx.destination);
  audio = { ctx, master };
}
function tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
  if (!audio) return;
  const { ctx, master } = audio;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + 0.05);
}
function noiseBurst(dur, freq, gain = 0.15, delay = 0) {
  if (!audio) return;
  const { ctx, master } = audio;
  const t = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter); filter.connect(g); g.connect(master); src.start(t);
}
const sfx = {
  step() { noiseBurst(0.09, 700, 0.10); tone(96, 0.09, 'sine', 0.05); },
  wait() { noiseBurst(0.22, 420, 0.045); },
  denied() { tone(82, 0.13, 'triangle', 0.16, 58); noiseBurst(0.06, 500, 0.08); },
  knock() { tone(180, 0.07, 'triangle', 0.18); tone(165, 0.07, 'triangle', 0.18, null, 0.13); },
  delivered() { sfx.knock(); tone(659, 0.32, 'sine', 0.14, null, 0.3); tone(988, 0.42, 'sine', 0.12, null, 0.44); },
  caught() {
    tone(1560, 0.5, 'sine', 0.16, 1180); tone(1560, 0.34, 'sine', 0.13, 1240, 0.42);
    tone(196, 0.9, 'triangle', 0.2, null, 0.1);
  },
  spent() { tone(392, 1.1, 'sine', 0.2); tone(392, 1.3, 'sine', 0.16, null, 0.65); },
  home() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'sine', 0.14, null, i * 0.13));
    tone(262, 1.2, 'sine', 0.12, null, 0.1);
  },
  tick() { tone(880, 0.05, 'sine', 0.05); },
  patrol() { noiseBurst(0.05, 900, 0.03); },
  pebble() { noiseBurst(0.07, 2400, 0.12); tone(2100, 0.09, 'sine', 0.06, 1500, 0.05); noiseBurst(0.05, 1800, 0.07, 0.12); },
  bell() { tone(196, 1.6, 'sine', 0.22); tone(294, 1.2, 'sine', 0.1, null, 0.02); tone(392, 0.9, 'sine', 0.05, null, 0.04); },
};

// ---------- renderer / scene ----------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141a3d);
scene.fog = new THREE.Fog(0x141a3d, 30, 72);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 160);
// Selective bloom (M5 PEAK pass): threshold high so only lantern
// glass, lit windows and the moon halo bloom — cobbles and UI
// markers stay crisp and exact.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(480, 270), 0.38, 0.55, 0.82);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
// Adaptive quality (M5): if frames run slow (software GL, old
// GPU), bloom switches off and the lantern halos carry the glow.
let bloomEnabled = true;
let frameEma = 0.016;
let realElapsed = 0;

const hemi = new THREE.HemisphereLight(0x93a8ee, 0x241e38, 0.62);
scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0xb9c8ff, 1.55);
moonLight.position.set(-9, 15, -6);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(1024, 1024);
moonLight.shadow.camera.left = -13; moonLight.shadow.camera.right = 13;
moonLight.shadow.camera.top = 13; moonLight.shadow.camera.bottom = -13;
moonLight.shadow.bias = -0.0004;
scene.add(moonLight);
const rim = new THREE.DirectionalLight(0xe8a34c, 0.35);
rim.position.set(10, 5, 9);
scene.add(rim);

// ---------- materials / textures ----------
function mat(color, rough = 0.85, metal = 0.0) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  m.envMapIntensity = 0.32;
  return m;
}
function canvasTexture(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
let seed = 7;
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
const cobbleTex = canvasTexture(256, (g, s) => {
  g.fillStyle = '#23264a'; g.fillRect(0, 0, s, s);
  const n = 4, cell = s / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = hash(i * 17 + j * 31);
    const toneC = ['#3a3f6e', '#343a66', '#40477a', '#2f3560'][Math.floor(v * 4)];
    g.fillStyle = toneC;
    const pad = 3 + v * 3;
    g.beginPath();
    g.roundRect(i * cell + pad, j * cell + pad, cell - pad * 2, cell - pad * 2, 13);
    g.fill();
    g.fillStyle = 'rgba(200,214,255,0.16)';
    g.beginPath();
    g.roundRect(i * cell + pad + 4, j * cell + pad + 3, cell - pad * 2 - 10, 9, 5);
    g.fill();
    // wet speckle + the odd amber reflection fleck (M5 materials)
    for (let k = 0; k < 14; k++) {
      const hx = hash(i * 91 + j * 57 + k * 13), hy = hash(i * 43 + j * 71 + k * 29);
      g.fillStyle = k === 0 ? 'rgba(240,168,50,0.20)' : `rgba(220,230,255,${0.05 + hx * 0.1})`;
      g.fillRect(i * cell + pad + hx * (cell - pad * 2 - 3),
        j * cell + pad + hy * (cell - pad * 2 - 3), 2.2, 2.2);
    }
  }
});
const plasterTex = canvasTexture(128, (g, s) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(30,26,60,${0.03 + hash(i) * 0.06})`;
    g.fillRect(hash(i * 3) * s, hash(i * 7) * s, 2.4, 2.4);
  }
  g.strokeStyle = 'rgba(30,26,60,0.16)'; g.lineWidth = 2;
  g.strokeRect(1, 1, s - 2, s - 2);
});
const awningTex = (a, b) => canvasTexture(128, (g, s) => {
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? a : b; g.fillRect(i * s / 8, 0, s / 8, s);
    g.fillStyle = 'rgba(20,16,40,0.28)'; g.fillRect(i * s / 8, 0, 2, s); // seam
    g.fillStyle = 'rgba(255,246,220,0.14)'; g.fillRect(i * s / 8 + 3, 0, 3, s);
  }
  for (let i = 0; i < 260; i++) { // canvas weave grime
    g.fillStyle = `rgba(40,30,20,${0.04 + hash(i * 7) * 0.07})`;
    g.fillRect(hash(i * 3) * s, hash(i * 11) * s, 2, 1.4);
  }
});
// M5 material set: slate shingles, timber grain, stone blocks,
// door planks — authored surfaces instead of flat fills.
const slateTex = canvasTexture(128, (g, s) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
  const rows = 5, rh = s / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = -1; c < 4; c++) {
      const off = (r % 2) * (s / 8), v = hash(r * 31 + c * 17);
      g.fillStyle = `rgba(18,20,48,${0.14 + v * 0.22})`;
      g.fillRect(c * s / 4 + off + 1.5, r * rh + 1.5, s / 4 - 3, rh - 3);
      g.fillStyle = 'rgba(210,222,255,0.20)';
      g.fillRect(c * s / 4 + off + 3, r * rh + rh - 5, s / 4 - 6, 2.4); // moonlit lip
    }
  }
});
const timberTex = canvasTexture(128, (g, s) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(24,14,6,${0.12 + hash(i) * 0.2})`;
    g.lineWidth = 1 + hash(i * 3) * 2;
    g.beginPath();
    const y = hash(i * 7) * s;
    g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + 4, s * 0.7, y - 4, s, y + 2); g.stroke();
  }
  for (let i = 0; i < 5; i++) { // knots
    g.strokeStyle = 'rgba(24,14,6,0.4)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(hash(i * 13) * s, hash(i * 19) * s, 3 + hash(i) * 3, 0, 7); g.stroke();
  }
});
const stoneTex = canvasTexture(128, (g, s) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
  const rows = 4, rh = s / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = -1; c < 3; c++) {
      const off = (r % 2) * (s / 4), v = hash(r * 41 + c * 23);
      g.fillStyle = `rgba(16,18,44,${0.10 + v * 0.18})`;
      g.fillRect(c * s / 2 + off + 2, r * rh + 2, s / 2 - 4, rh - 4);
      g.fillStyle = 'rgba(220,230,255,0.13)';
      g.fillRect(c * s / 2 + off + 4, r * rh + 3, s / 2 - 8, 2.5);
    }
  }
});
const doorTex = canvasTexture(128, (g, s) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = `rgba(20,10,4,${0.16 + hash(i * 7) * 0.14})`;
    g.fillRect(i * s / 5, 0, 2.5, s);
    g.fillStyle = 'rgba(255,220,170,0.10)';
    g.fillRect(i * s / 5 + 4, 0, 3, s);
  }
  for (let i = 0; i < 18; i++) {
    g.strokeStyle = `rgba(20,10,4,${0.10 + hash(i) * 0.14})`;
    g.beginPath(); const x = hash(i * 11) * s;
    g.moveTo(x, 0); g.lineTo(x + (hash(i * 3) - 0.5) * 8, s); g.stroke();
  }
});
const glowTex = canvasTexture(128, (g, s) => {
  const grad = g.createRadialGradient(s/2, s/2, 2, s/2, s/2, s/2);
  grad.addColorStop(0, 'rgba(255,214,140,0.95)');
  grad.addColorStop(0.35, 'rgba(245,168,62,0.42)');
  grad.addColorStop(1, 'rgba(245,168,62,0)');
  g.fillStyle = grad; g.fillRect(0, 0, s, s);
});
const MAT = {
  cobble: new THREE.MeshStandardMaterial({ map: cobbleTex, bumpMap: cobbleTex, bumpScale: 0.6, roughness: 0.82 }),
  slabSide: mat(0x1d2044, 0.95),
  groundFar: mat(0x171b3a, 1),
  slate: new THREE.MeshStandardMaterial({ color: 0x39406e, map: slateTex, bumpMap: slateTex, bumpScale: 0.5, roughness: 0.78 }),
  slate2: new THREE.MeshStandardMaterial({ color: 0x424c7e, map: slateTex, bumpMap: slateTex, bumpScale: 0.5, roughness: 0.78 }),
  timber: new THREE.MeshStandardMaterial({ color: 0x6b4a2e, map: timberTex, roughness: 0.9 }),
  timberDark: new THREE.MeshStandardMaterial({ color: 0x4a3220, map: timberTex, roughness: 0.92 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x6d76a3, map: stoneTex, bumpMap: stoneTex, bumpScale: 0.4, roughness: 0.88 }),
  brass: mat(0xb98a3e, 0.38, 0.75),
  iron: mat(0x23263e, 0.55, 0.6),
  windowLit: new THREE.MeshStandardMaterial({
    color: 0x8a5a1e, emissive: 0xf0a832, emissiveIntensity: 1.5, roughness: 0.4 }),
  windowDark: mat(0x141830, 0.35, 0.2),
  lanternGlow: new THREE.MeshStandardMaterial({
    color: 0xffc46b, emissive: 0xf59a2e, emissiveIntensity: 2.6, roughness: 0.3 }),
  doorWood: new THREE.MeshStandardMaterial({ color: 0x8a5a34, map: doorTex, roughness: 0.85 }),
  parcel: mat(0xa97c4a, 0.9), parcelBand: mat(0x7a2e2e, 0.8),
  skin: mat(0xe0b08c, 0.7),
  porterCoat: mat(0x7a3b2e, 0.88), porterScarf: mat(0xe8b64c, 0.85),
  porterCap: mat(0x2e4a4a, 0.88), satchel: mat(0x5a4028, 0.9),
  watchCoat: mat(0x232850, 0.82), watchSash: mat(0x9c2b2e, 0.8),
  helmet: mat(0x2c3468, 0.45, 0.35),
  silhouette: mat(0x252c58, 1),
  mist: new THREE.MeshBasicMaterial({
    color: 0xaebadd, transparent: true, opacity: 0.16, depthWrite: false,
    map: canvasTexture(128, (ctx, s) => {
      const grad = ctx.createRadialGradient(s/2, s/2, 4, s/2, s/2, s/2);
      grad.addColorStop(0, 'rgba(255,255,255,0.85)');
      grad.addColorStop(0.6, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, s, s);
    }) }),
  // depthTest off (M3 readability): a lantern-lit cobble behind a
  // stall must still read as lit — exact cells over realism.
  vision: new THREE.MeshBasicMaterial({
    color: 0xff9a1e, transparent: true, opacity: 0.46, depthWrite: false, depthTest: false }),
  visionEdge: new THREE.MeshBasicMaterial({
    color: 0xffc46b, transparent: true, opacity: 0.75, depthWrite: false, depthTest: false }),
  stepHint: new THREE.MeshBasicMaterial({
    color: 0xdfe8ff, transparent: true, opacity: 0.3, depthWrite: false, depthTest: false }),
  doorRing: new THREE.MeshBasicMaterial({
    color: 0xe8b64c, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }),
};
MAT.cobble.envMapIntensity = 0.4;
for (const m of [MAT.slate, MAT.slate2, MAT.timber, MAT.timberDark, MAT.stone, MAT.doorWood]) m.envMapIntensity = 0.32;
const PLASTER = [0x5a5278, 0x6b5a6e, 0x4a5a7d, 0x77624f, 0x524a72, 0x63536a]
  .map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, map: plasterTex, bumpMap: plasterTex, bumpScale: 0.25, roughness: 0.92 });
    m.envMapIntensity = 0.3;
    return m;
  });

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, material, x = 0, y = 0, z = 0, seg = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function ball(r, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// ---------- backdrop: moon, stars, rooftops, clock tower, mist ----------
const backdrop = new THREE.Group();
scene.add(backdrop);
{
  // gradient night sky dome: indigo zenith to a paler horizon
  const sky = new THREE.Mesh(new THREE.SphereGeometry(78, 24, 16),
    new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false,
      map: canvasTexture(256, (g, s) => {
        const grad = g.createLinearGradient(0, 0, 0, s);
        grad.addColorStop(0, '#0a0e2c'); grad.addColorStop(0.52, '#18204c');
        grad.addColorStop(0.78, '#2c3568'); grad.addColorStop(1, '#3d4478');
        g.fillStyle = grad; g.fillRect(0, 0, s, s);
      }) }));
  backdrop.add(sky);
  const far = new THREE.Mesh(new THREE.CircleGeometry(46, 40), MAT.groundFar);
  far.rotation.x = -Math.PI / 2; far.position.y = -0.32; far.receiveShadow = true;
  backdrop.add(far);
  const starGeo = new THREE.BufferGeometry();
  const pts = [];
  for (let i = 0; i < 520; i++) {
    const a = hash(i * 3) * Math.PI * 2, e = 0.22 + hash(i * 5) * 1.25, r = 62;
    pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  backdrop.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xdfe8ff, size: 0.24, transparent: true, opacity: 0.85, fog: false })));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(2.7, 40),
    new THREE.MeshBasicMaterial({ fog: false,
      map: canvasTexture(256, (g, s) => {
        g.fillStyle = '#f4eed9'; g.beginPath(); g.arc(s/2, s/2, s/2, 0, 7); g.fill();
        for (let i = 0; i < 26; i++) { // craters
          const a = hash(i * 7) * 6.28, r = hash(i * 13) * s * 0.36;
          g.fillStyle = `rgba(150,146,128,${0.14 + hash(i) * 0.2})`;
          g.beginPath();
          g.arc(s/2 + Math.cos(a) * r, s/2 + Math.sin(a) * r, 4 + hash(i * 3) * 15, 0, 7);
          g.fill();
        }
        const shade = g.createRadialGradient(s*0.38, s*0.36, s*0.1, s/2, s/2, s*0.52);
        shade.addColorStop(0, 'rgba(255,255,255,0.25)');
        shade.addColorStop(1, 'rgba(90,92,120,0.38)');
        g.fillStyle = shade; g.beginPath(); g.arc(s/2, s/2, s/2, 0, 7); g.fill();
      }) }));
  moon.position.set(-15, 15, -36); moon.lookAt(0, 4, 14);
  backdrop.add(moon);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(5.2, 36),
    new THREE.MeshBasicMaterial({ color: 0xcdd8ff, transparent: true, opacity: 0.16, fog: false, depthWrite: false }));
  halo.position.copy(moon.position).z -= 0.4; halo.lookAt(0, 4, 14);
  backdrop.add(halo);
  // distant rooftop ring
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + hash(i) * 0.12;
    if (Math.sin(a) > 0.55) continue; // keep the south sightline open
    const r = 16.5 + hash(i * 9) * 7;
    const h = 2.6 + hash(i * 13) * 3.4;
    const house = new THREE.Group();
    house.add(box(3.2, h, 3, MAT.silhouette, 0, h / 2 - 0.3, 0));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.7, 4), MAT.silhouette);
    roof.position.y = h + 0.55; roof.rotation.y = Math.PI / 4; roof.scale.z = 0.82;
    house.add(roof);
    if (hash(i * 21) > 0.45) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.46), MAT.windowLit);
      win.position.set((hash(i * 23) - 0.5) * 1.8, h * 0.55, 1.52);
      house.add(win);
    }
    house.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    house.rotation.y = -a + Math.PI / 2;
    backdrop.add(house);
  }
  // clock tower, north-east
  const tower = new THREE.Group();
  tower.add(box(2.4, 9.5, 2.4, mat(0x3a3f68, 0.95), 0, 4.45, 0));
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.95, 3.4, 4), MAT.slate);
  spire.position.y = 11.2; spire.rotation.y = Math.PI / 4; spire.castShadow = true;
  tower.add(spire);
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.82, 28),
    new THREE.MeshStandardMaterial({ color: 0xe8dcc0, emissive: 0xd9b96a, emissiveIntensity: 0.85 }));
  clock.position.set(0, 8.1, 1.22);
  tower.add(clock);
  const handH = box(0.07, 0.5, 0.03, MAT.iron, 0, 8.28, 1.26);
  const handM = box(0.05, 0.72, 0.03, MAT.iron, 0.16, 8.1, 1.26);
  handM.rotation.z = Math.PI / 2.4;
  tower.add(handH, handM);
  tower.position.set(11.5, 0, -11.5);
  backdrop.add(tower);
  // a slimmer church spire west, second landmark in the layering
  const spireTower = new THREE.Group();
  spireTower.add(box(1.7, 7.2, 1.7, mat(0x323a66, 0.95), 0, 3.3, 0));
  const spire2 = new THREE.Mesh(new THREE.ConeGeometry(1.35, 4.2, 4), MAT.slate2);
  spire2.position.y = 9.0; spire2.rotation.y = Math.PI / 4;
  spireTower.add(spire2);
  spireTower.add(ball(0.14, MAT.brass, 0, 11.25, 0));
  const spireWin = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.1), MAT.windowLit);
  spireWin.position.set(0, 5.6, 0.87);
  spireTower.add(spireWin);
  spireTower.position.set(-13.5, 0, -10);
  backdrop.add(spireTower);
}
backdrop.traverse((o) => { o.castShadow = false; });
const mistBanks = [];
for (let i = 0; i < 7; i++) {
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(9 + hash(i * 7) * 7, 1.5), MAT.mist);
  mist.position.set((hash(i * 11) - 0.5) * 22, 0.55 + hash(i * 3) * 0.5, -6 - hash(i * 13) * 9);
  mistBanks.push(mist);
  backdrop.add(mist);
}
const bats = [];
for (let i = 0; i < 5; i++) {
  const bat = new THREE.Group();
  const wingGeo = new THREE.PlaneGeometry(0.55, 0.18);
  const wingMat = new THREE.MeshBasicMaterial({ color: 0x0e1130, side: THREE.DoubleSide });
  const wl = new THREE.Mesh(wingGeo, wingMat); wl.position.x = -0.27;
  const wr = new THREE.Mesh(wingGeo, wingMat); wr.position.x = 0.27;
  bat.add(wl, wr);
  bat.userData = { wl, wr, phase: i * 1.7, radius: 9 + i * 1.6, height: 6.5 + i * 0.7, speed: 0.14 + i * 0.02 };
  bats.push(bat);
  backdrop.add(bat);
}

// ---------- particles: bursts, chimney smoke, dust motes ----------
const particlePool = [];
for (let i = 0; i < 130; i++) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  sprite.visible = false;
  scene.add(sprite);
  particlePool.push({ sprite, vel: new THREE.Vector3(), life: 0, maxLife: 1, grav: 0, size: 0.2 });
}
function spawnBurst(wx, wy, wz, color, n = 16, speed = 1.1, life = 0.8, size = 0.22, grav = -0.6) {
  let spawned = 0;
  for (const pt of particlePool) {
    if (spawned >= n) break;
    if (pt.life > 0) continue;
    spawned++;
    pt.life = pt.maxLife = life * (0.65 + Math.random() * 0.6);
    pt.grav = grav; pt.size = size * (0.7 + Math.random() * 0.7);
    pt.sprite.position.set(wx, wy, wz);
    const a = Math.random() * Math.PI * 2, up = 0.5 + Math.random() * 0.9;
    pt.vel.set(Math.cos(a) * speed * Math.random(), up * speed, Math.sin(a) * speed * Math.random());
    pt.sprite.material.color.set(color);
    pt.sprite.visible = true;
  }
}
let smokeSources = [];
const smokePuffs = [];
for (let i = 0; i < 20; i++) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: MAT.mist.map, color: 0x7787ad, transparent: true, opacity: 0, depthWrite: false }));
  sprite.visible = false;
  scene.add(sprite);
  smokePuffs.push({ sprite, phase: i / 20, src: i });
}
const motes = (() => {
  const geo = new THREE.BufferGeometry();
  const pts = [];
  for (let i = 0; i < 150; i++)
    pts.push((hash(i * 3) - 0.5) * 17, 0.3 + hash(i * 7) * 2.6, (hash(i * 11) - 0.5) * 12);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xf0c98a, size: 0.05, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(points);
  return points;
})();
// bell toll ring, reused
const bellRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 48),
  new THREE.MeshBasicMaterial({ color: 0xe8dcc0, transparent: true, opacity: 0,
    depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
bellRing.rotation.x = -Math.PI / 2;
bellRing.renderOrder = 9;
bellRing.visible = false;
scene.add(bellRing);

// ---------- authored figures ----------
function buildLantern(scale = 1) {
  const g = new THREE.Group();
  g.add(box(0.2, 0.05, 0.2, MAT.iron, 0, 0.16, 0));
  g.add(box(0.2, 0.05, 0.2, MAT.iron, 0, -0.16, 0));
  const glow = box(0.14, 0.26, 0.14, MAT.lanternGlow, 0, 0, 0);
  glow.castShadow = false;
  g.add(glow);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.add(box(0.03, 0.34, 0.03, MAT.iron, sx * 0.085, 0, sz * 0.085));
  }
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 4), MAT.iron);
  cap.position.y = 0.26; cap.rotation.y = Math.PI / 4; cap.castShadow = true;
  g.add(cap);
  const haloSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.38, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  haloSprite.scale.setScalar(0.95);
  g.add(haloSprite);
  g.scale.setScalar(scale);
  g.userData.glow = glow;
  g.userData.halo = haloSprite;
  return g;
}


// A ground ring marking exactly which cobble a figure stands on.
// depthTest off + high renderOrder: it stays readable even when a
// market stall hides the figure itself (M1 playtest caveat).
function cellRing(color, facingChevron = false, innerColor = null) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.47, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.renderOrder = 7;
  g.add(ring);
  if (innerColor) { // porter's cream inner ring (M5 identity)
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 36),
      new THREE.MeshBasicMaterial({ color: innerColor, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }));
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.032;
    inner.renderOrder = 7;
    g.add(inner);
  }
  // a faint plumb-line from ring to shoulders, so the eye can
  // always pair a figure with its cobble even behind a stall
  // canopy or a foreground roof (M2 readability NO-GO fix)
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.45, 8),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthTest: false, depthWrite: false }));
  beam.position.y = 0.75;
  beam.renderOrder = 7;
  g.add(beam);
  if (facingChevron) {
    // a small chevron on the ring's facing edge (the figure group
    // rotates with facing), so patrol direction reads even when
    // the body is behind a stall — facing, never a suggested move
    // dark underlay first, so the chevron reads on amber tiles
    const under = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 3),
      new THREE.MeshBasicMaterial({ color: 0x10142e, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }));
    under.rotation.x = -Math.PI / 2;
    under.rotation.z = Math.PI;
    under.position.set(0, 0.033, 0.58);
    under.renderOrder = 7;
    g.add(under);
    const chev = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.37, 3),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthTest: false, depthWrite: false }));
    chev.rotation.x = -Math.PI / 2;
    chev.rotation.z = Math.PI;
    chev.position.set(0, 0.037, 0.58);
    chev.renderOrder = 8;
    g.add(chev);
  }
  return g;
}
function buildPorter(withPouch) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const cloak = cyl(0.21, 0.36, 0.78, MAT.porterCoat, 0, 0.52, 0, 16);
  body.add(cloak);
  body.add(cyl(0.24, 0.27, 0.12, MAT.timberDark, 0, 0.16, 0, 16)); // coat hem
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.07, 10, 20), MAT.porterScarf);
  scarf.position.y = 0.94; scarf.rotation.x = Math.PI / 2; scarf.castShadow = true;
  body.add(scarf);
  // coat buttons, belt + buckle, scarf tail (M5 authored detail)
  for (let i = 0; i < 3; i++) body.add(ball(0.032, MAT.brass, 0, 0.82 - i * 0.15, 0.27 - i * 0.02));
  body.add(cyl(0.29, 0.31, 0.09, MAT.timberDark, 0, 0.44, 0, 16));
  body.add(box(0.11, 0.08, 0.03, MAT.brass, 0, 0.44, 0.31));
  const scarfTail = box(0.13, 0.34, 0.04, MAT.porterScarf, -0.16, 0.74, 0.24);
  scarfTail.rotation.z = 0.16;
  body.add(scarfTail);
  body.add(ball(0.19, MAT.skin, 0, 1.12, 0));
  body.add(ball(0.045, MAT.skin, 0, 1.1, 0.19)); // nose
  body.add(ball(0.035, mat(0x241c2e, 0.6), -0.07, 1.17, 0.17)); // eyes
  body.add(ball(0.035, mat(0x241c2e, 0.6), 0.07, 1.17, 0.17));
  const cap = cyl(0.2, 0.21, 0.11, MAT.porterCap, 0, 1.28, 0, 16);
  body.add(cap);
  body.add(box(0.3, 0.035, 0.2, MAT.porterCap, 0, 1.24, 0.24)); // cap brim, faces +z
  // satchel with parcels on the back
  const satchel = box(0.42, 0.4, 0.2, MAT.satchel, 0, 0.66, -0.3);
  body.add(satchel);
  body.add(box(0.44, 0.16, 0.22, MAT.timberDark, 0, 0.82, -0.3)); // satchel flap
  body.add(box(0.09, 0.07, 0.03, MAT.brass, 0, 0.74, -0.42)); // buckle
  const strap = box(0.09, 0.62, 0.03, MAT.timberDark, 0.1, 0.78, 0.24);
  strap.rotation.z = 0.6;
  body.add(strap);
  const parcels = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group();
    p.add(box(0.24, 0.17, 0.17, MAT.parcel));
    p.add(box(0.25, 0.18, 0.05, MAT.parcelBand));
    p.position.set(-0.13 + i * 0.13, 0.94 + (i === 1 ? 0.1 : 0), -0.3);
    p.rotation.y = (i - 1) * 0.35;
    parcels.add(p);
  }
  body.add(parcels);
  // lantern arm (right, forward)
  const arm = cyl(0.055, 0.065, 0.46, MAT.porterCoat, 0.3, 0.72, 0.14, 10);
  arm.rotation.z = -0.7; arm.rotation.x = -0.5;
  body.add(arm);
  const lantern = buildLantern(0.9);
  lantern.position.set(0.46, 0.52, 0.3);
  body.add(lantern);
  const light = new THREE.PointLight(0xf5a83e, 5.5, 5.2, 1.8);
  light.position.copy(lantern.position);
  body.add(light);
  if (withPouch) {
    // pebble pouch at the belt — untied from street VIII (M4)
    const pouch = ball(0.13, mat(0x7a5c38, 0.95), -0.3, 0.52, 0.14);
    pouch.scale.y = 1.15;
    body.add(pouch);
    body.add(cyl(0.07, 0.09, 0.07, MAT.timberDark, -0.3, 0.66, 0.14, 10));
    body.add(ball(0.045, mat(0x9aa3b5, 0.9), -0.3, 0.72, 0.14)); // one pebble peeking
  }
  g.add(cellRing(0xe85d3a, false, 0xfff3d6)); // vermilion + cream double ring: the porter's cobble, never a door's amber
  const bootL = box(0.13, 0.09, 0.24, MAT.timberDark, -0.13, 0.045, 0.03);
  const bootR = box(0.13, 0.09, 0.24, MAT.timberDark, 0.13, 0.045, 0.03);
  g.add(bootL, bootR);
  g.userData = { body, lantern, light, parcels, bootL, bootR };
  return g;
}

function buildWatchman() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  body.add(cyl(0.24, 0.4, 0.98, MAT.watchCoat, 0, 0.62, 0, 16)); // long coat
  body.add(cyl(0.27, 0.3, 0.14, MAT.iron, 0, 0.2, 0, 16));
  const sash = box(0.5, 0.13, 0.42, MAT.watchSash, 0, 0.86, 0);
  sash.rotation.z = 0.5;
  body.add(sash);
  for (let i = 0; i < 3; i++) body.add(ball(0.035, MAT.brass, 0, 0.98 - i * 0.16, 0.26));
  body.add(ball(0.2, MAT.skin, 0, 1.3, 0));
  const moustache = box(0.24, 0.06, 0.06, mat(0x3a2c20, 0.95), 0, 1.22, 0.18);
  body.add(moustache);
  const helmet = ball(0.24, MAT.helmet, 0, 1.44, 0);
  helmet.scale.y = 0.82;
  body.add(helmet);
  body.add(cyl(0.3, 0.32, 0.045, MAT.helmet, 0, 1.38, 0, 20)); // brim
  body.add(ball(0.06, MAT.brass, 0, 1.62, 0));
  body.add(box(0.16, 0.2, 0.03, MAT.brass, 0, 1.44, 0.23)); // helmet plate
  body.add(cyl(0.33, 0.35, 0.1, MAT.iron, 0, 0.52, 0, 16)); // belt
  body.add(box(0.13, 0.09, 0.03, MAT.brass, 0, 0.52, 0.35));
  body.add(ball(0.09, MAT.watchSash, -0.27, 1.06, 0)); // epaulettes
  body.add(ball(0.09, MAT.watchSash, 0.27, 1.06, 0));
  body.add(ball(0.035, mat(0x14101e, 0.6), -0.07, 1.36, 0.18)); // eyes under the brim
  body.add(ball(0.035, mat(0x14101e, 0.6), 0.07, 1.36, 0.18));
  body.add(cyl(0.4, 0.43, 0.07, MAT.brass, 0, 0.16, 0, 16)); // coat-skirt trim
  // lantern staff held ahead — the light that catches you
  const staff = cyl(0.03, 0.035, 1.5, MAT.timber, 0.34, 0.75, 0.3, 8);
  staff.rotation.x = 0.16;
  body.add(staff);
  const lantern = buildLantern(1.25);
  lantern.position.set(0.34, 1.42, 0.42);
  body.add(lantern);
  const light = new THREE.PointLight(0xf59a2e, 7, 6.5, 1.8);
  light.position.copy(lantern.position);
  body.add(light);
  const arm = cyl(0.06, 0.07, 0.5, MAT.watchCoat, 0.3, 0.95, 0.14, 10);
  arm.rotation.z = -0.55; arm.rotation.x = -0.45;
  body.add(arm);
  g.add(cellRing(0x8fc2ff, true)); // icy-blue ring + big facing chevron: the watchman's cobble
  const bootL = box(0.14, 0.1, 0.27, MAT.iron, -0.14, 0.05, 0.04);
  const bootR = box(0.14, 0.1, 0.27, MAT.iron, 0.14, 0.05, 0.04);
  g.add(bootL, bootR);
  g.userData = { body, lantern, light, bootL, bootR };
  return g;
}

// ---------- street construction ----------
let levelGroup = null;
let porter = null;
let watchmen = [];
let doorProps = [];
let gateProp = null;
let visionMeshes = [];
let stepHints = [];
let lampLights = [];
let stallAwnings = [];
let foregroundHouses = [];
let pebblePreview = null; // landing marker + hearing diamond + hearer rings
let bellMesh = null;
let bellPos = new THREE.Vector3(0, 2.4, 0);

function cellToWorld(level, x, y) {
  return { wx: x - (level.w - 1) / 2, wz: y - (level.h - 1) / 2 };
}

function buildHouse(level, x, y) {
  const g = new THREE.Group();
  const v = hash(x * 31 + y * 57);
  const onSouth = y === level.h - 1;
  const onNorth = y === 0;
  // South row is a dollhouse cutaway (M3 readability): low
  // foreground houses that fade further when a figure walks the
  // row behind them, so the south cobbles and gate cell are
  // never hidden. Materials are cloned so fading is per-house.
  const fadeMats = [];
  // M6 readability: west/east side houses fade like the south
  // row when a figure walks the column behind them.
  const onSide = (x === 0 || x === level.w - 1) && !onNorth;
  const own = (m) => {
    if (!onSouth && !onSide) return m;
    const c = m.clone(); c.transparent = true; fadeMats.push(c); return c;
  };
  const hgt = onSouth ? 0.6 + v * 0.22 : onNorth ? 2.1 + v * 0.9 : 1.5 + v * 0.8;
  const body = box(0.98, hgt, 0.98, own(PLASTER[Math.floor(v * PLASTER.length)]), 0, hgt / 2, 0);
  g.add(body);
  // stone plinth + timber corner posts (M5 authored facade)
  const plinth = box(1.02, 0.2, 1.02, own(MAT.stone), 0, 0.1, 0);
  plinth.castShadow = false;
  g.add(plinth);
  for (const [px, pz] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) {
    const post = box(0.09, hgt, 0.09, own(MAT.timberDark), px, hgt / 2, pz);
    post.castShadow = false;
    g.add(post);
  }
  // timber framing
  g.add(box(1.0, 0.07, 1.0, own(MAT.timberDark), 0, hgt - 0.04, 0));
  g.add(box(1.0, 0.06, 1.0, own(MAT.timberDark), 0, 0.06, 0));
  const roofH = onSouth ? 0.4 : 0.62;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.82, roofH, 4), own(v > 0.5 ? MAT.slate : MAT.slate2));
  roof.position.y = hgt + roofH / 2 - 0.02; roof.rotation.y = Math.PI / 4;
  roof.castShadow = true; roof.receiveShadow = true;
  g.add(roof);
  if (v > 0.35 && !onSouth) {
    g.add(box(0.18, 0.5, 0.18, own(MAT.stone), 0.26, hgt + 0.42, -0.2));
    g.add(box(0.22, 0.06, 0.22, own(MAT.stone), 0.26, hgt + 0.7, -0.2)); // chimney cap
    g.userData.chimney = { x: 0.26, y: hgt + 0.78, z: -0.2 };
  }
  g.userData.fadeMats = fadeMats;
  // windows on the street-facing side (south face for north houses,
  // north face for south houses, inward for side houses)
  const face = onSouth ? -1 : 1;
  const rows = hgt > 1.9 ? [0.62, 1.45] : onSouth ? [0.36] : [0.58];
  for (const wy of rows) {
    for (const wx of [-0.24, 0.24]) {
      const lit = hash(x * 13 + y * 7 + wx * 10 + wy) > 0.42;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3),
        own(lit ? MAT.windowLit : MAT.windowDark));
      if (x === 0) { win.position.set(0.5, wy, wx); win.rotation.y = Math.PI / 2; }
      else if (x === level.w - 1) { win.position.set(-0.5, wy, wx); win.rotation.y = -Math.PI / 2; }
      else { win.position.set(wx, wy, face * 0.5); if (face < 0) win.rotation.y = Math.PI; }
      g.add(win);
      // frame, mullion cross and shutters (M5 window dress)
      const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.37), own(MAT.timberDark));
      frame.position.copy(win.position); frame.rotation.copy(win.rotation);
      if (x === 0) frame.position.x -= 0.006;
      else if (x === level.w - 1) frame.position.x += 0.006;
      else frame.position.z -= face * 0.006;
      g.add(frame);
      const shutterMat = own([MAT.slate2, mat(0x2e4a4a, 0.9), mat(0x6e3a30, 0.9)][Math.floor(v * 3)]);
      for (const side of [-1, 1]) {
        const shutter = box(0.1, 0.34, 0.03, shutterMat, 0, 0, 0);
        shutter.castShadow = false;
        shutter.position.copy(win.position);
        shutter.rotation.copy(win.rotation);
        if (x === 0 || x === level.w - 1) shutter.position.z += side * 0.2;
        else shutter.position.x += side * 0.2;
        g.add(shutter);
      }
      if (lit && hash(x * 7 + y * 3 + wx * 20) > 0.55) { // flower box
        const fb = box(0.3, 0.09, 0.09, own(MAT.timber), 0, 0, 0);
        fb.castShadow = false;
        fb.position.copy(win.position); fb.rotation.copy(win.rotation);
        fb.position.y -= 0.23;
        if (x === 0) fb.position.x += 0.05;
        else if (x === level.w - 1) fb.position.x -= 0.05;
        else fb.position.z += face * 0.05;
        g.add(fb);
        for (let fi = 0; fi < 3; fi++) {
          const bloom = ball(0.045, own(mat(fi % 2 ? 0x9c4450 : 0x4a6e3a, 0.9)), 0, 0, 0);
          bloom.castShadow = false;
          bloom.position.copy(fb.position);
          bloom.position.y += 0.07;
          if (x === 0 || x === level.w - 1) bloom.position.z += (fi - 1) * 0.1;
          else bloom.position.x += (fi - 1) * 0.1;
          g.add(bloom);
        }
      }
      const sill = box(0.26, 0.04, 0.05, own(MAT.timber), 0, 0, 0);
      sill.position.copy(win.position);
      sill.position.y -= 0.18;
      if (x === 0 || x === level.w - 1) { sill.rotation.y = Math.PI / 2; }
      g.add(sill);
    }
  }
  return g;
}

function buildStall(x, y) {
  const g = new THREE.Group();
  const v = hash(x * 41 + y * 19);
  // every stall material is cloned + transparent so the whole
  // stall (goods included) fades in the occlusion cutaway (M5)
  const fadeMats = [];
  const own = (m) => { const c = m.clone(); c.transparent = true; fadeMats.push(c); return c; };
  g.add(box(0.86, 0.5, 0.7, own(MAT.timber), 0, 0.25, 0));
  g.add(box(0.92, 0.07, 0.76, own(MAT.timberDark), 0, 0.53, 0));
  for (const [sx, sz] of [[-0.4, -0.32], [0.4, -0.32], [-0.4, 0.32], [0.4, 0.32]]) {
    g.add(cyl(0.035, 0.035, 0.95, own(MAT.timber), sx, 0.48, sz, 8));
  }
  const awningMat = new THREE.MeshStandardMaterial({
    map: awningTex(v > 0.5 ? '#8a4638' : '#33507a', '#e7d7ae'), roughness: 0.9, side: THREE.DoubleSide,
    transparent: true });
  awningMat.envMapIntensity = 0.3;
  fadeMats.push(awningMat);
  const awning = box(1.02, 0.045, 0.92, awningMat, 0, 1.0, 0);
  awning.rotation.x = 0.22;
  g.add(awning);
  // scalloped valance along the awning's front edge
  for (let i = 0; i < 7; i++) {
    const scallop = ball(0.075, awningMat, -0.42 + i * 0.14, 0.9, 0.47);
    scallop.scale.set(1, 0.62, 0.4);
    scallop.castShadow = false;
    g.add(scallop);
  }
  g.userData.awningMat = awningMat;
  g.userData.fadeMats = fadeMats;
  // wares by stall character: fruit, jars, cloth, bread (M5)
  const kind = Math.floor(v * 4);
  if (kind === 0) { // fruit crate
    g.add(box(0.44, 0.16, 0.36, own(MAT.parcel), -0.14, 0.64, 0.05));
    const fruitCols = [0xa83a34, 0xd97e2e, 0x7a9c3a];
    for (let i = 0; i < 9; i++) {
      const fruit = ball(0.062, own(mat(fruitCols[i % 3], 0.55)),
        -0.3 + (i % 3) * 0.15, 0.76 + Math.floor(i / 6) * 0.08, -0.05 + Math.floor(i / 3) % 2 * 0.17);
      fruit.castShadow = false;
      g.add(fruit);
    }
  } else if (kind === 1) { // jars and bottles
    for (let i = 0; i < 4; i++) {
      const jar = cyl(0.055, 0.075, 0.24, own(mat([0x2e5a5e, 0x7a4a2b, 0x44507e, 0x6e3a4a][i], 0.35)),
        -0.3 + i * 0.19, 0.69, 0.02 + (i % 2) * 0.14, 12);
      jar.castShadow = false;
      g.add(jar);
      g.add(cyl(0.03, 0.03, 0.06, own(MAT.timberDark), -0.3 + i * 0.19, 0.84, 0.02 + (i % 2) * 0.14, 8));
    }
  } else if (kind === 2) { // cloth rolls
    for (let i = 0; i < 3; i++) {
      const roll = cyl(0.07, 0.07, 0.62, own(mat([0x7a2e3e, 0x2e4a6e, 0x9c7a34][i], 0.95)),
        -0.08, 0.64 + i * 0.11, -0.08 + i * 0.09, 12);
      roll.rotation.z = Math.PI / 2;
      roll.castShadow = false;
      g.add(roll);
    }
  } else { // bread loaves on a board
    g.add(box(0.56, 0.04, 0.34, own(MAT.timber), -0.08, 0.59, 0.04));
    for (let i = 0; i < 4; i++) {
      const loaf = ball(0.1, own(mat(0xc08a4a, 0.85)), -0.28 + i * 0.15, 0.66, 0.04 + (i % 2) * 0.08);
      loaf.scale.set(1.25, 0.62, 0.8);
      loaf.castShadow = false;
      g.add(loaf);
    }
  }
  g.add(box(0.3, 0.26, 0.3, own(MAT.parcel), 0.28, 0.7, -0.14));
  const sack = ball(0.17, own(mat(0x8a7a52, 0.95)), 0.3, 0.66, 0.18);
  sack.scale.y = 0.85;
  g.add(sack);
  const barrel = cyl(0.17, 0.15, 0.42, own(MAT.timber), 0.44, 0.21, 0.36, 12);
  g.add(barrel);
  g.add(cyl(0.175, 0.175, 0.05, own(MAT.iron), 0.44, 0.34, 0.36, 12));
  g.add(cyl(0.165, 0.165, 0.05, own(MAT.iron), 0.44, 0.12, 0.36, 12));
  // hanging sign + a small stall lantern (emissive, no light cost)
  const sign = box(0.34, 0.22, 0.03, own(mat(0xe7d7ae, 0.9)), 0, 0.34, 0.37);
  sign.castShadow = false;
  g.add(sign);
  g.add(ball(0.045, own(MAT.brass), 0, 0.34, 0.4));
  const stallLamp = buildLantern(0.62);
  stallLamp.position.set(-0.42, 0.82, 0.36);
  stallLamp.traverse((o) => { if (o.material && o.material.clone) o.material = own(o.material); });
  g.add(stallLamp);
  g.traverse((o) => { if (o !== awning) o.castShadow = false; });
  return g;
}

function buildDoorProp() {
  const g = new THREE.Group();
  // a lit doorway standing at the north edge of the cell
  g.add(box(0.14, 1.25, 0.14, MAT.stone, -0.34, 0.62, -0.36));
  g.add(box(0.14, 1.25, 0.14, MAT.stone, 0.34, 0.62, -0.36));
  g.add(box(0.86, 0.16, 0.18, MAT.stone, 0, 1.32, -0.36));
  const door = box(0.56, 1.18, 0.07, MAT.doorWood, 0, 0.59, -0.38);
  g.add(door);
  const glowSlit = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.1),
    new THREE.MeshStandardMaterial({ color: 0x8a5a1e, emissive: 0xf0a832, emissiveIntensity: 0.55 }));
  glowSlit.position.set(0, 0.59, -0.335);
  g.add(glowSlit);
  g.add(ball(0.045, MAT.brass, 0.19, 0.6, -0.31));
  // stone steps, brass plaque, keystone, wreath (M5)
  const step1 = box(0.78, 0.09, 0.3, MAT.stone, 0, 0.045, -0.12);
  const step2 = box(0.66, 0.09, 0.22, MAT.stone, 0, 0.13, -0.2);
  step1.castShadow = step2.castShadow = false;
  g.add(step1, step2);
  g.add(box(0.16, 0.22, 0.1, MAT.stone, 0, 1.44, -0.36)); // keystone
  const plaque = box(0.14, 0.18, 0.03, MAT.brass, -0.34, 0.95, -0.27);
  plaque.castShadow = false;
  g.add(plaque);
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 8, 18), mat(0x2e5230, 0.95));
  wreath.position.set(0, 0.92, -0.3);
  wreath.castShadow = false;
  g.add(wreath);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const berry = ball(0.032, mat(0xa83a34, 0.6), Math.cos(a) * 0.15, 0.92 + Math.sin(a) * 0.15, -0.26);
    berry.castShadow = false;
    g.add(berry);
  }
  const lamp = buildLantern(0.8);
  lamp.position.set(0.48, 1.05, -0.3);
  g.add(lamp);
  // parcel waiting + ground ring
  const parcel = new THREE.Group();
  parcel.add(box(0.34, 0.24, 0.26, MAT.parcel));
  parcel.add(box(0.35, 0.25, 0.07, MAT.parcelBand));
  parcel.add(box(0.07, 0.25, 0.27, MAT.parcelBand));
  parcel.position.set(0, 0.84, 0); // centred over its cell (M6)
  parcel.scale.setScalar(1.18);
  g.add(parcel);
  // M6 readability: the door cell itself is a filled amber
  // square with a thick border, so which cobble to step on
  // never has to be guessed from the floating parcel.
  const cellFill = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92),
    new THREE.MeshBasicMaterial({ color: 0xe8b64c, transparent: true, opacity: 0.34, depthWrite: false, depthTest: false }));
  cellFill.rotation.x = -Math.PI / 2;
  cellFill.position.y = 0.017;
  cellFill.renderOrder = 5;
  g.add(cellFill);
  const cellMark = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.52, 4),
    new THREE.MeshBasicMaterial({ color: 0xffcf6e, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }));
  cellMark.rotation.x = -Math.PI / 2; cellMark.rotation.z = Math.PI / 4;
  cellMark.position.y = 0.019;
  cellMark.renderOrder = 6;
  g.add(cellMark);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 28), MAT.doorRing);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.021;
  g.add(ring);
  g.userData = { parcel, ring, glowSlit, lamp };
  return g;
}

function buildGateProp() {
  const g = new THREE.Group();
  g.add(box(0.34, 1.9, 0.4, MAT.stone, -0.52, 0.95, -0.28));
  g.add(box(0.34, 1.9, 0.4, MAT.stone, 0.52, 0.95, -0.28));
  g.add(box(1.5, 0.34, 0.44, MAT.stone, 0, 2.02, -0.28));
  const archRoof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.55, 4), MAT.slate);
  archRoof.position.set(0, 2.45, -0.28); archRoof.rotation.y = Math.PI / 4;
  archRoof.scale.set(1.15, 1, 0.55); archRoof.castShadow = true;
  g.add(archRoof);
  // iron bars, swung half-open against the pillars
  const barsL = new THREE.Group(), barsR = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    barsL.add(cyl(0.025, 0.025, 1.5, MAT.iron, 0.1 + i * 0.13, 0.78, 0, 6));
    barsR.add(cyl(0.025, 0.025, 1.5, MAT.iron, -0.1 - i * 0.13, 0.78, 0, 6));
  }
  barsL.add(box(0.52, 0.06, 0.04, MAT.iron, 0.3, 1.42, 0));
  barsR.add(box(0.52, 0.06, 0.04, MAT.iron, -0.3, 1.42, 0));
  barsL.position.set(-0.38, 0, -0.28); barsL.rotation.y = 0.85;
  barsR.position.set(0.38, 0, -0.28); barsR.rotation.y = -0.85;
  g.add(barsL, barsR);
  g.add(box(0.2, 0.3, 0.12, MAT.stone, 0, 2.24, -0.28)); // keystone
  // curfew pennants under the arch (M5)
  const pennantShape = new THREE.Shape();
  pennantShape.moveTo(-0.15, 0); pennantShape.lineTo(0.15, 0); pennantShape.lineTo(0, -0.46);
  pennantShape.closePath();
  [-0.34, 0, 0.34].forEach((px, i) => {
    const pennant = new THREE.Mesh(new THREE.ShapeGeometry(pennantShape),
      new THREE.MeshStandardMaterial({ color: [0x7a2e3e, 0xe7d7ae, 0x2e4a6e][i],
        roughness: 0.9, side: THREE.DoubleSide }));
    pennant.position.set(px, 1.86, -0.02);
    pennant.castShadow = false;
    g.add(pennant);
  });
  const lampL = buildLantern(1.0); lampL.position.set(-0.52, 1.72, 0.02);
  const lampR = buildLantern(1.0); lampR.position.set(0.52, 1.72, 0.02);
  g.add(lampL, lampR);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.47, 28),
    new THREE.MeshBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.021;
  ring.renderOrder = 5;
  g.add(ring);
  const cellMark = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 4),
    new THREE.MeshBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.75, depthWrite: false, depthTest: false }));
  cellMark.rotation.x = -Math.PI / 2; cellMark.rotation.z = Math.PI / 4;
  cellMark.position.y = 0.018;
  cellMark.renderOrder = 5;
  g.add(cellMark);
  g.userData = { barsL, barsR, ring, lampL, lampR };
  return g;
}

function buildStreetLamp() {
  const g = new THREE.Group();
  g.add(cyl(0.05, 0.08, 1.9, MAT.iron, 0, 0.95, 0, 10));
  g.add(cyl(0.16, 0.2, 0.18, MAT.iron, 0, 0.09, 0, 10));
  const lantern = buildLantern(1.15);
  lantern.position.y = 2.05;
  g.add(lantern);
  const light = new THREE.PointLight(0xf5a83e, 6, 7, 1.9);
  light.position.y = 2.05;
  g.add(light);
  g.userData = { lantern, light };
  return g;
}

function buildLevel(level) {
  if (levelGroup) {
    scene.remove(levelGroup);
    levelGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  levelGroup = new THREE.Group();
  scene.add(levelGroup);
  doorProps = []; watchmen = []; visionMeshes = []; stepHints = []; lampLights = []; stallAwnings = []; foregroundHouses = [];
  smokeSources = []; bellMesh = null;

  const slab = box(level.w + 0.7, 0.34, level.h + 0.7, MAT.slabSide, 0, -0.18, 0);
  slab.castShadow = false;
  levelGroup.add(slab);
  const cobble = new THREE.Mesh(new THREE.PlaneGeometry(level.w, level.h),
    new THREE.MeshStandardMaterial({ map: cobbleTex.clone(), roughness: 0.92 }));
  cobble.material.map.repeat.set(level.w, level.h);
  cobble.material.map.needsUpdate = true;
  cobble.material.envMapIntensity = 0.25;
  cobble.rotation.x = -Math.PI / 2;
  cobble.position.y = 0.001;
  cobble.receiveShadow = true;
  levelGroup.add(cobble);

  for (const wall of level.walls) {
    const { wx, wz } = cellToWorld(level, wall.x, wall.y);
    const border = wall.x === 0 || wall.y === 0 || wall.x === level.w - 1 || wall.y === level.h - 1;
    const prop = border ? buildHouse(level, wall.x, wall.y) : buildStall(wall.x, wall.y);
    prop.position.set(wx, 0, wz);
    levelGroup.add(prop);
    if (!border) stallAwnings.push({ mats: prop.userData.fadeMats, x: wall.x, y: wall.y });
    if (border && prop.userData.fadeMats && prop.userData.fadeMats.length) {
      const side = wall.y === level.h - 1 ? 'south'
        : wall.x === 0 ? 'west' : wall.x === level.w - 1 ? 'east' : null;
      if (side) foregroundHouses.push({ mats: prop.userData.fadeMats, x: wall.x, y: wall.y, side });
    }
    if (prop.userData.chimney) {
      const c = prop.userData.chimney;
      smokeSources.push({ x: wx + c.x, y: c.y, z: wz + c.z });
    }
  }
  // festoon lanterns strung along the north rooftops (M5 layering)
  {
    const y0 = 3.35, x0 = -(level.w / 2) + 0.6, x1 = level.w / 2 - 0.6;
    const zRow = -(level.h - 1) / 2 - 0.1;
    for (let span = 0; span < 3; span++) {
      const sx = x0 + (x1 - x0) * span / 3, ex = x0 + (x1 - x0) * (span + 1) / 3;
      const linePts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        linePts.push(new THREE.Vector3(sx + (ex - sx) * t,
          y0 - Math.sin(t * Math.PI) * 0.42, zRow));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePts),
        new THREE.LineBasicMaterial({ color: 0x1a1e40 }));
      levelGroup.add(line);
      for (let i = 1; i < 8; i++) {
        const t = i / 8;
        const bulb = ball(0.055, MAT.lanternGlow, sx + (ex - sx) * t,
          y0 - Math.sin(t * Math.PI) * 0.42 - 0.09, zRow);
        bulb.castShadow = false;
        levelGroup.add(bulb);
      }
    }
  }
  // street lamps at two inside corners
  for (const [lx, ly] of [[1, 1], [level.w - 2, level.h - 2]]) {
    if (level.walls.some((w) => w.x === lx && w.y === ly)) continue;
    const lamp = buildStreetLamp();
    const { wx, wz } = cellToWorld(level, lx, ly);
    lamp.position.set(wx + 0.36, 0, wz - 0.36);
    levelGroup.add(lamp);
    lampLights.push(lamp.userData.light);
  }
  level.doors.forEach((door) => {
    const prop = buildDoorProp();
    const { wx, wz } = cellToWorld(level, door.x, door.y);
    prop.position.set(wx, 0, wz);
    levelGroup.add(prop);
    doorProps.push(prop);
  });
  gateProp = buildGateProp();
  {
    const { wx, wz } = cellToWorld(level, level.gate.x, level.gate.y);
    gateProp.position.set(wx, 0, wz);
    levelGroup.add(gateProp);
  }
  // shadow alcoves: a flush dark-cobble cell with an indigo
  // border and a low eave lip at its north edge (M3 redesign —
  // the M2 recess read as furniture; this reads as a walkable
  // cobble in shade). Live from VII (M4); inert shade before.
  for (const sh of level.shadows) {
    const { wx, wz } = cellToWorld(level, sh.x, sh.y);
    const recess = new THREE.Group();
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96),
      new THREE.MeshBasicMaterial({ color: 0x10163c, transparent: true, opacity: 0.8, depthWrite: false, depthTest: false }));
    shade.rotation.x = -Math.PI / 2; shade.position.y = 0.012;
    shade.renderOrder = 3;
    recess.add(shade);
    const border = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.5, 4),
      new THREE.MeshBasicMaterial({ color: 0x5a6fc0, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
    border.rotation.x = -Math.PI / 2; border.rotation.z = Math.PI / 4;
    border.position.y = 0.02;
    border.renderOrder = 6;
    recess.add(border);
    recess.position.set(wx, 0, wz);
    levelGroup.add(recess);
  }
  if (level.index >= 6) { // bell frame dressed from VI, tolling from IX (M4)
    // curfew bell frame east of the yard wall (street VI
    // seed): dressed and signed, silent until IX
    const { wx, wz } = cellToWorld(level, level.w - 1, 4);
    const frame = new THREE.Group();
    frame.add(box(0.12, 2.3, 0.12, MAT.timber, -0.42, 1.15, 0));
    frame.add(box(0.12, 2.3, 0.12, MAT.timber, 0.42, 1.15, 0));
    frame.add(box(1.1, 0.14, 0.16, MAT.timberDark, 0, 2.32, 0));
    const bellRoof = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.5, 4), MAT.slate);
    bellRoof.position.y = 2.64; bellRoof.rotation.y = Math.PI / 4; bellRoof.castShadow = true;
    frame.add(bellRoof);
    const bell = cyl(0.16, 0.3, 0.44, MAT.brass, 0, 1.92, 0, 14);
    bellMesh = bell;
    frame.add(bell);
    frame.add(ball(0.07, MAT.iron, 0, 1.66, 0));
    const sign = box(0.62, 0.4, 0.04, mat(0xe7d7ae, 0.9), 0, 1.12, 0.1);
    frame.add(sign);
    frame.position.set(wx + 1.45, 0, wz);
    bellPos.set(wx + 1.45, 2.0, wz);
    levelGroup.add(frame);
  }
  porter = buildPorter(level.index >= 5);
  levelGroup.add(porter);
  for (let i = 0; i < level.guards.length; i++) {
    const w = buildWatchman();
    levelGroup.add(w);
    watchmen.push(w);
  }
  // pooled vision tiles + step hints
  for (let i = 0; i < 28; i++) { // 4 watchmen x 5 lit cells + slack
    const tile = new THREE.Group();
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), MAT.vision.clone());
    fill.rotation.x = -Math.PI / 2;
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 4), MAT.visionEdge.clone());
    edge.rotation.x = -Math.PI / 2; edge.rotation.z = Math.PI / 4;
    fill.renderOrder = 4; edge.renderOrder = 5;
    tile.add(fill, edge);
    tile.position.y = 0.016;
    tile.visible = false;
    levelGroup.add(tile);
    visionMeshes.push(tile);
  }
  for (let i = 0; i < 4; i++) {
    const hint = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.4, 24), MAT.stepHint);
    hint.rotation.x = -Math.PI / 2;
    hint.position.y = 0.014;
    hint.renderOrder = 6;
    hint.visible = false;
    levelGroup.add(hint);
    stepHints.push(hint);
  }
  // pebble preview (M5 committed-outcome preview): where F will
  // land, the Manhattan hearing diamond, and a diamond ring on
  // every watchman who would hear it. Shows where, never whether.
  pebblePreview = new THREE.Group();
  {
    const landing = new THREE.Group();
    const diamond = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.47, 4),
      new THREE.MeshBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }));
    diamond.rotation.x = -Math.PI / 2; diamond.rotation.z = Math.PI / 4;
    diamond.renderOrder = 8;
    landing.add(diamond);
    // M6: filled landing diamond so the exact cell reads inside
    // the hearing outline at a glance.
    const diamondFill = new THREE.Mesh(new THREE.CircleGeometry(0.36, 4),
      new THREE.MeshBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false }));
    diamondFill.rotation.x = -Math.PI / 2; diamondFill.rotation.z = Math.PI / 4;
    diamondFill.renderOrder = 7;
    landing.add(diamondFill);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.1, 8),
      new THREE.MeshBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false }));
    beam.position.y = 0.55;
    beam.renderOrder = 8;
    landing.add(beam);
    const stone = ball(0.11, mat(0xb9c2d4, 0.7), 0, 0.32, 0);
    stone.castShadow = false;
    landing.add(stone);
    landing.userData = { diamond, stone };
    pebblePreview.add(landing);
    const hearFill = new THREE.Mesh(new THREE.PlaneGeometry(4.24, 4.24),
      new THREE.MeshBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.055, depthTest: false, depthWrite: false }));
    hearFill.rotation.x = -Math.PI / 2; hearFill.rotation.z = Math.PI / 4;
    hearFill.renderOrder = 2;
    pebblePreview.add(hearFill);
    const hearEdgePts = [new THREE.Vector3(3, 0, 0), new THREE.Vector3(0, 0, 3),
      new THREE.Vector3(-3, 0, 0), new THREE.Vector3(0, 0, -3)];
    const hearEdge = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(hearEdgePts),
      new THREE.LineBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.75, depthTest: false }));
    hearEdge.renderOrder = 8;
    pebblePreview.add(hearEdge);
    const xMark = new THREE.Group();
    for (const rz of [Math.PI / 4, -Math.PI / 4]) {
      const bar = box(0.5, 0.03, 0.09,
        new THREE.MeshBasicMaterial({ color: 0xe85d3a, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }), 0, 0, 0);
      bar.rotation.y = rz;
      bar.castShadow = false;
      bar.renderOrder = 8;
      xMark.add(bar);
    }
    pebblePreview.add(xMark);
    const hearers = [];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 4),
        new THREE.MeshBasicMaterial({ color: 0xf3e3b3, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.rotation.z = Math.PI / 4;
      ring.renderOrder = 8;
      ring.visible = false;
      pebblePreview.add(ring);
      hearers.push(ring);
    }
    pebblePreview.userData = { landing, hearFill, hearEdge, xMark, hearers };
    pebblePreview.visible = false;
    levelGroup.add(pebblePreview);
  }
  fitCamera(level);
}

let camDist = 14, camTarget = new THREE.Vector3(0, 0, 0);
function fitCamera(level) {
  const span = Math.max(level.w, level.h * 1.35);
  camDist = span * 1.04;
  camTarget.set(-1.15, 0, -0.2); // shift town right, clear of the log card
  resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  camera.aspect = w / h;
  const portrait = camera.aspect < 1;
  camTarget.x = portrait ? 0 : -1.15;
  const dist = camDist * (portrait ? 2.0 : camera.aspect < 1.5 ? 1.24 : 1);
  camera.position.set(0, dist * 0.96, dist * 0.76);
  camera.lookAt(camTarget);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ---------- game state ----------
let screen = 'menu'; // 'menu' | 'play'
let paused = false;
let level = LEVELS[0];
let state = initialState(level);
let porterFacing = 'E';
let ambientPhase = 0;
let ambientTimer = 0;
let restartArmed = false;
let endcardTimer = null;
const tweens = [];
let trauma = 0;

function addTween(dur, update, done) {
  tweens.push({ t: 0, dur, update, done });
}
function angleFor(dir) {
  const d = DIRS[dir];
  return Math.atan2(d.dx, d.dy);
}
function lerpAngle(a, b, k) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * k;
}
const easeOut = (k) => 1 - Math.pow(1 - k, 3);

function placeFigure(fig, levelRef, x, y, facing) {
  const { wx, wz } = cellToWorld(levelRef, x, y);
  fig.position.set(wx, 0, wz);
  if (facing) fig.rotation.y = angleFor(facing);
}

function refreshVision(guards) {
  const cells = new Set();
  for (const g of guards) {
    for (const key of visionCells(level, g)) cells.add(key);
  }
  let i = 0;
  for (const key of cells) {
    if (i >= visionMeshes.length) break;
    const [x, y] = key.split(',').map(Number);
    const { wx, wz } = cellToWorld(level, x, y);
    visionMeshes[i].position.set(wx, 0.016, wz);
    // Lantern light falling on an awake shadow alcove cannot
    // catch: those tiles dim to indigo so the safe cell reads.
    const dim = level.systems.shadow && inShadow(level, x, y);
    const [fill, edge] = visionMeshes[i].children;
    fill.material.color.set(dim ? 0x4a5fc0 : 0xff9a1e);
    fill.material.opacity = dim ? 0.34 : 0.48;
    edge.material.color.set(dim ? 0xaec0ff : 0xffe1a0);
    edge.material.opacity = dim ? 0.85 : 1.0;
    visionMeshes[i].visible = true;
    i++;
  }
  for (; i < visionMeshes.length; i++) visionMeshes[i].visible = false;
}
function refreshStepHints() {
  const show = screen === 'play' && !paused && state.status === 'sneaking';
  const legal = show ? legalActions(level, state).filter((a) => DIR_ORDER.includes(a)) : [];
  stepHints.forEach((hint, i) => {
    if (i < legal.length) {
      const d = DIRS[legal[i]];
      const { wx, wz } = cellToWorld(level, state.x + d.dx, state.y + d.dy);
      hint.position.set(wx, 0.014, wz);
      hint.visible = true;
    } else hint.visible = false;
  });
}
function refreshPebblePreview(guards) {
  if (!pebblePreview) return;
  const u = pebblePreview.userData;
  const show = screen === 'play' && level.systems.pebbles &&
    state.pebbles > 0 && state.status === 'sneaking';
  pebblePreview.visible = !!show;
  if (!show) return;
  const toss = pebbleThrow(level, state, state.lastDir, guards);
  u.hearers.forEach((ring) => { ring.visible = false; });
  if (!toss) { // house front in the face: crossed marker on that cell
    const d = DIRS[state.lastDir];
    const { wx, wz } = cellToWorld(level, state.x + d.dx, state.y + d.dy);
    u.xMark.position.set(wx, 0.05, wz);
    u.xMark.visible = true;
    u.landing.visible = u.hearFill.visible = u.hearEdge.visible = false;
    return;
  }
  u.xMark.visible = false;
  const { wx, wz } = cellToWorld(level, toss.landing.x, toss.landing.y);
  u.landing.position.set(wx, 0.045, wz);
  u.landing.visible = true;
  u.hearFill.position.set(wx, 0.013, wz);
  u.hearFill.visible = true;
  u.hearEdge.position.set(wx, 0.04, wz);
  u.hearEdge.visible = true;
  toss.distracted.forEach((gi, i) => {
    const g = guards[gi];
    if (!g || !u.hearers[i]) return;
    const gp = cellToWorld(level, g.x, g.y);
    u.hearers[i].position.set(gp.wx, 0.05, gp.wz);
    u.hearers[i].visible = true;
  });
}
function syncFigures(guards) {
  placeFigure(porter, level, state.x, state.y, porterFacing);
  guards.forEach((g, i) => placeFigure(watchmen[i], level, g.x, g.y, g.facing));
  const remaining = state.delivered.filter((v) => !v).length;
  porter.userData.parcels.children.forEach((p, i) => { p.visible = i < remaining; });
  doorProps.forEach((prop, i) => {
    prop.userData.parcel.visible = !state.delivered[i];
    prop.userData.glowSlit.material.emissiveIntensity = state.delivered[i] ? 1.3 : 0.55;
  });
  const open = remaining === 0;
  gateProp.userData.barsL.rotation.y = open ? 1.4 : 0.85;
  gateProp.userData.barsR.rotation.y = open ? -1.4 : -0.85;
  refreshVision(guards);
  refreshStepHints();
  refreshPebblePreview(guards);
}

// ---------- HUD / readouts ----------
function setReadout(text) { $('readout').textContent = text; }
let bannerTimeout = null;
function showBanner(text, ms = 1600) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('hidden');
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => b.classList.add('hidden'), ms);
}
function floater(text, cellX, cellY, bad = false) {
  const { wx, wz } = cellToWorld(level, cellX, cellY);
  const v = new THREE.Vector3(wx, 1.7, wz).project(camera);
  const el = document.createElement('div');
  el.className = 'floater' + (bad ? ' bad' : '');
  el.textContent = text;
  el.style.left = ((v.x * 0.5 + 0.5) * window.innerWidth) + 'px';
  el.style.top = ((-v.y * 0.5 + 0.5) * window.innerHeight) + 'px';
  el.style.fontSize = '19px';
  $('floaters').appendChild(el);
  setTimeout(() => el.remove(), 1550);
}
function updateHUD() {
  $('street-name').textContent = level.name;
  $('street-sub').textContent = `${level.sub} · Street ${level.roman}`;
  const left = Math.max(0, level.budget - state.moves);
  $('move-count').textContent = left;
  $('move-count').classList.toggle('low', left <= 4 && state.status === 'sneaking');
  $('move-sub').textContent = `moves left · par ${level.par}`;
  $('move-fill').style.width = (level.budget ? (left / level.budget) * 100 : 0) + '%';
  const done = state.delivered.filter(Boolean).length;
  $('parcel-pips').innerHTML = state.delivered
    .map((d) => `<span class="pip${d ? ' done' : ''}"></span>`).join('');
  $('parcel-note').textContent = `delivered ${done} / ${level.doors.length}`;
  $('stepped-note').textContent = `stepped ${state.moves}`;
  $('hint').textContent = level.hint;
  const sys = level.systems;
  const bellIn = bellCountdown(level, state);
  $('rule-chips').innerHTML = [
    sys.shadow ? 'shadow alcoves hide you'
      : level.index > 7 ? 'shadow sleeps here' : '? shadow alcoves · VII',
    sys.pebbles ? (() => {
        const toss = state.pebbles > 0
          ? pebbleThrow(level, state, state.lastDir, guardsOf(level, state)) : null;
        const outcome = state.pebbles === 0 ? 'pouch empty'
          : !toss ? 'house front — no throw'
          : `${Math.abs(toss.landing.x - state.x) + Math.abs(toss.landing.y - state.y)} ${DIRS[state.lastDir].name}, ${toss.distracted.length ? toss.distracted.length + ' will hear' : 'none will hear'}`;
        return `pebbles ${'●'.repeat(state.pebbles)}${'○'.repeat(3 - state.pebbles)} · F ${outcome}`;
      })()
      : level.index > 8 ? 'pebbles sleep here' : '? thrown pebbles · VIII',
    sys.bell ? (bellIn === 1 ? 'bell tolls this move' : `bell in ${bellIn} moves`)
      : level.index > 9 ? 'bell sleeps here' : '? curfew bell · IX',
  ].map((c, i) => `<span class="rule-chip${[sys.shadow, sys.pebbles, sys.bell][i] ? ' live' : ''}">${c}</span>`).join('');
  const throwBtn = $('throw-btn');
  throwBtn.classList.toggle('hidden', !sys.pebbles);
  throwBtn.querySelector('span').textContent = `Pebble · ${state.pebbles}`;
}

// Caught wording names who moved into whom (M2 fix): 'step' is
// the porter walking into trouble, 'patrol' is the watchman
// walking into the porter.
function caughtText(reason, phase) {
  if (phase === 'patrol') {
    if (reason === 'adjacent') return 'Too close — he patrolled right beside you as you waited.';
    if (reason === 'watchman') return 'He walked straight into you on his round. The log will hear of this.';
    return 'His lantern swung onto you as he patrolled — caught in the throw.';
  }
  if (reason === 'adjacent') return 'Too close — you stepped right beside the watchman.';
  if (reason === 'watchman') return 'Straight into the watchman himself. The log will hear of this.';
  return 'Caught in the lantern light — the watchman\'s throw found you.';
}
function describeEvents(events) {
  for (const e of events) {
    if (e.type === 'delivered') {
      setReadout(e.left === 0
        ? 'Last parcel delivered. Now the town gate, before the moves run out.'
        : `Parcel delivered — a sleepy thanks through the door. ${e.left} still in the satchel.`);
    } else if (e.type === 'caught') setReadout(caughtText(e.reason, e.phase));
    else if (e.type === 'home') setReadout(`Through the gate in ${e.moves} moves — rank ${e.rank}. The old town sleeps on.`);
    else if (e.type === 'spent') setReadout('The curfew bell tolls the last beat. The round is unfinished tonight.');
    else if (e.type === 'wait') setReadout(level.systems.shadow && inShadow(level, state.x, state.y)
      ? 'You wait in the deep alcove shade. His lantern cannot find you here.'
      : 'You wait in the shadow of a doorway, counting his footsteps.');
    else if (e.type === 'throw') setReadout(e.distracted.length
      ? `The pebble clatters ${DIRS[e.dir].name}. A watchman turns toward the noise — his round stalls a beat.`
      : `The pebble clatters ${DIRS[e.dir].name}, unheard. ${e.pebbles} left in the pouch.`);
    else if (e.type === 'bell') setReadout('The curfew bell tolls — every watchman halts, listening. Cross now.');
    else if (e.type === 'step') {
      const onGate = state.x === level.gate.x && state.y === level.gate.y;
      const remaining = state.delivered.filter((v) => !v).length;
      if (onGate && remaining > 0) {
        setReadout(`The gate, but ${remaining} parcel${remaining > 1 ? 's' : ''} still undelivered — the round comes first.`);
      } else if (level.systems.shadow && inShadow(level, state.x, state.y)) {
        setReadout('Into the alcove shade — his lantern slides over you, but keep clear of his boots.');
      } else {
        setReadout(`Softly ${DIRS[e.dir].name}, between the pools of lamplight.`);
      }
    }
  }
}

// ---------- actions ----------
function act(action) {
  if (screen !== 'play' || paused || tweens.length || state.status !== 'sneaking') return false;
  ensureAudio();
  const before = state;
  const result = step(level, state, action);
  if (result.denied) {
    sfx.denied();
    setReadout({
      house: 'A shuttered house front — no way through there.',
      edge: 'The old town wall. The street ends here.',
      face: 'A house front in your face — no room to throw that way. Step another way first.',
      pouch: 'The pebble pouch is empty. Timing alone must carry you now.',
      sealed: 'Your pebble pouch stays tied until street VIII.',
    }[result.denied] || 'No way through there.');
    const d = DIRS[action];
    if (d) {
      const startRot = porter.rotation.y;
      const targetRot = angleFor(action);
      addTween(0.22, (k) => {
        const bump = Math.sin(k * Math.PI) * 0.14;
        const { wx, wz } = cellToWorld(level, before.x, before.y);
        porter.position.set(wx + d.dx * bump, 0, wz + d.dy * bump);
        porter.rotation.y = lerpAngle(startRot, targetRot, Math.min(1, k * 2));
      }, () => { porterFacing = action; syncFigures(guardsOf(level, state)); });
    }
    return false;
  }
  state = result.state;
  if (pebblePreview) pebblePreview.visible = false;
  if (DIRS[action]) porterFacing = action;
  const fromGuards = guardsOf(level, before);
  const toGuards = guardsOf(level, state);
  const fromPorter = { x: before.x, y: before.y, rot: porter.rotation.y };
  const toPorter = cellToWorld(level, state.x, state.y);
  const guardFrom = watchmen.map((w) => ({ x: w.position.x, z: w.position.z, rot: w.rotation.y }));
  if (action === WAIT) sfx.wait(); else if (action === THROW) sfx.pebble(); else sfx.step();
  // the pebble itself arcs to its landing cell (M5 motion)
  let flyingPebble = null;
  const throwEvent = result.events.find((e) => e.type === 'throw');
  if (throwEvent) {
    flyingPebble = ball(0.085, mat(0xb9c2d4, 0.7));
    flyingPebble.castShadow = false;
    levelGroup.add(flyingPebble);
  }
  addTween(0.3, (k) => {
    const e = easeOut(k);
    const from = cellToWorld(level, fromPorter.x, fromPorter.y);
    porter.position.set(
      from.wx + (toPorter.wx - from.wx) * e,
      Math.sin(k * Math.PI) * (action === WAIT ? 0 : 0.07),
      from.wz + (toPorter.wz - from.wz) * e);
    porter.rotation.y = lerpAngle(fromPorter.rot, angleFor(porterFacing), e);
    porter.userData.body.scale.y = action === WAIT ? 1 - Math.sin(k * Math.PI) * 0.13 : 1;
    const swing = Math.sin(k * Math.PI * 2) * 0.16;
    porter.userData.bootL.position.z = 0.03 + swing;
    porter.userData.bootR.position.z = 0.03 - swing;
    if (flyingPebble && throwEvent) {
      const from = cellToWorld(level, fromPorter.x, fromPorter.y);
      const to = cellToWorld(level, throwEvent.landing.x, throwEvent.landing.y);
      flyingPebble.position.set(
        from.wx + (to.wx - from.wx) * e,
        0.85 + Math.sin(k * Math.PI) * 0.85 - k * 0.7,
        from.wz + (to.wz - from.wz) * e);
    }
    toGuards.forEach((g, i) => {
      const dest = cellToWorld(level, g.x, g.y);
      watchmen[i].position.set(
        guardFrom[i].x + (dest.wx - guardFrom[i].x) * e,
        Math.sin(k * Math.PI) * 0.05,
        guardFrom[i].z + (dest.wz - guardFrom[i].z) * e);
      watchmen[i].rotation.y = lerpAngle(guardFrom[i].rot, angleFor(g.facing), e);
      watchmen[i].userData.bootL.position.z = 0.04 + swing;
      watchmen[i].userData.bootR.position.z = 0.04 - swing;
    });
  }, () => {
    if (flyingPebble) { levelGroup.remove(flyingPebble); flyingPebble = null; }
    porter.userData.body.scale.y = 1;
    porter.userData.bootL.position.z = porter.userData.bootR.position.z = 0.03;
    watchmen.forEach((w) => { w.userData.bootL.position.z = w.userData.bootR.position.z = 0.04; });
    syncFigures(toGuards);
    afterMove(result.events);
  });
  updateHUD();
  return true;
}

function afterMove(events) {
  describeEvents(events);
  for (const e of events) {
    if (e.type === 'delivered') {
      sfx.delivered();
      const door = level.doors[e.door];
      floater('Parcel delivered', door.x, door.y);
      const dp = cellToWorld(level, door.x, door.y);
      spawnBurst(dp.wx, 1.0, dp.wz, 0xf0c98a, 22, 1.15, 0.95, 0.24, -0.5);
      if (e.left === 0) {
        showBanner('Now the gate');
        const gp = cellToWorld(level, level.gate.x, level.gate.y);
        spawnBurst(gp.wx, 1.6, gp.wz, 0xfff3d6, 26, 1.4, 1.1, 0.26, -0.4);
      }
    }
    if (e.type === 'throw') {
      floater(e.distracted.length ? 'Heard that' : 'Clatter', e.landing.x, e.landing.y);
      const lp = cellToWorld(level, e.landing.x, e.landing.y);
      spawnBurst(lp.wx, 0.18, lp.wz, 0xb9c2d4, 10, 0.55, 0.55, 0.16, -1.4);
    }
    if (e.type === 'bell') {
      sfx.bell(); showBanner('The bell tolls — they halt', 1400);
      if (bellMesh) addTween(1.3, (k) => {
        bellMesh.rotation.z = Math.sin(k * Math.PI * 5) * 0.38 * (1 - k);
      }, () => { bellMesh.rotation.z = 0; });
      bellRing.position.copy(bellPos);
      bellRing.visible = true;
      addTween(1.25, (k) => {
        const r = 0.6 + easeOut(k) * 7.5;
        bellRing.scale.set(r, r, 1);
        bellRing.material.opacity = (settings.flash ? 0.18 : 0.42) * (1 - k);
      }, () => { bellRing.visible = false; });
    }
    if (e.type === 'caught') {
      sfx.caught();
      trauma = Math.min(1, trauma + 0.75);
      const cp = cellToWorld(level, state.x, state.y);
      spawnBurst(cp.wx, 1.1, cp.wz, 0xff9a5c, 26, 1.5, 0.9, 0.26, -0.7);
      document.body.classList.add('caught-flash');
      setTimeout(() => document.body.classList.remove('caught-flash'), 950);
      floater('Caught!', state.x, state.y, true);
      showBanner('Caught in the lantern light', 1800);
      scheduleEndcard();
    }
    if (e.type === 'spent') {
      sfx.spent();
      showBanner('The bell tolls', 1800);
      scheduleEndcard();
    }
    if (e.type === 'home') {
      sfx.home();
      const hp = cellToWorld(level, state.x, state.y);
      spawnBurst(hp.wx, 1.5, hp.wz, 0xf0c98a, 34, 1.7, 1.25, 0.28, -0.45);
      spawnBurst(hp.wx, 1.9, hp.wz, 0x8fc2ff, 18, 1.3, 1.1, 0.22, -0.4);
      floater('Rank ' + e.rank, state.x, state.y);
      showBanner('Home before the bell', 1800);
      const prev = progress.best[level.index];
      const order = { S: 3, A: 2, B: 1 };
      if (!prev || order[e.rank] > order[prev]) progress.best[level.index] = e.rank;
      progress.last = Math.min(LEVELS.length, level.index + 1);
      saveProgress();
      buildMenu();
      scheduleEndcard();
    }
  }
  updateHUD();
}

function scheduleEndcard() {
  clearTimeout(endcardTimer);
  endcardTimer = setTimeout(showEndcard, 1250);
}
function showEndcard() {
  if (screen !== 'play') return;
  $('end-kicker').textContent = `Street ${level.roman} · entered in the watchman's log`;
  const nextBtn = $('end-next');
  if (state.status === 'home') {
    $('end-title').textContent = 'Home before the bell';
    $('rank-letter').textContent = state.rank;
    $('end-body').textContent =
      `${level.name} walked in ${state.moves} moves (par ${level.par}, budget ${level.budget}). ` +
      (state.rank === 'S' ? 'Not a lantern so much as flickered at you.'
        : state.rank === 'A' ? 'A close round, but the satchel is empty and so is the street.'
        : 'Home, if a little breathless. The watch nearly had your measure.');
    const hasNext = level.index < LEVELS.length;
    nextBtn.classList.toggle('hidden', !hasNext);
    if (hasNext) nextBtn.querySelector('span').textContent = `Next street · ${LEVELS[level.index].roman}`;
  } else if (state.status === 'caught') {
    $('end-title').textContent = 'Caught in the lantern light';
    $('rank-letter').textContent = '✕';
    $('end-body').textContent = caughtText(state.caughtReason, state.caughtPhase) +
      ` The round ended on move ${state.moves} of ${level.budget}. Cross behind him, or wait for the turn.`;
    nextBtn.classList.add('hidden');
  } else {
    $('end-title').textContent = 'The bell tolls';
    $('rank-letter').textContent = '✕';
    $('end-body').textContent =
      `Out of moves on ${level.name} with ${state.delivered.filter((v) => !v).length} parcel(s) undelivered or the gate unreached. Par is ${level.par}; waste no beat.`;
    nextBtn.classList.add('hidden');
  }
  $('endcard').classList.remove('hidden');
  (nextBtn.classList.contains('hidden') ? $('end-replay') : nextBtn).focus();
}

// ---------- screen flow ----------
function startStreet(n) {
  restartArmed = false;
  level = LEVELS[Math.max(1, Math.min(LEVELS.length, n)) - 1];
  state = initialState(level);
  porterFacing = 'E';
  paused = false;
  tweens.length = 0;
  clearTimeout(endcardTimer);
  buildLevel(level);
  syncFigures(guardsOf(level, state));
  screen = 'play';
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('endcard').classList.add('hidden');
  $('pause-card').classList.add('hidden');
  setReadout(`Street ${level.roman}. ${level.doors.length} parcel${level.doors.length > 1 ? 's' : ''} to deliver, then the gate. Step softly.`);
  updateHUD();
  progress.last = level.index;
  saveProgress();
}
function showMenu() {
  screen = 'menu';
  paused = false;
  tweens.length = 0;
  clearTimeout(endcardTimer);
  level = LEVELS[Math.max(1, Math.min(LEVELS.length, progress.last)) - 1];
  state = initialState(level);
  porterFacing = 'E';
  ambientPhase = 0;
  buildLevel(level);
  syncFigures(guardsAt(level, 0));
  buildMenu();
  $('menu').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('endcard').classList.add('hidden');
  $('pause-card').classList.add('hidden');
  $('play-btn').focus();
}
function buildMenu() {
  const nextUnplayed = LEVELS.find((l) => !progress.best[l.index]);
  const playTarget = nextUnplayed || LEVELS[LEVELS.length - 1];
  $('play-label').textContent = `Walk Street ${playTarget.roman} · ${playTarget.name}`;
  $('play-btn').dataset.street = playTarget.index;
  const list = $('street-list');
  list.innerHTML = '';
  for (const l of LEVELS) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.className = 'street-entry';
    btn.innerHTML = `<span class="roman">${l.roman}</span>` +
      `<span class="sname">${l.name}</span>` +
      `<span class="spar">par ${l.par} · ${l.doors.length} parcel${l.doors.length > 1 ? 's' : ''}</span>` +
      (progress.best[l.index] ? `<span class="sbest">${progress.best[l.index]}</span>` : '');
    btn.addEventListener('click', () => { ensureAudio(); sfx.tick(); startStreet(l.index); });
    li.appendChild(btn);
    list.appendChild(li);
  }
  for (const roman of SEALED_STREETS) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.className = 'street-entry sealed';
    btn.disabled = true;
    btn.innerHTML = `<span class="roman">${roman}</span>` +
      `<span class="sname">Sealed by curfew</span><span class="spar">?</span>`;
    li.appendChild(btn);
    list.appendChild(li);
  }
}
function setPaused(on) {
  if (screen !== 'play') return;
  paused = on;
  $('pause-card').classList.toggle('hidden', !on);
  if (on) $('resume-btn').focus();
  refreshStepHints();
}

// ---------- input ----------
const KEY_DIRS = {
  ArrowUp: 'N', KeyW: 'N', ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S', ArrowLeft: 'W', KeyA: 'W',
};
document.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  ensureAudio();
  if (screen === 'menu') {
    if (ev.code === 'Enter') startStreet(Number($('play-btn').dataset.street || 1));
    return;
  }
  if (!$('endcard').classList.contains('hidden')) {
    if (ev.code === 'Enter' && state.status === 'home' && level.index < LEVELS.length) {
      startStreet(level.index + 1);
    } else if (ev.code === 'Escape') showMenu();
    else if (ev.code === 'KeyR' && ev.shiftKey) startStreet(level.index);
    return;
  }
  if (ev.code !== 'KeyR' && ev.code !== 'ShiftLeft' && ev.code !== 'ShiftRight') restartArmed = false;
  if (ev.code === 'Escape') { if (paused) setPaused(false); else showMenu(); return; }
  if (ev.code === 'KeyP') { setPaused(!paused); return; }
  if (ev.code === 'KeyM') { toggleMute(); return; }
  if (paused) return;
  if (KEY_DIRS[ev.code]) { ev.preventDefault(); act(KEY_DIRS[ev.code]); }
  else if (ev.code === 'Space') { ev.preventDefault(); act(WAIT); }
  else if (ev.code === 'KeyF') { act(THROW); }
  else if (ev.code === 'KeyR' && ev.shiftKey) {
    // Armed until any other action disarms it — no clock, so a
    // slow device never eats the second press.
    if (restartArmed) { restartArmed = false; startStreet(level.index); }
    else {
      restartArmed = true;
      setReadout('Walk the street anew? Press Shift+R again to begin over.');
    }
  }
});
const raycaster = new THREE.Raycaster();
canvas.addEventListener('pointerdown', (ev) => {
  ensureAudio();
  if (screen !== 'play' || paused) return;
  const ndc = new THREE.Vector2(
    (ev.clientX / window.innerWidth) * 2 - 1,
    -(ev.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) return;
  const cx = Math.round(hit.x + (level.w - 1) / 2);
  const cy = Math.round(hit.z + (level.h - 1) / 2);
  const dx = cx - state.x, dy = cy - state.y;
  if (dx === 0 && dy === 0) { act(WAIT); return; }
  const dir = DIR_ORDER.find((d) => DIRS[d].dx === dx && DIRS[d].dy === dy);
  if (dir) act(dir);
});

function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings();
  if (audio) audio.master.gain.value = settings.muted ? 0 : settings.volume / 100 * 0.9;
  $('mute-btn').querySelector('span').textContent = settings.muted ? 'Muted' : 'Sound';
}
$('play-btn').addEventListener('click', () => {
  ensureAudio(); sfx.tick();
  startStreet(Number($('play-btn').dataset.street || 1));
});
$('wait-btn').addEventListener('click', () => act(WAIT));
$('throw-btn').addEventListener('click', () => act(THROW));
$('restart-btn').addEventListener('click', () => startStreet(level.index));
$('pause-btn').addEventListener('click', () => setPaused(true));
$('resume-btn').addEventListener('click', () => setPaused(false));
$('pause-menu-btn').addEventListener('click', showMenu);
$('menu-btn').addEventListener('click', showMenu);
$('mute-btn').addEventListener('click', () => { ensureAudio(); toggleMute(); });
$('end-next').addEventListener('click', () => startStreet(level.index + 1));
$('end-replay').addEventListener('click', () => startStreet(level.index));
$('end-menu').addEventListener('click', showMenu);
for (const btn of document.querySelectorAll('.notice-btn')) {
  btn.addEventListener('mouseenter', () => { if (audio) sfx.tick(); });
}

// settings wiring
$('set-shake').value = settings.shake;
$('set-flash').checked = settings.flash;
$('set-volume').value = settings.volume;
if (settings.muted) $('mute-btn').querySelector('span').textContent = 'Muted';
$('set-shake').addEventListener('input', (e) => { settings.shake = Number(e.target.value); saveSettings(); });
$('set-flash').addEventListener('change', (e) => { settings.flash = e.target.checked; saveSettings(); });
$('set-volume').addEventListener('input', (e) => {
  settings.volume = Number(e.target.value);
  saveSettings();
  if (audio && !settings.muted) audio.master.gain.value = settings.volume / 100 * 0.9;
});

// ---------- main loop ----------
const baseCamPos = new THREE.Vector3();
let lastTime = performance.now();
let elapsed = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = (now - lastTime) / 1000;
  const dt = Math.min(0.34, rawDt);
  frameEma = frameEma * 0.92 + Math.min(rawDt, 0.5) * 0.08;
  realElapsed += rawDt;
  if (bloomEnabled && realElapsed > 1.5 && frameEma > 0.045) bloomEnabled = false;
  lastTime = now;
  elapsed += dt;
  // tweens
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.update(k);
    if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
  }
  // menu ambient patrol
  if (screen === 'menu' && !tweens.length) {
    ambientTimer += dt;
    if (ambientTimer > 0.95) {
      ambientTimer = 0;
      ambientPhase++;
      const from = watchmen.map((w) => ({ x: w.position.x, z: w.position.z, rot: w.rotation.y }));
      const to = guardsAt(level, ambientPhase);
      addTween(0.55, (k) => {
        const e = easeOut(k);
        to.forEach((g, i) => {
          const dest = cellToWorld(level, g.x, g.y);
          watchmen[i].position.set(
            from[i].x + (dest.wx - from[i].x) * e,
            Math.sin(k * Math.PI) * 0.05,
            from[i].z + (dest.wz - from[i].z) * e);
          watchmen[i].rotation.y = lerpAngle(from[i].rot, angleFor(g.facing), e);
        });
      }, () => refreshVision(to));
    }
  }
  // idle life
  const flicker = settings.flash ? 0.02 : 0.09;
  if (porter) {
    porter.userData.body.position.y = Math.sin(elapsed * 2.1) * 0.018;
    porter.userData.lantern.rotation.z = Math.sin(elapsed * 2.6) * 0.14;
    porter.userData.light.intensity = 5.5 * (1 + Math.sin(elapsed * 11) * flicker + Math.sin(elapsed * 23.7) * flicker * 0.6);
  }
  watchmen.forEach((w, i) => {
    w.userData.body.position.y = Math.sin(elapsed * 1.8 + i * 2) * 0.015;
    w.userData.lantern.rotation.z = Math.sin(elapsed * 2.2 + i * 1.4) * 0.1;
    w.userData.light.intensity = 7 * (1 + Math.sin(elapsed * 9 + i * 3) * flicker);
  });
  lampLights.forEach((l, i) => {
    l.intensity = 6 * (1 + Math.sin(elapsed * 8 + i * 4) * flicker);
  });
  doorProps.forEach((prop, i) => {
    if (prop.userData.parcel.visible) {
      prop.userData.parcel.position.y = 0.84 + Math.sin(elapsed * 2.4 + i * 1.8) * 0.07;
      prop.userData.parcel.rotation.y = Math.sin(elapsed * 1.6 + i) * 0.4;
    }
    const s = 1 + Math.sin(elapsed * 3 + i * 2) * 0.07;
    prop.userData.ring.scale.set(s, s, 1);
  });
  MAT.vision.opacity = (settings.flash ? 0.44 : 0.46 + Math.sin(elapsed * 3.4) * 0.07);
  // Occlusion cutaway (M3): fade a stall (canopy + counter) or a
  // foreground south house when a figure stands in the row
  // behind it, so exact cells stay readable by eye.
  {
    const figures = [{ x: state.x, y: state.y },
      ...(screen === 'menu' ? guardsAt(level, ambientPhase) : guardsOf(level, state))];
    const fade = (entry, target) => {
      for (const m of entry.mats)
        m.opacity += (target - m.opacity) * Math.min(1, dt * 14);
    };
    for (const aw of stallAwnings) {
      const hidden = figures.some((f) => f.y === aw.y - 1 && Math.abs(f.x - aw.x) <= 1);
      fade(aw, hidden ? 0.1 : 1);
    }
    for (const fh of foregroundHouses) {
      // south row hides the row behind it; west/east houses
      // hide the column beside them (M6)
      const behind = (f) => fh.side === 'south'
        ? f.y === fh.y - 1 && Math.abs(f.x - fh.x) <= 1
        : fh.side === 'west'
          ? f.x === fh.x + 1 && Math.abs(f.y - fh.y) <= 1
          : f.x === fh.x - 1 && Math.abs(f.y - fh.y) <= 1;
      const hidden = figures.some(behind);
      // houses beside a gate/door stay half-faded so that
      // cell's ground marker is always visible
      const keyCell = [level.gate, ...level.doors].some((c) =>
        fh.side === 'south' ? c.y === fh.y - 1 && c.x === fh.x
          : fh.side === 'west' ? c.x === fh.x + 1 && c.y === fh.y
          : c.x === fh.x - 1 && c.y === fh.y);
      fade(fh, hidden ? 0.12 : keyCell ? 0.42 : 1);
    }
  }
  // pebble preview pulse: landing diamond breathes, stone bobs
  if (pebblePreview && pebblePreview.visible) {
    const u = pebblePreview.userData;
    const pulse = 1 + Math.sin(elapsed * 4.2) * 0.1;
    u.landing.userData.diamond.scale.set(pulse, pulse, 1);
    u.landing.userData.stone.position.y = 0.32 + Math.sin(elapsed * 4.2) * 0.06;
    u.hearers.forEach((ring, i) => {
      if (ring.visible) {
        const hp2 = 1 + Math.sin(elapsed * 5 + i) * 0.09;
        ring.scale.set(hp2, hp2, 1);
      }
    });
  }
  // particle bursts
  for (const pt of particlePool) {
    if (pt.life <= 0) continue;
    pt.life -= dt;
    if (pt.life <= 0) { pt.sprite.visible = false; pt.sprite.material.opacity = 0; continue; }
    pt.vel.y += pt.grav * dt;
    pt.sprite.position.addScaledVector(pt.vel, dt);
    const k = pt.life / pt.maxLife;
    pt.sprite.material.opacity = (settings.flash ? 0.5 : 0.9) * k;
    const sc = pt.size * (1.6 - k * 0.6);
    pt.sprite.scale.set(sc, sc, 1);
  }
  // chimney smoke drifting over the rooftops
  smokePuffs.forEach((puff, i) => {
    if (!smokeSources.length) { puff.sprite.visible = false; return; }
    const src = smokeSources[puff.src % smokeSources.length];
    const t = (elapsed * 0.14 + puff.phase) % 1;
    puff.sprite.visible = true;
    puff.sprite.position.set(src.x + t * 1.1, src.y + t * 1.9, src.z + Math.sin(t * 5 + i) * 0.14);
    const sc = 0.4 + t * 1.05;
    puff.sprite.scale.set(sc, sc * 0.72, 1);
    puff.sprite.material.opacity = 0.075 * Math.sin(t * Math.PI);
  });
  motes.rotation.y = elapsed * 0.014;
  motes.position.y = Math.sin(elapsed * 0.4) * 0.12;
  bloomPass.strength = settings.flash ? 0.16 : 0.38;
  mistBanks.forEach((mist, i) => {
    mist.position.x += dt * (0.22 + i * 0.03);
    if (mist.position.x > 18) mist.position.x = -18;
    mist.lookAt(camera.position.x, mist.position.y, camera.position.z);
  });
  bats.forEach((bat) => {
    const u = bat.userData;
    const a = elapsed * u.speed + u.phase;
    bat.position.set(Math.cos(a) * u.radius, u.height + Math.sin(elapsed * 1.3 + u.phase) * 0.5,
      Math.sin(a) * u.radius - 3);
    bat.rotation.y = -a;
    const flap = Math.sin(elapsed * 13 + u.phase * 3) * 0.75;
    u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
  });
  // camera shake from trauma
  trauma = Math.max(0, trauma - dt * 1.6);
  baseCamPos.copy(camera.position);
  const shakeAmp = trauma * trauma * 0.34 * (settings.shake / 100);
  if (shakeAmp > 0.0005) {
    camera.position.x += (Math.random() * 2 - 1) * shakeAmp;
    camera.position.y += (Math.random() * 2 - 1) * shakeAmp * 0.7;
  }
  camera.lookAt(camTarget);
  if (bloomEnabled) composer.render(); else renderer.render(scene, camera);
  camera.position.copy(baseCamPos);
}

// ---------- boot + test hook ----------
buildMenu();
const levelParam = parseInt(params.get('level') || '', 10);
if (levelParam >= 1 && levelParam <= LEVELS.length) startStreet(levelParam);
else showMenu();
resize();
requestAnimationFrame(animate);

window.__curfew = {
  version: VERSION,
  unlockAll: UNLOCK_ALL,
  start: (n) => startStreet(n),
  act: (a) => act(a),
  state: () => ({
    screen,
    paused,
    street: level.index,
    roman: level.roman,
    name: level.name,
    moves: state.moves,
    par: level.par,
    budget: level.budget,
    status: state.status,
    rank: state.rank,
    caughtReason: state.caughtReason,
    caughtPhase: state.caughtPhase,
    porter: { x: state.x, y: state.y },
    delivered: state.delivered.slice(),
    guards: screen === 'menu' ? guardsAt(level, ambientPhase) : guardsOf(level, state),
    pebbles: state.pebbles,
    lastDir: state.lastDir,
    systems: { ...level.systems },
    bellIn: bellCountdown(level, state),
    pebblePreview: (level.systems.pebbles && state.pebbles > 0 && state.status === 'sneaking')
      ? pebbleThrow(level, state, state.lastDir, guardsOf(level, state)) : null,
    animating: tweens.length > 0,
  }),
};
