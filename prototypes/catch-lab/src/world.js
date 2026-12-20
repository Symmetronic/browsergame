// The plush lake diorama: scene, lights, soft materials, cat, gull, fish, water and ripples.
import * as THREE from "three";

export const V3 = THREE.Vector3;
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const LAKE = { cx: 0, cz: -40, rx: 46, rz: 38 };
export const WATER_Y = -0.15;
export const FISH_Y = -0.5;
export const DOCK_Y = 0.32;
export const CAT_POS = new V3(0, DOCK_Y, -4.2);
export const inLake = (p, m = 0) =>
  ((p.x - LAKE.cx) / (LAKE.rx - m)) ** 2 + ((p.z - LAKE.cz) / (LAKE.rz - m)) ** 2 < 1;

export const SPECIES = [
  { name: "Minnow", color: 0xb9d3e0, belly: 0xf4f1e8, size: 0.24, speed: 1.4, yarn: 1, weight: 38, notes: 5, tempo: 0.52, wiggle: 0.35, voice: "small" },
  { name: "Perch", color: 0x9cc46a, belly: 0xf3eccb, size: 0.34, speed: 1.3, yarn: 3, weight: 30, notes: 7, tempo: 0.48, wiggle: 0.45, voice: "fish" },
  { name: "Trout", color: 0xe69a8a, belly: 0xfde7dc, size: 0.44, speed: 1.7, yarn: 6, weight: 22, notes: 9, tempo: 0.44, wiggle: 0.6, voice: "fish" },
  { name: "Golden Carp", color: 0xf7c04a, belly: 0xfff0c2, size: 0.58, speed: 2.0, yarn: 15, weight: 8, notes: 12, tempo: 0.4, wiggle: 0.8, voice: "fish" },
];

export const FUR = [
  { name: "Ginger", c: 0xf0a35e, d: 0xc9773a },
  { name: "Grey", c: 0xa9a9b4, d: 0x7c7c88 },
  { name: "Cream", c: 0xf3e2c4, d: 0xd8bf96 },
  { name: "Night", c: 0x4a4550, d: 0x2e2a33 },
  { name: "Mint", c: 0xa8dcc6, d: 0x79b9a0 },
];

// ---------------------------------------------------------------- renderer & scene
export const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector("#c3d"), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

export const scene = new THREE.Scene();
const FOG = 0xf6d2b8;
scene.fog = new THREE.Fog(FOG, 45, 150);
export const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 500);
scene.add(camera);

// evening sky dome with a vertical gradient
{
  const g = new THREE.SphereGeometry(300, 24, 16);
  const top = new THREE.Color(0x8fb8e8);
  const mid = new THREE.Color(0xf7c6b0);
  const low = new THREE.Color(0xffe1b8);
  const col = [];
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 300;
    const c = y > 0.25 ? mid.clone().lerp(top, Math.min(1, (y - 0.25) / 0.6)) : low.clone().lerp(mid, Math.max(0, (y + 0.1) / 0.35));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  // low sun disc
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xfff0c8, fog: false }));
  sunDisc.position.set(-90, 32, -250);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);
}

scene.add(new THREE.HemisphereLight(0xffe8d6, 0x6d8f6a, 1.6));
const sun = new THREE.DirectionalLight(0xffd2a1, 2.6);
sun.position.set(-14, 16, -18);
sun.target.position.set(0, 0, -3);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -6;
sun.shadow.camera.right = 6;
sun.shadow.camera.top = 6;
sun.shadow.camera.bottom = -6;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 60;
sun.shadow.radius = 6;
sun.shadow.bias = -0.0015;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight(0xbcd7ff, 0.7);
rim.position.set(8, 6, 10);
scene.add(rim);

// ---------------------------------------------------------------- plush materials
// Felt: matte with a velvet sheen. Fur: extra shells with a grain mask for a fuzzy silhouette.
export function felt(color, sheen = 0xffffff, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.95, metalness: 0, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(sheen), ...extra,
  });
}
export function soft(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...extra });
}

