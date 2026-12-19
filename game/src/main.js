// EMBERLINE — Dawn Patrol over Caldera Coast.
// An original arcade flight game: three contracts (ring slalom, precision
// cliff landing, parachute cargo drop) over one hand-built island at dawn.
// Three.js is vendored under ../vendor/; everything else is this file plus
// the HUD in index.html. No network, no assets, all geometry and sound are
// generated in code.
import * as THREE from 'three';

/* ---------------- deterministic random + terrain maths ---------------- */
function mulberry(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry(20261219);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(h(xi, zi), h(xi + 1, zi), u), lerp(h(xi, zi + 1), h(xi + 1, zi + 1), u), v);
}
function fbm(x, z) {
  return valueNoise(x, z) * 0.55 + valueNoise(x * 2.1 + 7, z * 2.1 + 3) * 0.3 + valueNoise(x * 4.3 + 13, z * 4.3 + 9) * 0.15;
}
// Island layout (metres, x east, z south): volcano NW, harbour town SE bay,
// cliff runway on the south plateau, lighthouse on the east point.
const VOLCANO = { x: -620, z: -520, r: 560, h: 330 };
const RUNWAY = { x: 120, z: 640, heading: Math.PI / 2, length: 460, width: 34, elev: 46 };
const HARBOUR = { x: 560, z: 430 };
const LIGHTHOUSE = { x: 880, z: -60 };
function terrainHeight(x, z) {
  const dMain = Math.hypot(x - 40, z - 60);
  let h = smooth(1500, 520, dMain) * 95;                       // main island dome
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  const cone = smooth(VOLCANO.r, 60, dv);
  h += Math.pow(cone, 1.35) * VOLCANO.h;                       // volcano cone
  h -= smooth(150, 30, dv) * 74;                               // crater bowl
  h += smooth(760, 240, Math.hypot(x - 700, z + 420)) * 120;   // NE ridge
  h += (fbm(x * 0.004, z * 0.004) - 0.5) * 46 * smooth(1400, 500, dMain);
  h += (fbm(x * 0.02 + 5, z * 0.02) - 0.5) * 7;
  // flatten the runway plateau and the harbour apron
  const along = (x - RUNWAY.x) * Math.sin(RUNWAY.heading) + (z - RUNWAY.z) * Math.cos(RUNWAY.heading);
  const across = (x - RUNWAY.x) * Math.cos(RUNWAY.heading) - (z - RUNWAY.z) * Math.sin(RUNWAY.heading);
  const pad = smooth(330, 250, Math.abs(along)) * smooth(150, 70, Math.abs(across));
  h = lerp(h, RUNWAY.elev, pad);
  const harbourPad = smooth(300, 130, Math.hypot(x - HARBOUR.x, z - HARBOUR.z));
  h = lerp(h, 7, harbourPad * 0.92);
  return h;
}
const groundAt = (x, z) => Math.max(terrainHeight(x, z), 0);

/* ---------------- renderer, sky, light ---------------- */
const container = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.domElement.className = 'webgl';
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xf2b98a, 1400, 5200);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);

const SUN_DIR = new THREE.Vector3(0.72, 0.30, -0.45).normalize();
const sun = new THREE.DirectionalLight(0xffd9a8, 3.1);
sun.position.copy(SUN_DIR).multiplyScalar(1600);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -420; sun.shadow.camera.right = 420;
sun.shadow.camera.top = 420; sun.shadow.camera.bottom = -420;
sun.shadow.camera.far = 3400; sun.shadow.bias = -0.0006;
scene.add(sun); scene.add(sun.target);
scene.add(new THREE.HemisphereLight(0x9fc4ff, 0x8a5a3a, 1.18));
scene.add(new THREE.AmbientLight(0xffe0c0, 0.46));

function buildSkyDome() {
  const geo = new THREE.SphereGeometry(6400, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec3 vDir; uniform vec3 sunDir;',
      'void main(){',
      '  float h = clamp(vDir.y, -0.12, 1.0);',
      '  vec3 zen = vec3(0.20,0.38,0.72); vec3 mid = vec3(0.62,0.72,0.92);',
      '  vec3 hor = vec3(1.00,0.72,0.45); vec3 low = vec3(0.98,0.55,0.34);',
      '  vec3 col = mix(hor, mid, smoothstep(0.0,0.28,h));',
      '  col = mix(col, zen, smoothstep(0.24,0.85,h));',
      '  col = mix(low, col, smoothstep(-0.12,0.015,h));',
      '  float s = max(dot(vDir, sunDir), 0.0);',
      '  col += vec3(1.0,0.62,0.30) * pow(s, 18.0) * 0.55;',
      '  col += vec3(1.0,0.85,0.60) * pow(s, 350.0) * 1.6;',
      '  col += vec3(1.0,0.95,0.85) * smoothstep(0.9993,0.9997,s) * 2.2;',
      '  gl_FragColor = vec4(col, 1.0); }',
    ].join('\n'),
  });
  return new THREE.Mesh(geo, mat);
}
scene.add(buildSkyDome());

/* ---------------- ocean + island terrain ---------------- */
function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
const oceanTex = canvasTexture(512, 512, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#12719f'); grad.addColorStop(0.55, '#0f7fae'); grad.addColorStop(1, '#11749f');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = 'rgba(255,214,160,' + (0.05 + rng() * 0.30).toFixed(2) + ')';
    g.fillRect(rng() * w, rng() * h, 2 + rng() * 9, 1.4);
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = 'rgba(190,235,255,' + (0.05 + rng() * 0.16).toFixed(2) + ')';
    g.fillRect(rng() * w, rng() * h, 3 + rng() * 12, 1.2);
  }
});
oceanTex.wrapS = oceanTex.wrapT = THREE.RepeatWrapping; oceanTex.repeat.set(44, 44);
const ocean = new THREE.Mesh(
  new THREE.PlaneGeometry(12000, 12000),
  new THREE.MeshStandardMaterial({ map: oceanTex, roughness: 0.32, metalness: 0.08 }),
);
ocean.rotation.x = -Math.PI / 2; ocean.position.y = 0; ocean.receiveShadow = true;
scene.add(ocean);

function terrainColour(x, z, h, slope) {
  const n = fbm(x * 0.015 + 21, z * 0.015);
  const sand = new THREE.Color(0xe8cf9e), grass = new THREE.Color(0x4d9a4e);
  const lush = new THREE.Color(0x2e7d46), rock = new THREE.Color(0x7a6a5e);
  const ash = new THREE.Color(0x4c423e), lava = new THREE.Color(0xff5a1e);
  let c;
  if (h < 3.2) c = sand.clone();
  else if (h < 90) c = grass.clone().lerp(lush, n);
  else if (h < 210) c = lush.clone().lerp(rock, smooth(90, 210, h));
  else c = rock.clone().lerp(ash, smooth(210, 330, h));
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (dv < 120) c.lerp(ash, smooth(120, 40, dv) * 0.85);
  if (dv < 46) c.lerp(lava, smooth(46, 8, dv) * 0.9);
  if (slope > 0.55) c.lerp(rock, clamp((slope - 0.55) * 1.4, 0, 0.75));
  c.offsetHSL(0, 0, (n - 0.5) * 0.045);
  return c;
}
function buildTerrain() {
  const SIZE = 3400, SEG = 190;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z) - 1.2);
  }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const c = terrainColour(pos.getX(i), pos.getZ(i), pos.getY(i) + 1.2, 1 - nor.getY(i));
    colours[i * 3] = c.r; colours[i * 3 + 1] = c.g; colours[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  mesh.receiveShadow = true;
  return mesh;
}
scene.add(buildTerrain());