const grainTex = (() => {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const v = Math.random() ** 1.6 * 255;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.needsUpdate = true;
  return t;
})();
const shellCache = new Map();
function shellMaterial(color, layer, layers, length) {
  const key = `${color}-${layer}-${layers}-${length}`;
  if (shellCache.has(key)) return shellCache.get(key);
  const k = (layer + 1) / layers;
  const c = new THREE.Color(color).multiplyScalar(0.85 + 0.25 * k);
  const m = new THREE.MeshStandardMaterial({ color: c, roughness: 1, alphaMap: grainTex, alphaTest: 0.25 + 0.65 * k });
  const off = (length * k).toFixed(4);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `vec3 transformed = vec3(position) + normal * ${off};`);
  };
  m.customProgramCacheKey = () => "shell" + off;
  shellCache.set(key, m);
  return m;
}
// Adds fur shells to a mesh. Length is in the mesh's local units.
export function fuzz(mesh, color, length = 0.05, layers = 6) {
  for (let i = 0; i < layers; i++) {
    const s = new THREE.Mesh(mesh.geometry, shellMaterial(color, i, layers, length));
    s.castShadow = false;
    mesh.add(s);
  }
  return mesh;
}

const SPHERE = new THREE.SphereGeometry(1, 28, 20);
const SPHERE_LO = new THREE.SphereGeometry(1, 16, 12);
function blob(mat, sx, sy, sz, x = 0, y = 0, z = 0, geo = SPHERE) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------- plush cat (seen from behind)
export function makeCat(furIdx = 0) {
  const fur = FUR[furIdx] || FUR[0];
  const body = felt(fur.c, 0xfff4e0);
  const dark = felt(fur.d, 0xfff4e0);
  const pink = felt(0xf4a7b4);
  const cream = felt(0xfaf0e0);
  const cat = new THREE.Group();
  const torso = blob(body, 0.42, 0.46, 0.4, 0, 0.42, 0);
  fuzz(torso, fur.c, 0.07);
  const belly = blob(cream, 0.3, 0.32, 0.2, 0, 0.38, -0.25, SPHERE_LO);
  const hips = blob(body, 0.47, 0.3, 0.45, 0, 0.22, 0.04);
  fuzz(hips, fur.c, 0.06);
  const head = new THREE.Group();
  head.position.set(0, 0.98, -0.05);
  const skull = blob(body, 0.36, 0.32, 0.33, 0, 0, 0);
  fuzz(skull, fur.c, 0.08);
  const cheekL = blob(body, 0.2, 0.16, 0.18, -0.22, -0.1, -0.08, SPHERE_LO);
  const cheekR = blob(body, 0.2, 0.16, 0.18, 0.22, -0.1, -0.08, SPHERE_LO);
  head.add(skull, cheekL, cheekR);
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.2, 0.26, 0.02);
    ear.rotation.z = -s * 0.28;
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 16), body);
    outer.castShadow = true;
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 12), pink);
    inner.position.set(0, -0.02, -0.05);
    ear.add(outer, inner);
    head.add(ear);
  }
  // paws reaching forward to hold the rod
  const paws = [];
  for (const s of [-1, 1]) {
    const arm = blob(body, 0.11, 0.11, 0.26, s * 0.17, 0.55, -0.42, SPHERE_LO);
    arm.rotation.x = 0.5;
    const paw = blob(cream, 0.09, 0.08, 0.09, s * 0.12, 0.5, -0.64, SPHERE_LO);
    paws.push(paw);
    cat.add(arm, paw);
  }
  // tail made of blobs, animated as a soft chain
  const tail = [];
  for (let i = 0; i < 24; i++) {
    const r = 0.09 - i * 0.0016;
    const seg = blob(i >= 19 ? dark : body, r, r, r, 0, 0, 0, SPHERE_LO);
    fuzz(seg, i >= 19 ? fur.d : fur.c, 0.35, 3);
    tail.push(seg);
    cat.add(seg);
  }
  // rod in the paws
  const rod = new THREE.Group();
  rod.position.set(0.05, 0.5, -0.62);
  rod.rotation.set(-0.85, 0, -0.08);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 2.4, 8), soft(0x8a5a3a));
  stick.position.y = 1.0;
  stick.castShadow = true;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 10), felt(0xd94f5c));
  grip.position.y = -0.05;
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14), soft(0xe8e0d0));
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.07, 0.15, 0);
  const tip = new THREE.Object3D();
  tip.position.y = 2.2;
  rod.add(stick, grip, reel, tip);
  cat.add(torso, belly, hips, head, rod);
  cat.userData = { head, tail, tip, rod, phase: Math.random() * 10 };
  return cat;
}
export function animateCat(cat, t, excite = 0) {
  const { head, tail, rod } = cat.userData;
  head.rotation.z = Math.sin(t * 0.7) * 0.05;
  for (let i = 0; i < tail.length; i++) {
    const k = i / (tail.length - 1);
    const sway = Math.sin(t * (1.6 + excite * 3) - i * 0.6) * (0.03 + 0.1 * k) * (1 + excite);
    tail[i].position.set(0.24 + sway * k + Math.sin(k * 3) * 0.12 + k * k * k * 0.12, 0.12 + k * 0.78, 0.46 + Math.sin(k * 2.4) * 0.16);
  }
  rod.rotation.x = -0.85 - excite * 0.25 + Math.sin(t * 9) * 0.03 * excite;
}