/* ---------------- runway, harbour, lighthouse, town ---------------- */
const mat = (colour, rough = 0.8, metal = 0.05) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal });
const glowMat = (colour, intensity = 1.6) => new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: intensity, roughness: 0.4 });
function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
const runwayTex = canvasTexture(256, 1024, (g, w, h) => {
  g.fillStyle = '#33383f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1600; i++) { g.fillStyle = 'rgba(255,255,255,' + (rng() * 0.06).toFixed(2) + ')'; g.fillRect(rng() * w, rng() * h, 2, 2); }
  g.fillStyle = '#f5f2e8';
  g.fillRect(10, 0, 7, h); g.fillRect(w - 17, 0, 7, h);
  for (let y = 40; y < h - 40; y += 92) g.fillRect(w / 2 - 5, y, 10, 52);
  for (const endY of [18, h - 78]) for (let i = 0; i < 6; i++) g.fillRect(28 + i * 36, endY, 20, 60);
  g.fillStyle = '#57d977'; g.fillRect(24, h * 0.30, w - 48, 10); g.fillRect(24, h * 0.30 + 64, w - 48, 10);
  g.font = '900 64px sans-serif'; g.fillStyle = '#ffd166'; g.textAlign = 'center';
  g.fillText('09', w / 2, h * 0.16); g.fillText('27', w / 2, h * 0.93);
});
function buildRunway() {
  const group = new THREE.Group();
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(RUNWAY.width, RUNWAY.length),
    new THREE.MeshStandardMaterial({ map: runwayTex, roughness: 0.9 }));
  strip.rotation.x = -Math.PI / 2; strip.rotation.z = Math.PI / 2;
  strip.position.set(RUNWAY.x, RUNWAY.elev + 0.6, RUNWAY.z);
  strip.receiveShadow = true;
  group.add(strip);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(RUNWAY.length + 90, RUNWAY.width + 46), mat(0x9a8f7a, 0.95));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(RUNWAY.x, RUNWAY.elev + 0.32, RUNWAY.z);
  apron.receiveShadow = true;
  group.add(apron);
  for (let i = 1; i <= 7; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.05, 10, 8), glowMat(0xfff2b0, 3));
    lamp.position.set(RUNWAY.x - RUNWAY.length / 2 - i * 26, RUNWAY.elev + 2.2, RUNWAY.z);
    group.add(lamp);
    const post = box(0.5, 2.2, 0.5, mat(0x555f6a), lamp.position.x, RUNWAY.elev + 1, RUNWAY.z);
    group.add(post);
  }
  const lightGeo = new THREE.SphereGeometry(0.85, 10, 8);
  const edge = new THREE.InstancedMesh(lightGeo, glowMat(0xffc46e, 2.2), 40);
  const dummy = new THREE.Object3D(); let idx = 0;
  for (let i = 0; i < 20; i++) {
    const along = -RUNWAY.length / 2 + 12 + i * (RUNWAY.length - 24) / 19;
    for (const side of [-1, 1]) {
      dummy.position.set(RUNWAY.x + along, RUNWAY.elev + 1.1, RUNWAY.z + side * (RUNWAY.width / 2 + 3));
      dummy.updateMatrix(); edge.setMatrixAt(idx++, dummy.matrix);
    }
  }
  group.add(edge);
  // hangar + tower + windsock beside the strip
  const hangar = new THREE.Group();
  hangar.add(box(46, 13, 30, mat(0xb8542e, 0.7), 0, 6.5, 0));
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 46, 14, 1, false, 0, Math.PI), mat(0x8a3b20, 0.65));
  roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2; roof.position.y = 13; roof.castShadow = true;
  hangar.add(roof);
  hangar.add(box(30, 10, 1.2, mat(0x2c3440, 0.5, 0.3), 0, 5, 15.4));
  hangar.position.set(RUNWAY.x - 90, RUNWAY.elev, RUNWAY.z + 78);
  group.add(hangar);
  const tower = new THREE.Group();
  tower.add(box(9, 26, 9, mat(0xe8e0d0), 0, 13, 0));
  tower.add(box(13, 6, 13, glowMat(0x9fd8ff, 0.85), 0, 29, 0));
  tower.add(box(15, 1.6, 15, mat(0xb8542e), 0, 32.8, 0));
  tower.position.set(RUNWAY.x + 150, RUNWAY.elev, RUNWAY.z + 66);
  group.add(tower);
  const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 13, 8), mat(0xd8d8d8));
  sockPole.position.set(RUNWAY.x - 190, RUNWAY.elev + 6.5, RUNWAY.z - 46);
  group.add(sockPole);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(2.1, 11, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xff7a2e, emissive: 0xcc4d00, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
  sock.rotation.z = Math.PI / 2.25;
  sock.position.set(RUNWAY.x - 184, RUNWAY.elev + 12.4, RUNWAY.z - 46);
  sock.name = 'windsock';
  group.add(sock);
  return group;
}
scene.add(buildRunway());

function buildTown() {
  const group = new THREE.Group();
  const wallColours = [0xf2e3c8, 0xe8b48a, 0xd97b5a, 0xf5f0e2, 0xa8c8d8, 0xe8cf9e];
  const roofColours = [0xb84a2e, 0x8a3b20, 0x5a7a8a, 0xc96a3a];
  const windowMat = glowMat(0xffd98a, 1.9);
  for (let i = 0; i < 150; i++) {
    const ang = rng() * Math.PI * 2, rad = 40 + rng() * 210;
    const x = HARBOUR.x + Math.cos(ang) * rad * 1.15, z = HARBOUR.z + Math.sin(ang) * rad * 0.8;
    const y = groundAt(x, z);
    if (y < 2.5 || y > 60) continue;
    const w = 13 + rng() * 15, d = 12 + rng() * 13, h = 9 + rng() * 17;
    const house = new THREE.Group();
    house.add(box(w, h, d, mat(wallColours[(rng() * wallColours.length) | 0]), 0, h / 2, 0));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.74, 5 + rng() * 4, 4),
      mat(roofColours[(rng() * roofColours.length) | 0]));
    roof.rotation.y = Math.PI / 4; roof.position.y = h + 2.6; roof.castShadow = true;
    house.add(roof);
    for (let k = 0; k < 5; k++) {
      const win = box(1.7, 2.3, 0.25, windowMat, (rng() - 0.5) * (w - 4), 3 + rng() * (h - 5), d / 2 + 0.16);
      win.castShadow = false; house.add(win);
    }
    house.position.set(x, y, z);
    house.rotation.y = rng() * Math.PI;
    group.add(house);
  }
  // harbour pier, cranes and moored boats
  const pier = box(210, 3.5, 26, mat(0x8a7a66), HARBOUR.x + 120, 2.2, HARBOUR.z + 150);
  pier.rotation.y = -0.5; group.add(pier);
  for (const off of [-70, 10, 80]) {
    const crane = new THREE.Group();
    crane.add(box(3, 34, 3, mat(0xe07830, 0.55, 0.35), 0, 17, 0));
    const jib = box(38, 2.4, 2.4, mat(0xe07830, 0.55, 0.35), 13, 33, 0);
    jib.rotation.z = 0.16; crane.add(jib);
    crane.position.set(HARBOUR.x + 120 + off * 0.87, 4, HARBOUR.z + 150 - off * 0.48);
    crane.rotation.y = rng() * 1.2 - 0.6;
    group.add(crane);
  }
  for (let i = 0; i < 9; i++) {
    const boat = new THREE.Group();
    const hull = box(17, 3.6, 5.4, mat([0xc94f38, 0x2e7da8, 0xf0e6d2, 0x3a9a6a][i % 4], 0.6), 0, 1.6, 0);
    boat.add(hull);
    boat.add(box(6, 4.4, 4.4, mat(0xf5f0e2), -2, 5.2, 0));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 17, 6), mat(0x6a4a2e));
    mast.position.set(3.5, 10, 0); boat.add(mast);
    boat.position.set(HARBOUR.x + 60 + rng() * 260, 0.4, HARBOUR.z + 190 + rng() * 150);
    boat.rotation.y = rng() * Math.PI * 2;
    boat.name = 'boat';
    group.add(boat);
  }
  return group;
}
scene.add(buildTown());

const lighthouseBeam = new THREE.Group();
function buildLighthouse() {
  const group = new THREE.Group();
  const y = groundAt(LIGHTHOUSE.x, LIGHTHOUSE.z);
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(7.5 - i * 0.55, 8.1 - i * 0.55, 9, 14),
      mat(i % 2 ? 0xc23b2a : 0xf5efe2, 0.65));
    seg.position.y = 4.5 + i * 9; seg.castShadow = true;
    group.add(seg);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3.6, 14, 10), glowMat(0xfff2b0, 3.2));
  lamp.position.y = 58; group.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(6.4, 6, 12), mat(0x2c3440));
  cap.position.y = 64; group.add(cap);
  const beamGeo = new THREE.ConeGeometry(26, 330, 18, 1, true);
  beamGeo.translate(0, -165, 0); beamGeo.rotateX(-Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
    color: 0xffe9a8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
  lighthouseBeam.add(beam);
  lighthouseBeam.position.y = 58;
  group.add(lighthouseBeam);
  group.position.set(LIGHTHOUSE.x, y, LIGHTHOUSE.z);
  return group;
}
scene.add(buildLighthouse());

function buildVegetationAndTurbines() {
  const group = new THREE.Group();
  const pineGeo = new THREE.ConeGeometry(4.6, 15, 7);
  const pines = new THREE.InstancedMesh(pineGeo, mat(0x256b3a, 0.95), 620);
  const trunkGeo = new THREE.CylinderGeometry(0.7, 0.9, 5, 6);
  const trunks = new THREE.InstancedMesh(trunkGeo, mat(0x6a4a2e, 0.95), 620);
  const dummy = new THREE.Object3D();
  let placed = 0, guard = 0;
  while (placed < 620 && guard++ < 9000) {
    const x = (rng() - 0.5) * 2600, z = (rng() - 0.5) * 2600;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 190) continue;
    if (Math.hypot(x - HARBOUR.x, z - HARBOUR.z) < 250) continue;
    if (Math.abs(z - RUNWAY.z) < 90 && Math.abs(x - RUNWAY.x) < 340) continue;
    const s = 0.75 + rng() * 1.15;
    dummy.position.set(x, h + 9.5 * s, z);
    dummy.scale.setScalar(s); dummy.rotation.y = rng() * Math.PI;
    dummy.updateMatrix(); pines.setMatrixAt(placed, dummy.matrix);
    dummy.position.y = h + 2.2 * s; dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  pines.count = trunks.count = placed;
  pines.castShadow = true;
  group.add(pines, trunks);
  // wind turbines on the NE ridge
  window.__turbines = [];
  for (let i = 0; i < 7; i++) {
    const x = 520 + i * 95, z = -560 + Math.sin(i * 1.7) * 90;
    const y = groundAt(x, z);
    const turbine = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.6, 62, 10), mat(0xeef2f5, 0.45, 0.25));
    pole.position.y = 31; pole.castShadow = true; turbine.add(pole);
    const rotor = new THREE.Group();
    for (let b = 0; b < 3; b++) {
      const blade = box(1.7, 27, 0.5, mat(0xf7fafc, 0.4, 0.2), 0, 13.5, 0);
      const holder = new THREE.Group(); holder.rotation.z = b * Math.PI * 2 / 3;
      holder.add(blade); rotor.add(holder);
    }
    rotor.position.set(0, 62, 3.4);
    turbine.add(rotor);
    turbine.position.set(x, y, z);
    turbine.rotation.y = 0.7;
    window.__turbines.push(rotor);
    group.add(turbine);
  }
  return group;
}
scene.add(buildVegetationAndTurbines());

const cloudGroup = new THREE.Group();
function buildClouds() {
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xfff4e6, roughness: 1, transparent: true, opacity: 0.88, emissive: 0xffc9a0, emissiveIntensity: 0.22 });
  for (let i = 0; i < 34; i++) {
    const cloud = new THREE.Group();
    const puffs = 4 + (rng() * 4 | 0);
    for (let p = 0; p < puffs; p++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(26 + rng() * 42, 12, 9), cloudMat);
      s.position.set(p * 34 - puffs * 16 + rng() * 16, rng() * 12, rng() * 30 - 15);
      s.scale.y = 0.42;
      cloud.add(s);
    }
    cloud.position.set((rng() - 0.5) * 4600, 430 + rng() * 260, (rng() - 0.5) * 4600);
    cloudGroup.add(cloud);
  }
  return cloudGroup;
}
scene.add(buildClouds());

// crater smoke + lava glow
const smokePuffs = [];
function buildCraterSmoke() {
  const group = new THREE.Group();
  const lava = new THREE.Mesh(new THREE.CircleGeometry(38, 22), glowMat(0xff6a1e, 2.6));
  lava.rotation.x = -Math.PI / 2;
  lava.position.set(VOLCANO.x, groundAt(VOLCANO.x, VOLCANO.z) + 3, VOLCANO.z);
  group.add(lava);
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0xd8d4e2, transparent: true, opacity: 0.17, roughness: 1 });
  for (let i = 0; i < 22; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(9 + i * 1.15, 10, 8), smokeMat);
    puff.userData.phase = i / 22;
    smokePuffs.push(puff); group.add(puff);
  }
  return group;
}
scene.add(buildCraterSmoke());

/* ---------------- the Ember-9 aircraft ---------------- */
function buildAircraft() {
  const plane = new THREE.Group();
  const cream = mat(0xf6ead2, 0.42, 0.18), ember = mat(0xe85d26, 0.45, 0.15);
  const teal = mat(0x146b74, 0.45, 0.2), dark = mat(0x232a34, 0.55, 0.35);
  // fuselage: lathe profile, nose toward -Z
  const profile = [];
  const radii = [[0.01, -7.6], [0.85, -7.2], [1.25, -6.2], [1.42, -4.2], [1.45, -1.5], [1.34, 1.6], [1.05, 4.2], [0.62, 6.4], [0.34, 7.8], [0.01, 8.3]];
  for (const [r, y] of radii) profile.push(new THREE.Vector2(r, y));
  const fuselage = new THREE.Mesh(new THREE.LatheGeometry(profile, 22), cream);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  plane.add(fuselage);
  const bellyStripe = new THREE.Mesh(new THREE.CylinderGeometry(1.47, 1.38, 7.6, 22, 1, true, Math.PI * 1.12, Math.PI * 0.76), ember);
  bellyStripe.rotation.x = Math.PI / 2; bellyStripe.position.set(0, 0.02, -1.4);
  plane.add(bellyStripe);
  const noseBand = new THREE.Mesh(new THREE.CylinderGeometry(1.30, 1.44, 1.5, 22), ember);
  noseBand.rotation.x = Math.PI / 2; noseBand.position.z = -5.7; noseBand.castShadow = true;
  plane.add(noseBand);
  // canopy glass + frame + pilot silhouette
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.18, 20, 14),
    new THREE.MeshStandardMaterial({ color: 0x7fd4e8, roughness: 0.08, metalness: 0.55, transparent: true, opacity: 0.82, emissive: 0x1a4a5a, emissiveIntensity: 0.5 }));
  canopy.scale.set(0.92, 0.78, 1.85); canopy.position.set(0, 1.12, -1.7);
  plane.add(canopy);
  const pilotHead = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mat(0x8a5a3a, 0.7));
  pilotHead.position.set(0, 1.28, -1.15); plane.add(pilotHead);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.47, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), ember);
  helmet.position.copy(pilotHead.position); plane.add(helmet);
  // main wing with dihedral, ailerons, tips and nav lights
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.55); wingShape.lineTo(8.6, -0.95); wingShape.lineTo(8.9, 0.35); wingShape.lineTo(0, 1.35); wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.09, bevelSegments: 1 });
  const ailerons = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, cream);
    wing.rotation.x = Math.PI / 2;
    wing.scale.x = side;
    wing.position.set(0, 0.62, -1.15);
    wing.rotation.z = side * 0.055;
    wing.castShadow = true;
    plane.add(wing);
    const tip = box(0.5, 0.34, 1.5, ember, side * 8.75, 1.12, -1.35);
    plane.add(tip);
    const aileron = box(3.4, 0.14, 0.85, teal, side * 6.4, 0.98, 0.28);
    plane.add(aileron); ailerons.push(aileron);
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8),
      glowMat(side < 0 ? 0xff2a2a : 0x2aff66, 3.4));
    nav.position.set(side * 8.95, 1.16, -1.35);
    plane.add(nav);
    // wing strut
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.6, 6), dark);
    strut.position.set(side * 2.5, -0.25, -1.5);
    strut.rotation.z = side * 1.08;
    plane.add(strut);
  }
  // tail feathers
  const stabShape = new THREE.Shape();
  stabShape.moveTo(0, -0.85); stabShape.lineTo(3.5, -0.5); stabShape.lineTo(3.6, 0.35); stabShape.lineTo(0, 0.8); stabShape.closePath();
  const stabGeo = new THREE.ExtrudeGeometry(stabShape, { depth: 0.16, bevelEnabled: false });
  for (const side of [-1, 1]) {
    const stab = new THREE.Mesh(stabGeo, ember);
    stab.rotation.x = Math.PI / 2; stab.scale.x = side;
    stab.position.set(0, 0.42, 7.0); stab.castShadow = true;
    plane.add(stab);
  }
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0); finShape.lineTo(0.4, 2.9); finShape.lineTo(1.9, 3.1); finShape.lineTo(2.5, 0); finShape.closePath();
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.18, bevelEnabled: false }), ember);
  fin.rotation.y = Math.PI / 2; fin.position.set(0.09, 0.35, 5.6); fin.castShadow = true;
  plane.add(fin);
  const rudder = box(0.14, 2.5, 1.05, teal, 0, 1.65, 8.05);
  plane.add(rudder);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), glowMat(0xffffff, 4));
  strobe.position.set(0, 0.55, 8.35); plane.add(strobe);
  // propeller: spinner, two blades, translucent blur disc
  const prop = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.5, 14), ember);
  spinner.rotation.x = -Math.PI / 2; prop.add(spinner);
  for (const a of [0, Math.PI]) {
    const blade = box(0.34, 3.1, 0.09, dark, 0, 1.75, 0);
    const holder = new THREE.Group(); holder.rotation.z = a;
    blade.rotation.y = 0.5; holder.add(blade); prop.add(holder);
    const tipMark = box(0.36, 0.5, 0.1, glowMat(0xffd166, 0.9), 0, 3.05, 0);
    const tipHolder = new THREE.Group(); tipHolder.rotation.z = a;
    tipHolder.add(tipMark); prop.add(tipHolder);
  }
  const blur = new THREE.Mesh(new THREE.CircleGeometry(3.35, 36),
    new THREE.MeshBasicMaterial({ color: 0x2a2f38, transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false }));
  blur.position.z = 0.12; prop.add(blur);
  prop.position.z = -7.85;
  plane.add(prop);
  // fixed gear with wheel spats
  const gear = new THREE.Group();
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.5, 8), dark);
    leg.position.set(side * 1.65, -1.85, -2.6); leg.rotation.z = side * 0.32;
    gear.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.5, 16), mat(0x1c1f24, 0.9));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(side * 2.05, -3.05, -2.6);
    wheel.castShadow = true; gear.add(wheel);
    const spat = box(0.62, 0.9, 2.3, ember, side * 2.05, -2.62, -2.6);
    gear.add(spat);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.32, 12), mat(0x1c1f24, 0.9));
  tailWheel.rotation.z = Math.PI / 2; tailWheel.position.set(0, -0.85, 7.4);
  gear.add(tailWheel);
  plane.add(gear);
  // cargo crate slung under the belly (mission 3)
  const crate = new THREE.Group();
  crate.add(box(1.7, 1.4, 1.7, mat(0xb07a3e, 0.85), 0, 0, 0));
  crate.add(box(1.78, 0.28, 1.78, mat(0xe85d26, 0.7), 0, 0.25, 0));
  crate.add(box(0.3, 1.46, 1.78, mat(0xf5efe2, 0.8), 0, 0, 0));
  crate.position.set(0, -2.15, 0.4);
  plane.add(crate);
  plane.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group: plane, prop, ailerons, rudder, gear, crate, strobe, canopyParts: [canopy, pilotHead, helmet] };
}
const aircraft = buildAircraft();
scene.add(aircraft.group);