// ---------------------------------------------------------------- plush gull
export const gull = (() => {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 1.4, 6, 12), soft(0x9b6b46));
  post.position.y = -0.25;
  post.castShadow = true;
  g.add(post);
  const bird = new THREE.Group();
  bird.position.y = 0.55;
  const white = felt(0xfbfaf6, 0xffffff);
  const grey = felt(0xa9b3bf);
  const orange = felt(0xf5a03a);
  const body = blob(white, 0.24, 0.24, 0.33, 0, 0.26, 0);
  fuzz(body, 0xfbfaf6, 0.05, 5);
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.16);
  const skull = blob(white, 0.17, 0.16, 0.17, 0, 0, 0);
  fuzz(skull, 0xfbfaf6, 0.05, 5);
  const beak = new THREE.Group();
  beak.position.set(0, -0.03, 0.16);
  const upper = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 14).rotateX(Math.PI / 2), orange);
  upper.position.z = 0.08;
  const lower = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 12).rotateX(Math.PI / 2), orange);
  lower.position.set(0, -0.035, 0.04);
  beak.add(upper, lower);
  const eyeW = felt(0xffffff);
  const eyeB = soft(0x1d1d24, { roughness: 0.3 });
  for (const s of [-1, 1]) {
    const e = blob(eyeW, 0.045, 0.05, 0.03, s * 0.1, 0.05, 0.12, SPHERE_LO);
    const p = blob(eyeB, 0.026, 0.03, 0.02, s * 0.105, 0.05, 0.145, SPHERE_LO);
    const brow = blob(grey, 0.05, 0.012, 0.02, s * 0.1, 0.11, 0.13, SPHERE_LO);
    brow.rotation.z = s * 0.35;
    head.add(e, p, brow);
  }
  head.add(skull, beak);
  const wings = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.position.set(s * 0.22, 0.34, 0);
    const wing = blob(grey, 0.07, 0.17, 0.32, 0, -0.08, -0.04);
    const tipW = blob(felt(0x4b4f58), 0.05, 0.1, 0.12, 0, -0.14, -0.3, SPHERE_LO);
    w.add(wing, tipW);
    wings.push(w);
    bird.add(w);
  }
  const tail = blob(grey, 0.12, 0.05, 0.16, 0, 0.18, -0.36, SPHERE_LO);
  for (const s of [-1, 1]) bird.add(blob(orange, 0.04, 0.1, 0.04, s * 0.08, 0.02, 0.02, SPHERE_LO));
  bird.add(body, head, tail);
  g.add(bird);
  g.position.set(1.2, DOCK_Y - 0.1, -1.6);
  scene.add(g);
  return { g, head, beak, lower, wings, talk: 0, flap: 0 };
})();
export function animateGull(dt, t, lookAt) {
  gull.g.rotation.y = Math.atan2(lookAt.x - gull.g.position.x, lookAt.z - gull.g.position.z);
  gull.talk = Math.max(0, gull.talk - dt);
  gull.flap = Math.max(0, gull.flap - dt);
  const talking = gull.talk > 0;
  gull.head.rotation.x = talking ? Math.sin(t * 9) * 0.12 - 0.1 : Math.sin(t * 0.8) * 0.05;
  gull.head.rotation.y = talking ? Math.sin(t * 3) * 0.15 : Math.sin(t * 0.4) * 0.3;
  gull.lower.rotation.x = talking ? Math.abs(Math.sin(t * 14)) * 0.5 : 0;
  const f = gull.flap > 0 ? Math.sin(t * 18) * 0.9 : 0;
  gull.wings[0].rotation.z = -f;
  gull.wings[1].rotation.z = f;
  if (Math.random() < dt * 0.04) gull.flap = 0.7;
}

// ---------------------------------------------------------------- plush fish
const fishMats = new Map();
export function makeFish(spIdx) {
  const sp = SPECIES[spIdx];
  if (!fishMats.has(spIdx)) {
    fishMats.set(spIdx, {
      body: felt(sp.color, 0xffffff, sp.yarn >= 15 ? { emissive: new THREE.Color(0x553300), emissiveIntensity: 0.4 } : {}),
      belly: felt(sp.belly),
      fin: felt(new THREE.Color(sp.color).multiplyScalar(0.8).getHex()),
    });
  }
  const m = fishMats.get(spIdx);
  const s = sp.size;
  const g = new THREE.Group();
  const body = blob(m.body, s * 0.45, s * 0.55, s * 1.1, 0, 0, 0);
  const belly = blob(m.belly, s * 0.38, s * 0.35, s * 0.85, 0, -s * 0.2, s * 0.05, SPHERE_LO);
  const tail = new THREE.Group();
  tail.position.z = -s * 1.0;
  const fin1 = blob(m.fin, s * 0.08, s * 0.32, s * 0.32, 0, s * 0.18, -s * 0.25, SPHERE_LO);
  fin1.rotation.x = 0.6;
  const fin2 = blob(m.fin, s * 0.08, s * 0.32, s * 0.32, 0, -s * 0.18, -s * 0.25, SPHERE_LO);
  fin2.rotation.x = -0.6;
  tail.add(fin1, fin2);
  const dorsal = blob(m.fin, s * 0.06, s * 0.25, s * 0.4, 0, s * 0.5, -s * 0.1, SPHERE_LO);
  const eyeW = felt(0xffffff);
  const eyeB = soft(0x15151b, { roughness: 0.25 });
  for (const k of [-1, 1]) {
    g.add(blob(eyeW, s * 0.14, s * 0.16, s * 0.12, k * s * 0.34, s * 0.12, s * 0.6, SPHERE_LO));
    g.add(blob(eyeB, s * 0.08, s * 0.1, s * 0.07, k * s * 0.42, s * 0.13, s * 0.66, SPHERE_LO));
  }
  g.add(body, belly, tail, dorsal);
  g.userData.tail = tail;
  return g;
}