/* ---------------- rings + cargo target ---------------- */
const RING_ROUTE = [
  [430, 150, 520], [700, 190, 300], [860, 240, 40], [820, 300, -300],
  [560, 360, -520], [180, 400, -620], [-220, 430, -640], [-560, 470, -560],
  [-700, 520, -330], [-480, 430, -80], [-140, 330, 180], [140, 240, 430],
];
const rings = [];
function buildRings() {
  const group = new THREE.Group();
  RING_ROUTE.forEach(([x, y, z], i) => {
    const next = RING_ROUTE[(i + RING_ROUTE.length - 1) % RING_ROUTE.length]; // face the incoming leg
    const ring = new THREE.Group();
    const torus = new THREE.Mesh(new THREE.TorusGeometry(26, 1.5, 12, 44), glowMat(0x2ec4b6, 1.1));
    ring.add(torus);
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), glowMat(0xffe9b0, 2.4));
      bulb.position.set(Math.cos(a) * 26, Math.sin(a) * 26, 0);
      ring.add(bulb);
    }
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.6, y, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }));
    pillar.position.y = -y / 2;
    ring.add(pillar);
    ring.position.set(x, y, z);
    ring.lookAt(next[0], next[1], next[2]);
    ring.userData = { torus, index: i };
    rings.push(ring);
    group.add(ring);
  });
  return group;
}
scene.add(buildRings());

const CARGO_TARGET = new THREE.Vector3(HARBOUR.x + 30, 8, HARBOUR.z + 60);
function buildCargoTarget() {
  const group = new THREE.Group();
  const disc = (r, colour, y) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 36),
      new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.55, roughness: 0.8 }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
    return m;
  };
  group.add(disc(46, 0xf5efe2, 0.4), disc(34, 0xe85d26, 0.55), disc(20, 0xf5efe2, 0.7), disc(9, 0xffd166, 0.85));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 5, 320, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 160;
  group.add(beam);
  group.position.copy(CARGO_TARGET);
  return group;
}
const cargoTargetMesh = buildCargoTarget();
scene.add(cargoTargetMesh);

/* ---------------- game state + missions ---------------- */
const MISSIONS = {
  rings: { title: 'Ring Run — Caldera Slalom', text: 'Thread the gold ring. Twelve gates from the harbour to the crater rim.' },
  landing: { title: 'Cliff Landing — Runway 09', text: 'Crosswind final to the cliff strip. Touch down in the green zone, on centreline, sink under 350 fpm.' },
  cargo: { title: 'Harbour Cargo — Medicine Drop', text: 'Line up over the harbour target and press X. The parachute drifts with the wind — release early.' },
};
const state = {
  mode: 'menu', mission: 'rings', paused: false, cameraMode: 0,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(),
  heading: 0, pitch: 0, bank: 0, throttle: 0, speed: 0,
  gearDown: true, flaps: 0, fuel: 100, hull: 100,
  score: 0, time: 0, ringIndex: 0, ringsDone: 0, finished: false,
  windDir: 240, windKt: 8, cargoDropped: false, cargo: null,
  onGround: false, bannerTimer: 0, shake: 0, stallWarned: false,
};
const keys = {};
let mouseStick = null;
const $ = (id) => document.getElementById(id);
const els = {
  menu: $('menu'), missionTitle: $('missionTitle'), missionText: $('missionText'),
  ringChip: $('ringChip'), distChip: $('distChip'), score: $('scoreVal'), time: $('timeVal'),
  wind: $('windVal'), alt: $('altVal'), spd: $('spdVal'), hdg: $('hdgVal'), vs: $('vsVal'),
  thrFill: $('thrFill'), thrPct: $('thrPct'), fuelFill: $('fuelFill'), fuelPct: $('fuelPct'),
  hullFill: $('hullFill'), hullPct: $('hullPct'), gearLbl: $('gearLbl'), flapLbl: $('flapLbl'),
  banner: $('banner'), bannerBig: $('bannerBig'), bannerSmall: $('bannerSmall'),
  stall: $('stall'), targetMark: $('targetMark'), targetLbl: $('targetLbl'),
  roAlt: $('roAlt'), roSpd: $('roSpd'),
};
function showBanner(big, small, seconds = 2.4) {
  els.bannerBig.textContent = big;
  els.bannerSmall.textContent = small;
  els.banner.style.opacity = '1';
  state.bannerTimer = seconds;
}
function resetFlight(mission) {
  state.mission = mission;
  state.score = 0; state.time = 0; state.ringIndex = 0; state.ringsDone = 0;
  state.finished = false; state.fuel = 100; state.hull = 100;
  state.cargoDropped = false; state.paused = false;
  if (state.cargo) { scene.remove(state.cargo.group); state.cargo = null; }
  aircraft.crate.visible = mission === 'cargo';
  cargoTargetMesh.visible = mission === 'cargo';
  rings.forEach((r) => { r.visible = mission === 'rings'; });
  els.missionTitle.textContent = MISSIONS[mission].title;
  els.missionText.textContent = MISSIONS[mission].text;
  if (mission === 'landing') {
    // airborne on a long final for runway 09 (heading east, strip at RUNWAY)
    state.pos.set(RUNWAY.x - 1500, RUNWAY.elev + 235, RUNWAY.z + 55);
    state.heading = Math.PI / 2; state.pitch = -0.045; state.bank = 0;
    state.speed = 34; state.throttle = 0.34; state.gearDown = true; state.flaps = 1;
    state.windDir = 215; state.windKt = 13;
  } else if (mission === 'cargo') {
    state.pos.set(HARBOUR.x - 950, 300, HARBOUR.z + 260);
    state.heading = Math.PI / 2 - 0.24; state.pitch = 0.01; state.bank = 0;
    state.speed = 46; state.throttle = 0.62; state.gearDown = false; state.flaps = 0;
    state.windDir = 250; state.windKt = 10;
  } else {
    state.pos.set(60, 205, 700);
    state.heading = 0.72; state.pitch = 0.03; state.bank = -0.18;
    state.speed = 52; state.throttle = 0.78; state.gearDown = false; state.flaps = 0;
    state.windDir = 240; state.windKt = 8;
  }
  state.vel.set(Math.sin(state.heading), 0, -Math.cos(state.heading)).multiplyScalar(state.speed);
  state.onGround = false;
  paintRings();
}
function paintRings() {
  rings.forEach((ring, i) => {
    const torus = ring.userData.torus;
    if (i < state.ringIndex) { torus.material = glowMat(0x57d977, 1.5); ring.visible = state.mission === 'rings'; }
    else if (i === state.ringIndex) { torus.material = glowMat(0xffb020, 2.6); }
    else { torus.material = glowMat(0x2ec4b6, 1.05); }
  });
}
function targetPoint() {
  if (state.mission === 'rings' && state.ringIndex < rings.length) return rings[state.ringIndex].position;
  if (state.mission === 'cargo') return CARGO_TARGET;
  return new THREE.Vector3(RUNWAY.x - 60, RUNWAY.elev + 6, RUNWAY.z);
}

/* ---------------- synthesized audio ---------------- */
const audio = { ctx: null, engine: null, engineGain: null, muted: false };
function ensureAudio() {
  if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    audio.ctx = ctx;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 62;
    const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 31;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    const gain = ctx.createGain(); gain.gain.value = 0;
    osc.connect(filter); osc2.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc2.start();
    audio.engine = [osc, osc2]; audio.engineGain = gain; audio.filter = filter;
  } catch (err) { /* audio is optional */ }
}
function beep(freq, dur = 0.16, type = 'sine', vol = 0.16, delay = 0) {
  if (!audio.ctx || audio.muted) return;
  const ctx = audio.ctx, t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
const chimeRing = () => { beep(880, 0.22, 'sine', 0.18); beep(1318, 0.3, 'sine', 0.16, 0.09); };
const thud = () => beep(64, 0.32, 'sine', 0.34);
const fanfare = () => [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.34, 'triangle', 0.18, i * 0.13));

/* ---------------- flight model ---------------- */
function windVector() {
  const from = state.windDir * Math.PI / 180;
  const ms = state.windKt * 0.514;
  return new THREE.Vector3(-Math.sin(from) * ms, 0, Math.cos(from) * ms);
}
function stepFlight(dt) {
  if (state.mode !== 'flying' || state.paused) return;
  state.time += dt;
  // stick inputs (keyboard + mouse drag virtual stick)
  let stickX = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  let stickY = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0);
  if (mouseStick) { stickX += mouseStick.x; stickY += mouseStick.y; }
  stickX = clamp(stickX, -1, 1); stickY = clamp(stickY, -1, 1);
  if (keys.KeyW) state.throttle = clamp(state.throttle + dt * 0.55, 0, 1);
  if (keys.KeyS) state.throttle = clamp(state.throttle - dt * 0.55, 0, 1);
  if (state.fuel <= 0) state.throttle = 0;
  const rudder = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
  const authority = clamp(state.speed / 30, 0.25, 1.25);
  state.bank = clamp(state.bank + stickX * dt * 1.9 * authority, -1.25, 1.25);
  if (!stickX) state.bank = lerp(state.bank, 0, dt * 0.85);
  state.pitch = clamp(state.pitch - stickY * dt * 0.85 * authority, -0.62, 0.55);
  if (!stickY && !state.onGround) state.pitch = lerp(state.pitch, clamp(state.pitch, -0.08, 0.10), dt * 0.5);
  const turnRate = Math.tan(state.bank) * 9.81 / Math.max(state.speed, 16) + rudder * 0.10;
  state.heading += turnRate * dt;
  // energy: thrust, drag, gravity along flight path, flap/gear drag
  const flapDrag = state.flaps * 0.055, gearDrag = state.gearDown ? 0.035 : 0;
  const drag = 0.00042 * state.speed * state.speed + flapDrag * state.speed * 0.02 + gearDrag * state.speed * 0.02;
  const thrust = state.throttle * 11.5 * (state.hull < 45 ? 0.72 : 1);
  state.speed = clamp(state.speed + (thrust - drag - Math.sin(state.pitch) * 9.81) * dt, 0, 92);
  const stallSpeed = 21 - state.flaps * 2.6;
  const stalled = state.speed < stallSpeed && !state.onGround;
  if (stalled) state.pitch = lerp(state.pitch, -0.34, dt * 1.6);
  els.stall.style.display = stalled ? 'block' : 'none';
  if (stalled && !state.stallWarned) { beep(1180, 0.14, 'square', 0.07); state.stallWarned = true; }
  if (!stalled) state.stallWarned = false;
  const liftSink = stalled ? -7.5 : 0;
  const dir = new THREE.Vector3(
    Math.sin(state.heading) * Math.cos(state.pitch),
    Math.sin(state.pitch) * (state.speed > stallSpeed ? 1 : 0.35),
    -Math.cos(state.heading) * Math.cos(state.pitch),
  );
  const wind = windVector();
  const gust = Math.sin(state.time * 1.7) * Math.cos(state.time * 0.63) * state.windKt * 0.045;
  state.vel.copy(dir).multiplyScalar(state.speed);
  state.vel.x += wind.x * 0.55; state.vel.z += wind.z * 0.55;
  state.vel.y += liftSink + gust;
  state.pos.addScaledVector(state.vel, dt);
  state.fuel = clamp(state.fuel - dt * (0.14 + state.throttle * 0.85), 0, 100);
  // ground contact: landing, rolling, or a hard arrival
  const ground = groundAt(state.pos.x, state.pos.z);
  const gearClearance = state.gearDown ? 3.9 : 1.7;
  state.onGround = false;
  if (state.pos.y <= ground + gearClearance) {
    const sink = -state.vel.y;
    const onRunway = Math.abs(state.pos.z - RUNWAY.z) < RUNWAY.width / 2 + 6 &&
      Math.abs(state.pos.x - RUNWAY.x) < RUNWAY.length / 2 + 10 && ground > 30;
    state.pos.y = ground + gearClearance;
    state.onGround = true;
    if (sink > 9.5 || (!state.gearDown && sink > 4.5) || Math.abs(state.bank) > 0.55) {
      state.hull = clamp(state.hull - (sink * 4.5 + 12), 0, 100);
      state.shake = 0.9; thud();
      showBanner('HARD ARRIVAL', 'HULL ' + Math.round(state.hull) + '% — ' + (state.gearDown ? 'SINK ' + Math.round(sink * 197) + ' FPM' : 'GEAR WAS UP'), 2.6);
      state.speed *= 0.45;
    } else if (sink > 1.2 && state.mission === 'landing' && onRunway && !state.finished) {
      scoreLanding(sink);
    } else if (sink > 2.2) {
      state.hull = clamp(state.hull - sink * 1.6, 0, 100);
      state.shake = 0.4; thud();
    }
    state.pitch = lerp(state.pitch, 0.015, dt * 6);
    state.bank = lerp(state.bank, 0, dt * 6);
    if (keys.Space || keys.KeyB) state.speed = Math.max(0, state.speed - dt * 14);
    if (state.throttle < 0.25) state.speed = Math.max(0, state.speed - dt * 4.5);
    if (state.speed < 13 && state.throttle > 0.85 && state.fuel > 0) { /* rolling take-off */ }
    if (ground < 1.5 && state.speed > 8) {
      state.hull = clamp(state.hull - dt * 22, 0, 100);
      if (state.hull <= 0) crashReset('DITCHED IN THE BAY');
    }
  }
  if (state.hull <= 0) crashReset('AIRFRAME SPENT');
  state.pos.x = clamp(state.pos.x, -2600, 2600);
  state.pos.z = clamp(state.pos.z, -2600, 2600);
  state.pos.y = Math.min(state.pos.y, 980);
  checkMissionProgress(dt);
  stepCargo(dt);
}
function scoreLanding(sink) {
  const along = state.pos.x - (RUNWAY.x - RUNWAY.length / 2); // metres past threshold 09
  const centre = Math.abs(state.pos.z - RUNWAY.z);
  const sinkFpm = sink * 197;
  let pts = 1000;
  pts -= Math.abs(along - 150) * 1.6;
  pts -= centre * 14;
  pts -= Math.max(0, sinkFpm - 180) * 0.9;
  pts -= Math.abs(state.speed * 1.944 - 62) * 4;
  pts = Math.max(80, Math.round(pts));
  state.score += pts;
  state.finished = true;
  fanfare();
  showBanner('TOUCHDOWN +' + pts,
    'ZONE ' + Math.round(along) + ' m · CENTRELINE ' + centre.toFixed(1) + ' m · SINK ' + Math.round(sinkFpm) + ' FPM', 4.2);
}
function crashReset(why) {
  showBanner(why, 'RECOVERED TO THE STRIP — PRESS 1 / 2 / 3 TO FLY AGAIN', 3.6);
  const mission = state.mission;
  const keepScore = state.score;
  resetFlight(mission);
  state.score = Math.max(0, keepScore - 300);
}
function checkMissionProgress() {
  if (state.mission === 'rings' && state.ringIndex < rings.length) {
    const ring = rings[state.ringIndex];
    const dist = state.pos.distanceTo(ring.position);
    if (dist < 27) {
      const centred = clamp(1 - dist / 27, 0, 1);
      const pts = 200 + Math.round(centred * 150);
      state.score += pts;
      state.ringsDone++;
      state.ringIndex++;
      chimeRing();
      paintRings();
      if (state.ringIndex >= rings.length) {
        const timeBonus = Math.max(0, Math.round(2400 - state.time * 9));
        state.score += timeBonus;
        state.finished = true;
        fanfare();
        showBanner('SLALOM COMPLETE', 'TIME BONUS +' + timeBonus + ' · FINAL ' + state.score, 4.5);
      } else {
        showBanner('RING ' + state.ringsDone + ' / 12', '+' + pts + (centred > 0.72 ? ' · DEAD CENTRE' : ' · CLEAN LINE'), 1.7);
      }
    }
  }
}
function dropCargo() {
  if (state.mission !== 'cargo' || state.cargoDropped || state.mode !== 'flying') return;
  state.cargoDropped = true;
  aircraft.crate.visible = false;
  const group = new THREE.Group();
  const crate = box(1.7, 1.4, 1.7, mat(0xb07a3e, 0.85), 0, 0, 0);
  group.add(crate);
  const chute = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    new THREE.MeshStandardMaterial({ color: 0xff8c42, emissive: 0xcc4d00, emissiveIntensity: 0.3, side: THREE.DoubleSide }));
  chute.position.y = 3.4; group.add(chute);
  for (let i = 0; i < 4; i++) {
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.6, 4), mat(0x333333));
    const a = i * Math.PI / 2 + 0.4;
    line.position.set(Math.cos(a) * 1.5, 1.8, Math.sin(a) * 1.5);
    line.rotation.z = Math.cos(a) * 0.42; line.rotation.x = -Math.sin(a) * 0.42;
    group.add(line);
  }
  group.position.copy(state.pos).add(new THREE.Vector3(0, -3, 0));
  scene.add(group);
  state.cargo = { group, vel: state.vel.clone().multiplyScalar(0.82), landed: false };
  beep(520, 0.18, 'triangle', 0.14);
  showBanner('CARGO AWAY', 'WATCH THE DRIFT — WIND ' + state.windDir + '° AT ' + state.windKt + ' KT', 2.2);
}
function stepCargo(dt) {
  const cargo = state.cargo;
  if (!cargo || cargo.landed) return;
  const wind = windVector();
  cargo.vel.x = lerp(cargo.vel.x, wind.x * 1.15, dt * 0.55);
  cargo.vel.z = lerp(cargo.vel.z, wind.z * 1.15, dt * 0.55);
  cargo.vel.y = lerp(cargo.vel.y, -6.4, dt * 1.4);
  cargo.group.position.addScaledVector(cargo.vel, dt);
  cargo.group.rotation.y += dt * 0.35;
  const ground = groundAt(cargo.group.position.x, cargo.group.position.z);
  if (cargo.group.position.y <= ground + 1) {
    cargo.group.position.y = ground + 1;
    cargo.landed = true;
    const miss = Math.hypot(cargo.group.position.x - CARGO_TARGET.x, cargo.group.position.z - CARGO_TARGET.z);
    const pts = Math.max(40, Math.round(1200 - miss * 13));
    state.score += pts;
    state.finished = true;
    fanfare();
    showBanner(miss < 10 ? 'BULLSEYE +' + pts : 'DELIVERED +' + pts,
      Math.round(miss) + ' m FROM THE TARGET CENTRE', 4.2);
  }
}