// ---------------------------------------------------------------- landscape
function buildWorld() {
  const ellipse = (rx, rz, Cls) => {
    const p = new Cls();
    p.absellipse(LAKE.cx, -LAKE.cz, rx, rz, 0, Math.PI * 2, false);
    return p;
  };
  // rolling meadow with a hole for the lake
  const ground = new THREE.Shape();
  ground.moveTo(-280, -280);
  ground.lineTo(280, -280);
  ground.lineTo(280, 280);
  ground.lineTo(-280, 280);
  ground.lineTo(-280, -280);
  ground.holes.push(ellipse(LAKE.rx + 2.5, LAKE.rz + 2.5, THREE.Path));
  const gg = new THREE.ShapeGeometry(ground, 72);
  gg.rotateX(-Math.PI / 2);
  // tessellate for gentle hills: displace far vertices only
  const gm = new THREE.Mesh(gg, soft(0x9ccc7a));
  gm.position.y = 0.05;
  gm.receiveShadow = true;
  scene.add(gm);
  const sand = ellipse(LAKE.rx + 2.5, LAKE.rz + 2.5, THREE.Shape);
  sand.holes.push(ellipse(LAKE.rx - 0.5, LAKE.rz - 0.5, THREE.Path));
  const sg = new THREE.ShapeGeometry(sand, 72);
  sg.rotateX(-Math.PI / 2);
  const sm = new THREE.Mesh(sg, soft(0xf0d9a8));
  sm.receiveShadow = true;
  scene.add(sm);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), soft(0x4f8a7a));
  bottom.scale.set(LAKE.rx, 1, LAKE.rz);
  bottom.position.set(LAKE.cx, -1.6, LAKE.cz);
  scene.add(bottom);

  // soft hills around
  const hillM = [soft(0x8fbf78), soft(0x7fb27a), soft(0xa3c98a)];
  for (let i = 0; i < 16; i++) {
    const a = rand(0, Math.PI * 2);
    const k = rand(1.7, 2.6);
    const h = blob(hillM[i % 3], rand(16, 30), rand(6, 14), rand(14, 26), LAKE.cx + Math.cos(a) * LAKE.rx * k, -2, LAKE.cz + Math.sin(a) * LAKE.rz * k, SPHERE_LO);
    h.castShadow = false;
    h.receiveShadow = false;
    if (Math.hypot(h.position.x, h.position.z) > 45) scene.add(h);
  }
  // round plush trees
  const trunkM = soft(0x9b6b46);
  const crowns = [felt(0x6fb27a, 0xe8ffe0), felt(0x86c07f, 0xe8ffe0), felt(0x5fa58a, 0xe8ffe0), felt(0xe9a5b5, 0xffeef2)];
  const trunkG = new THREE.CapsuleGeometry(0.22, 1.4, 4, 8);
  for (let i = 0; i < 70; i++) {
    const a = rand(0, Math.PI * 2);
    const k = rand(1.12, 1.7);
    const x = LAKE.cx + Math.cos(a) * LAKE.rx * k;
    const z = LAKE.cz + Math.sin(a) * LAKE.rz * k;
    if (Math.hypot(x, z) < 10) continue;
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(trunkG, trunkM);
    trunk.position.y = 0.8;
    const cm = Math.random() < 0.12 ? crowns[3] : crowns[i % 3];
    t.add(trunk, blob(cm, 1.4, 1.3, 1.4, 0, 2.4, 0, SPHERE_LO), blob(cm, 1.0, 0.95, 1.0, rand(-0.6, 0.6), 3.3, rand(-0.5, 0.5), SPHERE_LO));
    t.position.set(x, 0, z);
    t.scale.setScalar(rand(0.9, 1.8));
    scene.add(t);
  }
  // pebbles and reeds near the shore
  const pebble = soft(0xc9c2b8);
  for (let i = 0; i < 30; i++) {
    const a = rand(0, Math.PI * 2);
    const k = rand(0.99, 1.08);
    const p = blob(pebble, rand(0.3, 0.9), rand(0.2, 0.4), rand(0.3, 0.8), LAKE.cx + Math.cos(a) * LAKE.rx * k, 0, LAKE.cz + Math.sin(a) * LAKE.rz * k, SPHERE_LO);
    if (Math.hypot(p.position.x, p.position.z) > 4) scene.add(p);
  }
  const reedM = soft(0x7fa65a);
  const headM = felt(0x8a5a3a);
  const reedG = new THREE.CapsuleGeometry(0.03, 1.3, 2, 6);
  const headG = new THREE.CapsuleGeometry(0.07, 0.22, 4, 8);
  const reeds = [];
  for (let i = 0; i < 36; i++) {
    const a = rand(0, Math.PI * 2);
    const cx = LAKE.cx + Math.cos(a) * LAKE.rx * 0.985;
    const cz = LAKE.cz + Math.sin(a) * LAKE.rz * 0.985;
    if (Math.hypot(cx, cz) < 5) continue;
    for (let j = 0; j < 5; j++) {
      const r = new THREE.Group();
      const st = new THREE.Mesh(reedG, reedM);
      st.position.y = 0.65;
      const hd = new THREE.Mesh(headG, headM);
      hd.position.y = 1.35;
      r.add(st, hd);
      r.position.set(cx + rand(-1, 1), -0.25, cz + rand(-1, 1));
      r.scale.setScalar(rand(0.8, 1.3));
      r.userData.ph = rand(0, 6);
      reeds.push(r);
      scene.add(r);
    }
  }
  // a few reed clumps next to the pier
  for (const [x, z] of [[-2.4, -1.2], [2.6, -0.8], [-3.2, -3.5]]) {
    for (let j = 0; j < 6; j++) {
      const r = new THREE.Group();
      const st = new THREE.Mesh(reedG, reedM);
      st.position.y = 0.65;
      const hd = new THREE.Mesh(headG, headM);
      hd.position.y = 1.35;
      r.add(st, hd);
      r.position.set(x + rand(-0.5, 0.5), -0.3, z + rand(-0.5, 0.5));
      r.userData.ph = rand(0, 6);
      reeds.push(r);
      scene.add(r);
    }
  }
  // lily pads
  const padM = felt(0x6fae6a);
  const flowerM = felt(0xffc2d4);
  for (let i = 0; i < 22; i++) {
    const p = new V3(rand(-30, 30), 0, rand(-60, -5));
    if (!inLake(p, 3) || Math.hypot(p.x, p.z + 4) < 4) continue;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 20, 1, false, 0.3, Math.PI * 2 - 0.6), padM);
    pad.position.set(p.x, WATER_Y + 0.03, p.z);
    pad.scale.setScalar(rand(0.6, 1.3));
    pad.rotation.y = rand(0, 6);
    scene.add(pad);
    if (Math.random() < 0.35) scene.add(blob(flowerM, 0.12, 0.09, 0.12, p.x, WATER_Y + 0.1, p.z, SPHERE_LO));
  }
  // pier: rounded planks and posts
  const wood = soft(0xc08a5c);
  const woodDark = soft(0x9b6b46);
  const plankG = new THREE.CapsuleGeometry(0.11, 1.75, 4, 10).rotateZ(Math.PI / 2);
  for (let i = 0; i < 30; i++) {
    const p = new THREE.Mesh(plankG, i % 3 === 0 ? woodDark : wood);
    p.position.set(rand(-0.02, 0.02), DOCK_Y - 0.1, 3 - i * 0.25);
    p.scale.set(1, 0.6, 1);
    p.receiveShadow = true;
    p.castShadow = true;
    scene.add(p);
  }
  const postG = new THREE.CapsuleGeometry(0.11, 1.6, 4, 10);
  for (const z of [-4.6, -2.2, 0.2]) {
    for (const x of [-0.95, 0.95]) {
      const post = new THREE.Mesh(postG, woodDark);
      post.position.set(x, -0.6, z);
      scene.add(post);
    }
  }
  // lantern on the pier
  const lantern = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 1.2, 4, 8), woodDark);
  pole.position.y = 0.6;
  const glass = blob(new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffc870, emissiveIntensity: 1.4 }), 0.12, 0.15, 0.12, 0, 1.3, 0, SPHERE_LO);
  glass.castShadow = false;
  lantern.add(pole, glass);
  lantern.position.set(-0.85, DOCK_Y, -3.6);
  scene.add(lantern);
  const glow = new THREE.PointLight(0xffc27a, 2.2, 6, 1.6);
  glow.position.set(-0.85, DOCK_Y + 1.3, -3.6);
  scene.add(glow);
  // puffy clouds
  const cloudM = new THREE.MeshStandardMaterial({ color: 0xfff3ea, roughness: 1, emissive: 0xffd9c2, emissiveIntensity: 0.25, fog: false });
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 5; j++) c.add(blob(cloudM, rand(5, 9), rand(3, 5), rand(4, 7), j * 6 - 12, rand(-1, 2), rand(-2, 2), SPHERE_LO));
    c.children.forEach((b) => (b.castShadow = false));
    c.position.set(rand(-160, 160), rand(45, 75), rand(-220, -80));
    c.userData.v = rand(0.5, 1.4);
    clouds.push(c);
    scene.add(c);
  }
  return { reeds, clouds };
}
const deco = buildWorld();

// water: smooth, gently moving surface
const waterGeo = new THREE.PlaneGeometry(LAKE.rx * 2 + 6, LAKE.rz * 2 + 6, 56, 48);
waterGeo.rotateX(-Math.PI / 2);
const waterBase = waterGeo.attributes.position.array.slice();
const water = new THREE.Mesh(
  waterGeo,
  new THREE.MeshPhysicalMaterial({
    color: 0x5fb3c2, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.72, clearcoat: 0.6, sheen: 0.4, sheenColor: new THREE.Color(0xffd6b0),
  }),
);
water.position.set(LAKE.cx, WATER_Y, LAKE.cz);
water.receiveShadow = true;
scene.add(water);

// ripples
const rippleGeo = new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2);
const ripples = [];
export function ripple(p, size = 1, life = 1.4) {
  const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
  m.position.set(p.x, WATER_Y + 0.05, p.z);
  scene.add(m);
  ripples.push({ m, t: 0, life, size });
}

// fireflies / pollen drifting near the pier
const motes = (() => {
  const n = 40;
  const g = new THREE.BufferGeometry();
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = rand(-8, 8);
    arr[i * 3 + 1] = rand(0.3, 3);
    arr[i * 3 + 2] = rand(-14, 2);
  }
  g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff1b0, size: 0.06, transparent: true, opacity: 0.8, depthWrite: false }));
  scene.add(p);
  return { p, base: arr.slice() };
})();