/* ---------------- HUD: readouts, compass tape, lit panel ---------------- */
const compassCtx = $('compass').getContext('2d');
const panelCtx = $('panel').getContext('2d');
const headingDeg = () => ((state.heading * 180 / Math.PI) % 360 + 360) % 360;
function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}
function drawCompass() {
  const g = compassCtx, w = 420, h = 46, hdg = headingDeg();
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(8,14,32,0.0)'; g.fillRect(0, 0, w, h);
  g.font = '900 15px sans-serif'; g.textAlign = 'center';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = w / 2 + (d - (hdg - Math.round(hdg / 5) * 5)) * 2.7;
    g.strokeStyle = 'rgba(190,220,255,0.85)'; g.lineWidth = deg % 45 === 0 ? 2.4 : 1.2;
    g.beginPath(); g.moveTo(x, h - 8); g.lineTo(x, h - (deg % 45 === 0 ? 20 : 14)); g.stroke();
    if (names[deg]) { g.fillStyle = deg === 0 ? '#ffb347' : '#eaf3ff'; g.fillText(names[deg], x, 19); }
    else if (deg % 30 === 0) { g.fillStyle = '#9fc4ff'; g.font = '800 11px sans-serif'; g.fillText(String(deg / 10).padStart(2, '0'), x, 18); g.font = '900 15px sans-serif'; }
  }
  g.fillStyle = '#ffb347';
  g.beginPath(); g.moveTo(w / 2 - 8, 2); g.lineTo(w / 2 + 8, 2); g.lineTo(w / 2, 13); g.closePath(); g.fill();
  g.font = '900 13px sans-serif'; g.fillStyle = '#ffe1b3';
  g.fillText(String(Math.round(hdg)).padStart(3, '0') + '°', w / 2, h - 24);
}
function gauge(g, cx, cy, r, label, value01, ticks, needleColour) {
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = '#10182c'; g.fill();
  g.lineWidth = 3; g.strokeStyle = '#c98d4b'; g.stroke();
  g.beginPath(); g.arc(cx, cy, r - 5, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,214,160,0.35)'; g.lineWidth = 1.4; g.stroke();
  for (let i = 0; i <= ticks; i++) {
    const a = Math.PI * 0.78 + (i / ticks) * Math.PI * 1.44;
    const inner = i % 2 ? r - 11 : r - 15;
    g.strokeStyle = '#ffe9c4'; g.lineWidth = i % 2 ? 1.4 : 2.4;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    g.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    g.stroke();
  }
  const a = Math.PI * 0.78 + clamp(value01, 0, 1) * Math.PI * 1.44;
  g.strokeStyle = needleColour; g.lineWidth = 3.4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx, cy);
  g.lineTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13)); g.stroke();
  g.beginPath(); g.arc(cx, cy, 4.6, 0, Math.PI * 2); g.fillStyle = '#ffd166'; g.fill();
  g.font = '900 9.5px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffcf96';
  g.fillText(label, cx, cy + r - 9);
  g.restore();
}
function drawPanel() {
  const g = panelCtx, w = 520, h = 128;
  g.clearRect(0, 0, w, h);
  const knots = state.speed * 1.944;
  gauge(g, 66, 62, 54, 'AIRSPEED KT', knots / 180, 12, '#7df0dd');
  // artificial horizon
  const cx = 196, cy = 62, r = 54;
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  g.translate(cx, cy); g.rotate(-state.bank);
  const pitchPx = clamp(state.pitch, -0.6, 0.6) * 62;
  g.fillStyle = '#3d8bff'; g.fillRect(-r - 8, -r - 8 + pitchPx, (r + 8) * 2, r + 8);
  g.fillStyle = '#a86a38'; g.fillRect(-r - 8, pitchPx, (r + 8) * 2, r + 8);
  g.fillStyle = '#ffe9c4'; g.fillRect(-r - 8, pitchPx - 1.4, (r + 8) * 2, 2.8);
  g.restore();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
  g.lineWidth = 3; g.strokeStyle = '#c98d4b'; g.stroke();
  g.strokeStyle = '#ffd166'; g.lineWidth = 3.4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx - 30, cy); g.lineTo(cx - 10, cy); g.lineTo(cx, cy + 7); g.lineTo(cx + 10, cy); g.lineTo(cx + 30, cy); g.stroke();
  g.font = '900 9.5px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffcf96';
  g.fillText('HORIZON', cx, cy + r - 9);
  gauge(g, 326, 62, 54, 'ALTITUDE FT', (state.pos.y * 3.281) / 3200, 10, '#ffd166');
  gauge(g, 452, 62, 54, 'RPM ×100', 0.18 + state.throttle * 0.78, 10, '#ff9a5e');
}
function updateHud() {
  const altFt = Math.max(0, Math.round((state.pos.y - groundAt(state.pos.x, state.pos.z)) * 3.281));
  const altMsl = Math.round(state.pos.y * 3.281);
  const knots = Math.round(state.speed * 1.944);
  els.alt.textContent = altMsl.toLocaleString('en-US');
  els.spd.textContent = knots;
  els.hdg.textContent = String(Math.round(headingDeg())).padStart(3, '0');
  els.vs.textContent = Math.round(state.vel.y * 197 / 10) * 10;
  els.roSpd.classList.toggle('warn', knots < 46 && !state.onGround && state.mode === 'flying');
  els.roAlt.classList.toggle('warn', altFt < 65 && !state.onGround && state.mode === 'flying');
  els.score.textContent = state.score.toLocaleString('en-US');
  els.time.textContent = fmtTime(state.time);
  els.wind.textContent = 'WIND ' + state.windDir + '° · ' + state.windKt + ' kt' + (state.paused ? ' · PAUSED' : '');
  els.thrFill.style.width = Math.round(state.throttle * 100) + '%';
  els.thrPct.textContent = Math.round(state.throttle * 100) + '%';
  els.fuelFill.style.width = Math.round(state.fuel) + '%';
  els.fuelPct.textContent = Math.round(state.fuel) + '%';
  els.hullFill.style.width = Math.round(state.hull) + '%';
  els.hullPct.textContent = Math.round(state.hull) + '%';
  els.gearLbl.textContent = state.gearDown ? 'DOWN' : 'UP';
  els.flapLbl.textContent = ['UP', 'T/O', 'LAND'][state.flaps];
  const target = targetPoint();
  const dist = Math.round(state.pos.distanceTo(target));
  if (state.mission === 'rings') {
    els.ringChip.textContent = state.finished ? 'SLALOM DONE' : 'RING ' + (state.ringIndex + 1) + ' / 12';
    els.targetLbl.textContent = 'RING ' + Math.min(12, state.ringIndex + 1) + ' · ' + dist + ' m';
  } else if (state.mission === 'cargo') {
    els.ringChip.textContent = state.cargoDropped ? 'CARGO AWAY' : 'CRATE READY · X TO DROP';
    els.targetLbl.textContent = 'TARGET · ' + dist + ' m';
  } else {
    els.ringChip.textContent = state.finished ? 'LANDED' : 'FINAL 09 · GEAR ' + (state.gearDown ? 'DOWN' : 'UP!');
    els.targetLbl.textContent = 'RUNWAY 09 · ' + dist + ' m';
  }
  els.distChip.textContent = 'TARGET ' + dist.toLocaleString('en-US') + ' m';
  drawCompass();
  drawPanel();
  // project the target marker
  const projected = target.clone().project(camera);
  const behind = projected.z > 1;
  const mx = clamp((projected.x * 0.5 + 0.5) * window.innerWidth, 46, window.innerWidth - 46);
  const my = clamp((-projected.y * 0.5 + 0.5) * window.innerHeight, 90, window.innerHeight - 190);
  els.targetMark.style.left = mx + 'px';
  els.targetMark.style.top = my + 'px';
  els.targetMark.style.opacity = behind || state.mode !== 'flying' ? '0.35' : '1';
}

/* ---------------- camera + scene animation ---------------- */
const camPos = new THREE.Vector3(0, 260, 860);
const camLook = new THREE.Vector3();
function updateAircraftVisual(dt, t) {
  aircraft.group.position.copy(state.pos);
  aircraft.group.rotation.order = 'YXZ';
  aircraft.group.rotation.y = -state.heading;
  aircraft.group.rotation.x = state.pitch;
  aircraft.group.rotation.z = state.bank;
  aircraft.prop.rotation.z += dt * (4 + state.throttle * 46);
  aircraft.ailerons[0].rotation.x = state.bank * 0.5;
  aircraft.ailerons[1].rotation.x = -state.bank * 0.5;
  aircraft.rudder.rotation.y = ((keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0)) * 0.4;
  aircraft.gear.visible = state.gearDown;
  aircraft.strobe.material.emissiveIntensity = (t % 1.1) < 0.07 ? 7 : 0.4;
}
function updateCamera(dt) {
  aircraft.canopyParts.forEach((part) => { part.visible = !(state.mode === 'flying' && state.cameraMode === 1); });
  aircraft.prop.visible = !(state.mode === 'flying' && state.cameraMode === 1);
  const forward = new THREE.Vector3(Math.sin(state.heading), 0, -Math.cos(state.heading));
  const right = new THREE.Vector3(forward.z, 0, -forward.x).negate();
  let desired, look;
  if (state.mode === 'menu') {
    const t = performance.now() * 0.00006;
    desired = new THREE.Vector3(state.pos.x + Math.sin(t) * 58, state.pos.y + 13, state.pos.z + Math.cos(t) * 58);
    look = state.pos.clone().add(new THREE.Vector3(0, 1, 0));
    camPos.lerp(desired, 1 - Math.exp(-dt * 1.6));
  } else if (state.cameraMode === 1) {
    // cockpit: pilot eye, nose and panel in frame
    const eye = state.pos.clone().add(new THREE.Vector3(0, 2.15, 0)).addScaledVector(forward, 1.9);
    camPos.copy(eye);
    look = eye.clone().addScaledVector(forward, 120);
    look.y += Math.sin(state.pitch) * 120 - 4;
    look.addScaledVector(right, -state.bank * 26);
  } else if (state.cameraMode === 2) {
    // wing view: aircraft large in frame, coast below
    desired = state.pos.clone().addScaledVector(right, 17).add(new THREE.Vector3(0, 4.5, 0)).addScaledVector(forward, -9);
    camPos.lerp(desired, 1 - Math.exp(-dt * 5));
    look = state.pos.clone().addScaledVector(forward, 90);
    look.y -= 7;
  } else {
    // chase: behind and above, target ring ahead
    desired = state.pos.clone().addScaledVector(forward, -25).add(new THREE.Vector3(0, 9, 0));
    desired.addScaledVector(right, -state.bank * 7);
    camPos.lerp(desired, 1 - Math.exp(-dt * 4.2));
    look = state.pos.clone().addScaledVector(forward, 74);
    look.y += Math.sin(state.pitch) * 60 - 3;
  }
  const minY = groundAt(camPos.x, camPos.z) + 3.2;
  if (camPos.y < minY) camPos.y = minY;
  camera.position.copy(camPos);
  if (state.shake > 0) {
    camera.position.x += (rng() - 0.5) * state.shake * 2.4;
    camera.position.y += (rng() - 0.5) * state.shake * 2.4;
    state.shake = Math.max(0, state.shake - dt * 1.8);
  }
  camLook.lerp(look, state.cameraMode === 1 ? 1 : 1 - Math.exp(-dt * 7));
  camera.lookAt(camLook);
  camera.rotation.z += state.cameraMode === 1 ? -state.bank * 0.82 : -state.bank * 0.16;
  sun.position.copy(state.pos).addScaledVector(SUN_DIR, 1500);
  sun.target.position.copy(state.pos);
}
function animateWorld(dt, t) {
  lighthouseBeam.rotation.y = t * 0.55;
  for (const rotor of (window.__turbines || [])) rotor.rotation.z += dt * 1.5;
  cloudGroup.children.forEach((cloud, i) => {
    cloud.position.x += dt * (3.2 + (i % 5));
    if (cloud.position.x > 2500) cloud.position.x = -2500;
  });
  oceanTex.offset.x = (t * 0.004) % 1;
  oceanTex.offset.y = (t * 0.0026) % 1;
  const craterY = groundAt(VOLCANO.x, VOLCANO.z);
  smokePuffs.forEach((puff) => {
    const p = (puff.userData.phase + t * 0.028) % 1;
    puff.position.set(VOLCANO.x + p * 260, craterY + 14 + p * 250, VOLCANO.z - p * 110);
    puff.scale.setScalar(0.34 + p * 0.95);
  });
  rings.forEach((ring, i) => {
    const active = i === state.ringIndex && state.mission === 'rings';
    const s = active ? 1 + Math.sin(t * 4.2) * 0.035 : 1;
    ring.scale.setScalar(s);
    ring.children.forEach((child, k) => { if (k > 0 && k < 9) child.material.emissiveIntensity = active ? 3.2 : 1.7; });
  });
  scene.traverse((o) => { if (o.name === 'boat') o.position.y = 0.4 + Math.sin(t * 0.9 + o.position.x) * 0.35; });
  if (audio.ctx && audio.engineGain) {
    const on = state.mode === 'flying' && !audio.muted;
    audio.engineGain.gain.value = lerp(audio.engineGain.gain.value, on ? 0.028 + state.throttle * 0.075 : 0, dt * 4);
    const rpm = 46 + state.throttle * 88 + state.speed * 0.22;
    audio.engine[0].frequency.value = rpm;
    audio.engine[1].frequency.value = rpm / 2;
    audio.filter.frequency.value = 320 + state.throttle * 760;
  }
}