export function updateWorld(dt, t) {
  const p = waterGeo.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    const x = waterBase[i];
    const z = waterBase[i + 2];
    p[i + 1] = Math.sin(x * 0.22 + t * 0.9) * 0.04 + Math.cos(z * 0.27 + t * 0.7) * 0.035;
  }
  waterGeo.attributes.position.needsUpdate = true;
  if (Math.floor(t * 10) % 3 === 0) waterGeo.computeVertexNormals();
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.t += dt;
    const k = r.t / r.life;
    r.m.scale.setScalar(r.size * (0.2 + k * 1.6));
    r.m.material.opacity = 0.55 * (1 - k);
    if (k >= 1) {
      scene.remove(r.m);
      r.m.material.dispose();
      ripples.splice(i, 1);
    }
  }
  for (const r of deco.reeds) r.rotation.z = Math.sin(t * 0.8 + r.userData.ph) * 0.06;
  for (const c of deco.clouds) {
    c.position.x += c.userData.v * dt;
    if (c.position.x > 180) c.position.x = -180;
  }
  const mp = motes.p.geometry.attributes.position.array;
  for (let i = 0; i < mp.length; i += 3) {
    mp[i] = motes.base[i] + Math.sin(t * 0.3 + i) * 0.6;
    mp[i + 1] = motes.base[i + 1] + Math.sin(t * 0.5 + i * 0.7) * 0.3;
  }
  motes.p.geometry.attributes.position.needsUpdate = true;
}

// marker ring around the hooked fish
export const fishRing = new THREE.Mesh(
  new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x7dffa8, transparent: true, opacity: 0.8, depthWrite: false, depthTest: false }),
);
fishRing.renderOrder = 6;
fishRing.visible = false;
scene.add(fishRing);
// aim reticle on the water
export const reticle = new THREE.Mesh(
  new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false }),
);
reticle.renderOrder = 5;
reticle.visible = false;
scene.add(reticle);
// fishing line and bobber
export const bobber = (() => {
  const b = new THREE.Group();
  b.add(blob(felt(0xe5484d), 0.09, 0.08, 0.09, 0, 0.02, 0, SPHERE_LO), blob(felt(0xffffff), 0.085, 0.05, 0.085, 0, -0.04, 0, SPHERE_LO));
  b.visible = false;
  scene.add(b);
  return b;
})();
const lineGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 16), 3));
export const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x3a2f2a, transparent: true, opacity: 0.8 }));
line.frustumCulled = false;
line.visible = false;
scene.add(line);
export function updateLine(a, b, sag) {
  const arr = lineGeo.attributes.position.array;
  for (let i = 0; i < 16; i++) {
    const k = i / 15;
    arr[i * 3] = a.x + (b.x - a.x) * k;
    arr[i * 3 + 1] = a.y + (b.y - a.y) * k - Math.sin(Math.PI * k) * sag;
    arr[i * 3 + 2] = a.z + (b.z - a.z) * k;
  }
  lineGeo.attributes.position.needsUpdate = true;
}

export function resize(w, h) {
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const aspect = w / h;
  camera.fov = clamp((2 * Math.atan(Math.tan((33 * Math.PI) / 180) / aspect) * 180) / Math.PI, 50, 80);
  camera.updateProjectionMatrix();
}