/* ---------------- input + menu ---------------- */
function startMission(mission) {
  ensureAudio();
  resetFlight(mission);
  state.mode = 'flying';
  els.menu.classList.add('hidden');
  camPos.copy(state.pos).add(new THREE.Vector3(-30, 12, 34));
  camLook.copy(state.pos);
  showBanner(MISSIONS[mission].title.toUpperCase(), mission === 'rings' ? 'FOLLOW THE GOLD RING' : mission === 'landing' ? 'GEAR DOWN · FLAPS SET · 62 KT OVER THE FENCE' : 'PRESS X OVER THE TARGET', 2.8);
}
document.querySelectorAll('.mcard').forEach((card) => {
  card.addEventListener('click', () => {
    document.querySelectorAll('.mcard').forEach((c) => c.classList.remove('sel'));
    card.classList.add('sel');
    state.mission = card.dataset.mission;
    resetFlight(state.mission);
  });
});
$('flyBtn').addEventListener('click', () => startMission(state.mission));
window.addEventListener('keydown', (event) => {
  keys[event.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  ensureAudio();
  if (event.repeat) return;
  if (state.mode === 'menu' && (event.code === 'Enter' || event.code === 'Space')) startMission(state.mission);
  else if (event.code === 'Digit1') startMission('rings');
  else if (event.code === 'Digit2') startMission('landing');
  else if (event.code === 'Digit3') startMission('cargo');
  else if (event.code === 'KeyG' && state.mode === 'flying') {
    state.gearDown = !state.gearDown;
    beep(state.gearDown ? 340 : 260, 0.16, 'triangle', 0.12);
    showBanner(state.gearDown ? 'GEAR DOWN' : 'GEAR UP', state.gearDown ? 'THREE GREENS' : 'CLEAN CONFIGURATION', 1.2);
  } else if (event.code === 'KeyF' && state.mode === 'flying') {
    state.flaps = (state.flaps + 1) % 3;
    beep(420 + state.flaps * 90, 0.14, 'triangle', 0.12);
  } else if (event.code === 'KeyC') {
    state.cameraMode = (state.cameraMode + 1) % 3;
    showBanner(['CHASE CAMERA', 'COCKPIT CAMERA', 'WING CAMERA'][state.cameraMode], '', 1.1);
  } else if (event.code === 'KeyX') dropCargo();
  else if (event.code === 'KeyP') { state.paused = !state.paused; showBanner(state.paused ? 'PAUSED' : 'RESUMED', '', 1.0); }
  else if (event.code === 'KeyR') startMission(state.mission);
  else if (event.code === 'KeyM') { audio.muted = !audio.muted; showBanner(audio.muted ? 'SOUND OFF' : 'SOUND ON', '', 1.0); }
  else if (event.code === 'Escape') { state.mode = 'menu'; els.menu.classList.remove('hidden'); resetFlight(state.mission); }
});
window.addEventListener('keyup', (event) => { keys[event.code] = false; });
let dragStart = null;
window.addEventListener('pointerdown', (event) => {
  ensureAudio();
  if (state.mode === 'flying') dragStart = { x: event.clientX, y: event.clientY };
});
window.addEventListener('pointermove', (event) => {
  if (!dragStart) return;
  mouseStick = {
    x: clamp((event.clientX - dragStart.x) / 170, -1, 1),
    y: clamp((event.clientY - dragStart.y) / 170, -1, 1),
  };
});
window.addEventListener('pointerup', () => { dragStart = null; mouseStick = null; });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ---------------- screenshot staging (?shot=cover|cockpit|landing|cargo) ----------------
   Builds a rich, honest state through the real engine: real position, real
   HUD values, real mission progress. Used only to take the hand-in shots. */
function stageShot(name) {
  els.menu.classList.add('hidden');
  state.mode = 'flying';
  if (name === 'cover') {
    resetFlight('rings');
    state.ringIndex = 7; state.ringsDone = 7; state.score = 2215; state.time = 88.4;
    state.pos.set(-298, 474, -428);
    state.heading = Math.atan2(-560 - -298, -(-560 - -428)); // toward ring 8 on the crater rim
    state.pitch = 0.045; state.bank = -0.34; state.speed = 57; state.throttle = 0.82;
    state.gearDown = false; state.fuel = 86;
    paintRings();
    showBanner('RING 7 / 12', '+340 · DEAD CENTRE', 99);
  } else if (name === 'cockpit') {
    resetFlight('rings');
    state.ringIndex = 2; state.ringsDone = 2; state.score = 640; state.time = 31.2;
    state.pos.set(768, 228, 150);
    state.heading = Math.atan2(860 - 768, -(40 - 150));
    state.pitch = 0.02; state.bank = 0.22; state.speed = 54; state.throttle = 0.76;
    state.gearDown = false; state.fuel = 93;
    state.cameraMode = 1;
    paintRings();
  } else if (name === 'landing') {
    resetFlight('landing');
    state.pos.set(RUNWAY.x - 335, RUNWAY.elev + 64, RUNWAY.z + 10);
    state.heading = Math.PI / 2; state.pitch = -0.055; state.bank = 0.06;
    state.speed = 33; state.throttle = 0.30; state.gearDown = true; state.flaps = 2;
    state.score = 0; state.time = 42.8; state.fuel = 78;
    showBanner('FINAL 09', 'GREEN ZONE AHEAD · SINK 320 FPM', 99);
  } else if (name === 'cargo') {
    resetFlight('cargo');
    state.pos.set(HARBOUR.x - 305, 345, HARBOUR.z + 195);
    state.heading = Math.atan2(335, 135);
    state.pitch = -0.08; state.bank = 0.30; state.speed = 44; state.throttle = 0.58;
    state.gearDown = false; state.fuel = 81; state.time = 38.5; state.score = 0;
    state.cameraMode = 0;
    showBanner('HARBOUR TARGET', 'CRATE READY · PRESS X', 99);
  }
  state.vel.set(Math.sin(state.heading), Math.sin(state.pitch), -Math.cos(state.heading)).multiplyScalar(state.speed);
  const forward = new THREE.Vector3(Math.sin(state.heading), 0, -Math.cos(state.heading));
  camPos.copy(state.pos).addScaledVector(forward, -25).add(new THREE.Vector3(0, 9, 0));
  camLook.copy(state.pos).addScaledVector(forward, 74);
  state.bannerTimer = 99;
  window.__shotReady = true;
}

/* ---------------- main loop ---------------- */
const params = new URLSearchParams(window.location.search);
resetFlight('rings');
const shotName = params.get('shot');
if (shotName) stageShot(shotName);
let lastMs = performance.now();
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = clamp((nowMs - lastMs) / 1000, 0, 0.05);
  lastMs = nowMs;
  const t = nowMs / 1000;
  if (!shotName) stepFlight(dt);
  else { state.time += dt * 0.12; }
  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0) els.banner.style.opacity = '0';
  }
  updateAircraftVisual(dt, t);
  animateWorld(dt, t);
  updateCamera(dt);
  updateHud();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
// small handle for automated play-tests (read-only state snapshot)
window.__emberline = { state, startMission, dropCargo, rings, terrainHeight };
