/*!
 * 404 Breaker · a brick breaker lost in space, made for 404 pages
 * https://github.com/jaysalvat/404-breaker
 * (c) 2026 Jay Salvat · https://jaysalvat.com · MIT License
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import '@fontsource/press-start-2p/latin-400.css';
import './style.css';
import { LEVELS } from './levels.js';
import { Sound } from './audio.js';

// ---------------------------------------------------------------------------
// Constantes du terrain (plan XZ, Y vers le haut, les briques au fond en -Z)
// ---------------------------------------------------------------------------
const COLS = 8;
const CELL_W = 2.4, CELL_D = 1.5;
const BRICK_W = 2.2, BRICK_D = 1.2;           // empreinte d'un alien au sol
const HALF_W = (COLS * CELL_W) / 2;       // demi-largeur de la formation
const WALL_X = HALF_W + 1.6;              // murs latéraux en x = ±WALL_X
const Z_TOP = -13;                         // bord arrière de la première rangée
const Z_WALL = -14.2;                      // mur du fond
const PADDLE_Z = 11, DEATH_Z = 14;
const PADDLE_Z_MIN = Z_WALL + 1, PADDLE_Z_MAX = DEATH_Z - 0.8;      // le vaisseau va partout sur la piste... à ses risques
const BALL_R = 0.38;
const PADDLE_W = 3.6;

const C = { ink: 0x1a1c2c, plum: 0x5d275d, red: 0xb13e53, orange: 0xef7d57, yellow: 0xffcd75, lime: 0xa7f070, green: 0x38b764, navy: 0x29366f, blue: 0x3b5dc9, sky: 0x41a6f6, cyan: 0x73eff7, white: 0xf4f4f4, grey: 0x94b0c2, slate: 0x566c86, dark: 0x333c57 };

const POWERUPS = {
  multi:  { label: 'M', color: C.cyan,   weight: 5, good: true },
  wide:   { label: 'W', color: C.lime,   weight: 5, good: true, time: 14, name: 'WIDE' },
  laser:  { label: 'L', color: C.red,    weight: 4, good: true, time: 9, name: 'LASER' },
  fire:   { label: 'F', color: C.orange, weight: 3, good: true, time: 7, name: 'FIREBALL' },
  slow:   { label: 'S', color: C.sky,    weight: 4, good: true, time: 10, name: 'SLOW' },
  glue:   { label: 'G', color: C.green,  weight: 3, good: true, time: 14, name: 'GLUE' },
  life:   { label: '+', color: C.yellow, weight: 1, good: true },
  shrink: { label: '-', color: C.slate,  weight: 3, good: false, time: 12, name: 'SHRINK' },
  shield: { label: 'B', color: C.cyan,   weight: 3, good: true, time: 20, name: 'BARRIER' },
  fast:   { label: '!', color: C.plum,   weight: 2, good: false, time: 10, name: 'FAST' },
  tri:    { label: '^', color: C.orange, weight: 4, good: false, time: 10, name: 'TRIANGLE' },
  spin:   { label: '@', color: C.grey,   weight: 4, good: false, time: 4.6, name: 'SPIN' },      // 3 s de compte à rebours + 1,6 s de tour
  warp:   { label: '?', color: C.white,  weight: 5, good: false, time: 10, name: 'WARP' },
};
const POWERUP_BAG = Object.entries(POWERUPS).flatMap(([k, p]) => Array(p.weight).fill(k));

const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad = (n, l) => String(n).padStart(l, '0');

// ---------------------------------------------------------------------------
// Rendu : basse résolution, agrandie sans lissage, couleurs réduites et tramées
// ---------------------------------------------------------------------------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = false;        // plus de sol pour recevoir les ombres
renderer.shadowMap.type = THREE.BasicShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 900);

const DitherShader = {
  uniforms: { tDiffuse: { value: null }, levels: { value: 7 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float levels; varying vec2 vUv;
    float bayer(vec2 p) {
      const float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
      return m[int(mod(p.x, 4.)) + int(mod(p.y, 4.)) * 4] / 16.;
    }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float t = bayer(gl_FragCoord.xy) - 0.5;
      gl_FragColor = vec4(floor(c * (levels - 1.) + 0.5 + t * 0.9) / (levels - 1.), 1.);
    }`,
};

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new OutputPass());
composer.addPass(new ShaderPass(DitherShader));

scene.add(new THREE.AmbientLight(0xffffff, 1.5));
const sunLight = new THREE.DirectionalLight(0xffffff, 2.4);
sunLight.position.set(8, 22, 9);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
Object.assign(sunLight.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 });
sunLight.shadow.bias = -0.002;
scene.add(sunLight);

// ---- textures en pixel art, dessinées à la main -------------------------------

function pixelTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

// ---- décor --------------------------------------------------------------------

// Ciel : le noir de l'espace, avec une lueur de nébuleuse par bandes à l'horizon
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(C.navy) }, hor: { value: new THREE.Color(C.sky) } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform vec3 top; uniform vec3 hor; varying vec3 vDir;
    void main() {
      float y = abs(normalize(vDir).y);
      vec3 c = mix(hor * 0.5, top * 0.05, min(1., floor(pow(y, 0.45) * 8.) / 5.));
      gl_FragColor = vec4(c, 1.);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 12), skyMat);
sky.renderOrder = -2;
scene.add(sky);

// Trois nappes d'étoiles tout autour du terrain, qui filent vers le joueur à des vitesses différentes :
// on navigue dans l'espace (parallaxe)
const starMat = new THREE.ShaderMaterial({
  uniforms: { scroll: { value: 0 } },
  vertexShader: `
    attribute float aSpeed; attribute float aSize; attribute vec3 aColor;
    uniform float scroll; varying vec3 vColor;
    void main() {
      vec3 p = position;
      p.z = mod(p.z + scroll * aSpeed, 760.) - 600.;       // boucle sans couture
      vColor = aColor;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      gl_PointSize = aSize;
    }`,
  fragmentShader: 'varying vec3 vColor; void main(){ gl_FragColor = vec4(vColor, 1.); }',
});
{
  // [nombre, rayon min, rayon max autour de l'axe du terrain, vitesse, taille en pixels]
  const layers = [[900, 90, 220, 5, 1], [520, 36, 85, 16, 2], [260, 15, 32, 42, 3]];
  const tints = [C.white, C.white, C.grey, C.slate];      // blanc et gris seulement
  const n = layers.reduce((t, l) => t + l[0], 0);
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), speed = new Float32Array(n), size = new Float32Array(n);
  let i = 0;
  for (const [count, r0, r1, sp, sz] of layers) {
    for (let k = 0; k < count; k++, i++) {
      const a = rand(0, Math.PI * 2), r = rand(r0, r1);
      pos.set([Math.cos(a) * r * 1.7, Math.sin(a) * r, rand(0, 760)], i * 3);
      new THREE.Color(tints[Math.floor(Math.random() * tints.length)]).multiplyScalar(sz === 1 ? 0.6 : 1).toArray(col, i * 3);
      speed[i] = sp * rand(0.8, 1.2); size[i] = sz;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const stars = new THREE.Points(g, starMat);
  stars.frustumCulled = false;
  scene.add(stars);
}

// Étoiles d'un pixel
{
  const n = 500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, e = (Math.random() * 2 - 1) * 1.4, r = 600;
    pos.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: C.white, size: 1, sizeAttenuation: false, fog: false })));
}

// Planète annelée en pixel art : la destination du voyage, droit devant, très loin.
// Elle suit presque la caméra (donc ne bouge quasiment pas à l'écran) et grossit de niveau en niveau.
const planetTex = pixelTexture(64, 64, (g, w) => {
  const cx = 32, cy = 32, R = 20;
  const tones = ['#f4f4f4', '#ffcd75', '#ef7d57', '#b13e53', '#5d275d'];
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy;
    const ringD = Math.hypot(dx / 30, (dy - dx * 0.25) / 5.5);
    const inPlanet = dx * dx + dy * dy <= R * R;
    const ring = ringD > 0.72 && ringD < 1 && !(inPlanet && dy - dx * 0.25 < 0);
    if (ring) { g.fillStyle = ringD > 0.88 ? '#94b0c2' : '#f4f4f4'; g.fillRect(x, y, 1, 1); continue; }
    if (!inPlanet) continue;
    const light = (-dx * 0.6 - dy * 0.8) / R;                      // lumière venant d'en haut à gauche
    const band = Math.sin((dy + dx * 0.2) * 0.55) * 0.18;
    const i = clamp(Math.floor((1 - (light + band + 1) / 2) * tones.length), 0, tones.length - 1);
    g.fillStyle = tones[i]; g.fillRect(x, y, 1, 1);
  }
});
const planet = new THREE.Mesh(new THREE.PlaneGeometry(170, 170), new THREE.MeshBasicMaterial({ map: planetTex, transparent: true, alphaTest: 0.5, fog: false, depthWrite: false }));
planet.scale.setScalar(0.5);
planet.renderOrder = -1;
scene.add(planet);

// Terrain : plus de sol, une simple grille holographique suspendue dans le vide
const FIELD_LEN = DEATH_Z - Z_WALL, FIELD_MID = (DEATH_Z + Z_WALL) / 2;
// Le plateau (grille, murs, balises) n'apparaît qu'au démarrage : sur l'écran titre, le vaisseau
// et les aliens flottent seuls dans l'espace
const arena = new THREE.Group();
// Murs et balises : chaque pièce se dresse à son tour, en faisant le tour du plateau
const fence = [];
function fencePiece(order, ...meshes) {
  const g = new THREE.Group();
  g.add(...meshes);
  arena.add(g);
  fence.push({ g, order });
}
scene.add(arena);
let arenaIn = 0;                       // secondes depuis le démarrage : la grille se trace depuis le vaisseau, puis les murs se dressent

// Grille discrète : très transparente, avec une lente ondulation de lumière qui remonte la piste
const gridMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { color: { value: new THREE.Color(C.blue) }, time: { value: 0 }, front: { value: 99 } },
  vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform vec3 color; uniform float time; uniform float front; varying vec3 vW;
    void main() {
      if (vW.z < front) discard;            // pas encore tracée
      float wave = .5 + .5 * sin(vW.z * .32 + time * 1.1 + sin(vW.x * .25 + time * .4));
      gl_FragColor = vec4(color, .13 + .17 * wave * wave);
    }`,
});
gridMat.color = gridMat.uniforms.color.value;
{
  const pts = [];
  for (let x = -WALL_X; x <= WALL_X + 0.01; x += WALL_X / 4) pts.push(x, 0, Z_WALL, x, 0, DEATH_Z);
  for (let z = Z_WALL; z <= DEATH_Z + 0.01; z += FIELD_LEN / 10) pts.push(-WALL_X, 0, z, WALL_X, 0, z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  arena.add(new THREE.LineSegments(g, gridMat));
}

// Murs : des champs de force translucides tendus entre quatre balises, qui s'illuminent à l'impact
const railMat = new THREE.MeshBasicMaterial({ color: C.white });
const walls = [];
function addWall(len, x, z, turned, order) {
  const line = new THREE.Mesh(new THREE.BoxGeometry(turned ? 0.16 : len, 0.16, turned ? len : 0.16), railMat);
  line.position.set(x, 0.08, z);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, 2), new THREE.MeshBasicMaterial({ color: C.white, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }));
  pane.position.set(x, 1, z);
  if (turned) pane.rotation.y = Math.PI / 2;
  fencePiece(order, line, pane);
  walls.push({ pane, flash: 0 });
}
addWall(FIELD_LEN, -WALL_X, FIELD_MID, true, 1);
addWall(FIELD_LEN, WALL_X, FIELD_MID, true, 5);
addWall(WALL_X * 2, 0, Z_WALL, false, 3);
const beaconMat = new THREE.MeshLambertMaterial({ color: C.slate });
const beaconLights = [];
for (const x of [-WALL_X, WALL_X]) for (const z of [Z_WALL, DEATH_Z]) {
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.4, 0.55), beaconMat);
  post.position.set(x, 1, z);
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), railMat);
  light.position.set(x, 2.45, z);
  fencePiece(x < 0 ? (z > 0 ? 0 : 2) : (z > 0 ? 6 : 4), post, light);
  beaconLights.push(light);
}
function wallHit(i) { walls[i].flash = 1; }
function updateWalls(dt) {
  arenaIn = state.mode === 'title' ? 0 : Math.min(3, arenaIn + dt);
  arena.visible = arenaIn > 0;
  gridMat.uniforms.front.value = DEATH_Z + 0.5 - Math.min(1, arenaIn / 0.8) * (DEATH_Z - Z_WALL + 1);
  for (const f of fence) {
    const rise = clamp((arenaIn - 0.45 - f.order * 0.13) / 0.32, 0, 1);
    f.g.visible = rise > 0;
    f.g.scale.y = Math.ceil((1 - (1 - rise) ** 2) * 6) / 6;      // par crans
  }
  gridMat.uniforms.time.value += dt;
  for (const w of walls) {
    w.flash = Math.max(0, w.flash - dt * 3);
    w.pane.material.color.copy(railMat.color);
    w.pane.material.opacity = 0.06 + Math.ceil(w.flash * 4) / 4 * 0.5;      // s'éteint par crans
  }
  const blink = Math.floor(state.time * 2) % 2 === 0;
  for (const l of beaconLights) l.visible = blink;
}

// ---- objets de jeu ----------------------------------------------------------

// Aliens en voxels : des sprites dessinés à la main, extrudés, deux images d'animation chacun
const PX = BRICK_W / 11, SPRITE_H = 6 * PX, SPRITE_T = 0.45;
function voxelGeometry(rows, px = PX, depth = SPRITE_T) {
  const boxes = [], h = rows.length, w = rows[0].length;
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      if (row[x] !== '#') continue;
      let n = 1; while (row[x + n] === '#') n++;          // une boîte par série horizontale
      const g = new THREE.BoxGeometry(n * px, px, depth);
      g.translate((x + n / 2 - w / 2) * px, (h / 2 - y - 0.5) * px, 0);
      boxes.push(g);
      x += n - 1;
    }
  });
  return mergeGeometries(boxes);
}
const frames = (top, a, b) => [voxelGeometry([...top, ...a]), voxelGeometry([...top, ...b])];
const ALIENS = {
  n: [
    frames(['...#####...', '.#########.', '####...####', '####.#.####', '.#########.'], ['..#.#.#.#..'], ['.#.#.#.#.#.']),
    frames(['#.........#', '##.#####.##', '.#########.', '.##.###.##.', '.#########.'], ['..##...##..'], ['.##.....##.']),
    frames(['....###....', '..#######..', '.#.#####.#.', '.#########.'], ['.#.#.#.#.#.', '#..#...#..#'], ['..#.#.#.#..', '.#..#.#..#.']),
  ],
  m: frames(['###########', '#.#######.#', '###########', '###########', '#.#######.#'], ['###########'], ['###########']),
  b: frames(['#....#....#', '.#.#####.#.', '..#######..', '####.#.####', '..#######..'], ['.#.#####.#.'], ['#..#####..#']),
  g: frames(['..#######..', '.#########.', '##..###..##', '###########', '###########'], ['#.##.#.##.#'], ['##.#.#.#.##']),
};
const brickGroup = new THREE.Group();
scene.add(brickGroup);
const matCache = new Map();
function brickMaterial(hex) {
  if (!matCache.has(hex)) matCache.set(hex, new THREE.MeshLambertMaterial({ color: hex }));
  return matCache.get(hex);
}
const metalMat = new THREE.MeshLambertMaterial({ color: C.slate });
const bombMat = new THREE.MeshBasicMaterial({ color: C.red });
const ghostMat = new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.85 });
const march = { i: 0, dir: 1, t: 0, beat: 0, frame: 0 };
let ghostSolid = true;

// Soucoupe qui traverse le fond : grosse prime et bonus garanti
const saucer = {
  mesh: new THREE.Mesh(voxelGeometry(['....#####....', '..#########..', '.##.##.##.##.', '#############', '..##.....##..'], 0.24, 0.5), new THREE.MeshLambertMaterial({ color: C.red })),
  active: false, dir: 1, timer: 9,
};
saucer.mesh.visible = false;
saucer.mesh.castShadow = true;
scene.add(saucer.mesh);
const SAUCER_Z = Z_WALL + 0.7;

// Boss : un alien géant qui encaisse, tire, largue des sbires et change de phase à mi-vie
const BOSS_PX = 0.56, BOSS_T = 1.1, BOSS_HW = 15 * BOSS_PX / 2, BOSS_HD = 0.7, BOSS_H = 10 * BOSS_PX;
const BOSS_TOP = ['#..#...#...#..#', '#..#########..#', '.#############.', '###..#####..###', '###..#####..###', '###############', '.####.#.#.####.', '..###########..'];
const boss = {
  geo: [
    voxelGeometry([...BOSS_TOP, '..#.#.#.#.#.#..', '.#...#...#...#.'], BOSS_PX, BOSS_T),
    voxelGeometry([...BOSS_TOP, '...#.#.#.#.#...', '..#...#.#...#..'], BOSS_PX, BOSS_T),
  ],
  mat: new THREE.MeshLambertMaterial({ color: C.cyan }),
  active: false, hp: 0, max: 1, phase: 1, t: 0, flash: 0, shot: 2, spawn: 3, dying: 0, boom: 0, x: 0, z: -10,
};
boss.mesh = new THREE.Mesh(boss.geo[0], boss.mat);
boss.mesh.castShadow = true;
boss.mesh.visible = false;
scene.add(boss.mesh);

// Barrière translucide qui sauve une balle
const shield = new THREE.Mesh(new THREE.BoxGeometry(WALL_X * 2, 1, 0.2), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.4 }));
shield.position.set(0, 0.5, DEATH_Z - 0.5);
shield.visible = false;
scene.add(shield);

// Tirs des aliens et ondes de choc
const shots = [];
const shotGeo = new THREE.BoxGeometry(0.2, 0.2, 0.7);
const shotMat = new THREE.MeshBasicMaterial({ color: C.orange });
const rings = [];
const ringGeo = new THREE.RingGeometry(0.82, 1, 20).rotateX(-Math.PI / 2);
function shockwave(x, z, color = C.white) {
  const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  mesh.position.set(x, 0.3, z);
  scene.add(mesh);
  rings.push({ mesh, t: 0 });
}

// Le vaisseau du joueur : une coque large (c'est elle qui renvoie la balle), un cockpit, deux réacteurs
const paddle = new THREE.Group();
const paddleBodyMat = new THREE.MeshLambertMaterial({ color: C.white });
const paddleCapMat = new THREE.MeshLambertMaterial({ color: C.red });
const paddleBody = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 0.7), paddleBodyMat);
const paddleCaps = [-1, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 1.1), paddleCapMat));
const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1, 0.42, 0.8), new THREE.MeshLambertMaterial({ color: C.cyan }));
cockpit.position.set(0, 0.38, -0.1);
const engines = [-1, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.7), new THREE.MeshLambertMaterial({ color: C.slate })));
// Malus : le museau du vaisseau se déploie, cran par cran, en escalier de pixels.
// Ses flancs renvoient la balle de biais.
const NOSE_STEPS = [0.86, 0.62, 0.38, 0.16], NOSE_STEP = 0.3;      // largeur de chaque cran (part de la coque), profondeur
const nose = NOSE_STEPS.map((_, i) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, NOSE_STEP), i === NOSE_STEPS.length - 1 ? paddleCapMat : paddleBodyMat);
  m.position.set(0, 0, -0.35 - NOSE_STEP * (i + 0.5));
  m.visible = false;
  return m;
});
// Avancée du museau à cette distance du centre, selon les crans sortis
function noseDepth(dx) {
  const half = (paddleState.width - 1) / 2;
  let n = 0;
  while (n < paddleState.nose && Math.abs(dx) <= NOSE_STEPS[n] * half) n++;
  return n * NOSE_STEP;
}
paddle.add(paddleBody, ...paddleCaps, cockpit, ...engines, ...nose);
paddle.position.set(0, 0.25, PADDLE_Z);
scene.add(paddle);

const ballGeo = new THREE.SphereGeometry(BALL_R, 10, 8);
const ballMat = new THREE.MeshBasicMaterial({ color: C.white });
const fireMat = new THREE.MeshBasicMaterial({ color: C.orange });

const boltGeo = new THREE.BoxGeometry(0.16, 0.16, 1.1);
const boltMat = new THREE.MeshBasicMaterial({ color: C.yellow });

const capsuleGeo = new THREE.BoxGeometry(1.3, 0.56, 0.62);
const labelTex = {};
function labelTexture(key) {
  if (!labelTex[key]) {
    labelTex[key] = pixelTexture(16, 16, (g) => {
      g.fillStyle = '#1a1c2c'; g.fillRect(2, 2, 12, 12);
      g.fillStyle = '#f4f4f4'; g.fillRect(3, 1, 10, 1); g.fillRect(3, 14, 10, 1); g.fillRect(1, 3, 1, 10); g.fillRect(14, 3, 1, 10);
      g.font = '8px "Press Start 2P"';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(POWERUPS[key].label, 8.5, 8.5);
    });
  }
  return labelTex[key];
}
document.fonts?.load('8px "Press Start 2P"');

// Débris et traînées : un seul InstancedMesh de petits cubes
const MAX_P = 900;
const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_P);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pMesh.frustumCulled = false;
scene.add(pMesh);
const particles = Array.from({ length: MAX_P }, () => ({ life: 0, max: 1, size: 0, grav: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), s: new THREE.Vector3() }));
let pCursor = 0;
const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();
{
  dummy.scale.setScalar(0); dummy.updateMatrix();
  for (let i = 0; i < MAX_P; i++) { pMesh.setMatrixAt(i, dummy.matrix); pMesh.setColorAt(i, tmpColor.set(0xffffff)); }
}

function spawnParticle(pos, vel, color, size, life, grav = 30) {
  const i = pCursor; pCursor = (pCursor + 1) % MAX_P;
  const p = particles[i];
  p.p.copy(pos); p.v.copy(vel);
  p.r.set(0, 0, 0);
  if (grav) p.s.set(rand(-8, 8), rand(-8, 8), rand(-8, 8)); else p.s.set(0, 0, 0);
  p.life = p.max = life; p.size = size; p.grav = grav;
  pMesh.setColorAt(i, tmpColor.set(color));
  pMesh.instanceColor.needsUpdate = true;
}

const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
function burst(pos, color, n = 10, power = 7) {
  for (let i = 0; i < n; i++) {
    tmpV.set(rand(-1, 1), rand(0.3, 1.6), rand(-1, 1)).multiplyScalar(power * rand(0.4, 1));
    tmpV2.copy(pos).add({ x: rand(-0.5, 0.5), y: rand(-0.2, 0.2), z: rand(-0.3, 0.3) });
    spawnParticle(tmpV2, tmpV, color, rand(0.16, 0.34), rand(0.5, 1.1));
  }
}

function updateParticles(dt) {
  for (let i = 0; i < MAX_P; i++) {
    const p = particles[i];
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) { dummy.scale.setScalar(0); dummy.position.set(0, -50, 0); dummy.updateMatrix(); pMesh.setMatrixAt(i, dummy.matrix); continue; }
    p.v.y -= p.grav * dt;
    p.p.addScaledVector(p.v, dt);
    if (p.grav && p.p.y < 0.1 && Math.abs(p.p.x) < WALL_X && p.p.z > Z_WALL && p.p.z < DEATH_Z) { p.p.y = 0.1; p.v.y *= -0.45; p.v.x *= 0.7; p.v.z *= 0.7; }
    p.r.addScaledVector(p.s, dt);
    dummy.position.copy(p.p);
    dummy.rotation.set(p.r.x, p.r.y, p.r.z);
    dummy.scale.setScalar(p.size * Math.min(1, (p.life / p.max) * 2));
    dummy.updateMatrix();
    pMesh.setMatrixAt(i, dummy.matrix);
  }
  pMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// État du jeu
// ---------------------------------------------------------------------------
const sound = new Sound();
const state = {
  mode: 'title',            // title | play | clear | over
  paused: false,
  level: 0, loop: 0,
  score: 0, high: Number(localStorage.getItem('404breaker.high') || 0),
  lives: 3,
  combo: 0,
  remaining: 0,
  speedRamp: 0,
  time: 0,
  timeScale: 1,
  shake: 0,
  laserCooldown: 0,
  stall: 0,
  kills: 0, gifts: 0,
  shotTimer: 3,
  warp: 'FLIP',
  startLevel: 0,
  starSpeed: 1, starScroll: 0,
};
const effects = { wide: 0, shrink: 0, laser: 0, fire: 0, slow: 0, fast: 0, glue: 0, shield: 0, warp: 0, tri: 0, spin: 0 };
let cells = [];             // cells[r][c] = { kind: 'n'|'m'|'b', bricks: [mesh…], x, z } | null
const balls = [];
const capsules = [];
const bolts = [];
const timers = [];
const paddleState = { x: 0, target: 0, width: PADDLE_W, mouseNdc: null, mouseNdcY: null, z: PADDLE_Z, targetZ: PADDLE_Z, stun: 0, vx: 0, flame: 0, nose: 0, noseT: 0 };
const cam = { elev: 30, elevTarget: 30, yaw: 0, sway: 0, dist: 40, shift: 0, roll: 0, zoom: 1, fitFor: null };
const colorTargets = { top: new THREE.Color(C.navy), hor: new THREE.Color(C.sky), f1: new THREE.Color(C.blue), f2: new THREE.Color(C.navy), accent: new THREE.Color(C.white) };

const levelDef = () => LEVELS[state.level % LEVELS.length];
const after = (t, fn) => timers.push({ t, fn });

// ---- interface ----------------------------------------------------------------

const ui = { title: $('title'), sub: $('sub'), hint: $('hint'), score: $('score'), high: $('high'), round: $('round'), stage: $('stage-name'), lives: $('lives'), combo: $('combo'), mult: $('mult'), pips: [...$('pips').children], effects: $('effects'), mute: $('mute'), boss: $('boss'), bossBar: $('boss-bar'), count: $('countdown') };

// Cœur en pixels (7 × 6)
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']
  .flatMap((row, y) => [...row].map((ch, x) => (ch === '#' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : ''))).join('');
const HEART_SVG = `<svg viewBox="0 0 7 6">${HEART}</svg>`;

function message(title = '', sub = '', hint = '', blink = true) {
  ui.title.innerHTML = title;
  ui.sub.textContent = sub;
  ui.hint.innerHTML = hint;
  ui.hint.classList.toggle('blink', blink);
}

function refreshHud() {
  ui.score.textContent = pad(state.score, 6);
  ui.high.textContent = pad(state.high, 6);
  ui.round.textContent = pad(state.level + 1, 2);
  ui.stage.textContent = levelDef().name;
  const n = Math.max(0, state.lives);
  ui.lives.innerHTML = n > 5 ? `${HEART_SVG}x${n}` : HEART_SVG.repeat(n);
}

function addScore(n) {
  state.score += n;
  if (state.score > state.high) { state.high = state.score; localStorage.setItem('404breaker.high', state.high); }
  ui.score.textContent = pad(state.score, 6);
  ui.high.textContent = pad(state.high, 6);
}

const multiplier = () => Math.min(8, 1 + Math.floor(state.combo / 4));
let shownMult = 1;
function refreshCombo() {
  const m = multiplier();
  const lit = m >= 8 ? 4 : state.combo % 4;
  ui.pips.forEach((el, i) => el.classList.toggle('on', i < lit));
  ui.combo.classList.toggle('idle', state.combo === 0);
  if (m === shownMult) return;
  shownMult = m;
  ui.mult.textContent = `x${m}`;
  ui.mult.classList.remove('pop');
  if (m > 1) { void ui.mult.offsetWidth; ui.mult.classList.add('pop'); }
}

const fxNodes = {};
function refreshEffects() {
  for (const key of Object.keys(effects)) {
    const active = effects[key] > 0;
    if (active && !fxNodes[key]) {
      const el = document.createElement('div');
      el.className = 'fx';
      el.style.color = '#' + new THREE.Color(POWERUPS[key].color).getHexString();
      el.innerHTML = `<b>${POWERUPS[key].name}</b><i></i>`;
      ui.effects.appendChild(el);
      fxNodes[key] = el;
    } else if (!active && fxNodes[key]) {
      fxNodes[key].remove(); delete fxNodes[key];
    }
    // la jauge descend par crans, pas en continu
    if (active) fxNodes[key].lastChild.style.transform = `scaleX(${Math.ceil((effects[key] / POWERUPS[key].time) * 16) / 16})`;
  }
}

// La forme d'onde du bouton son suit la vraie musique, bande par bande, par crans
const waveBars = [...ui.mute.children];
const waveAvg = waveBars.map(() => 0.5);
function updateWave() {
  const lv = sound.muted ? null : sound.levels(waveBars.length);
  ui.mute.classList.toggle('live', !!lv);
  if (!lv) { for (const b of waveBars) b.style.transform = ''; return; }
  // les basses au centre, les aigus sur les bords : ça dessine une onde plutôt qu'une pente
  const order = [3, 1, 0, 2, 4];
  // chaque barre réagit à l'écart avec son niveau moyen : elle bondit sur les attaques et retombe aussitôt
  waveBars.forEach((b, i) => {
    const x = lv[order[i]];
    waveAvg[i] += (x - waveAvg[i]) * 0.04;
    const v = clamp(0.4 + (x - waveAvg[i]) * 4, 0, 1);
    b.style.transform = `scaleY(${Math.max(1, Math.round(v * 8)) / 8})`;
  });
}
function showMute() { ui.mute.classList.toggle('off', sound.muted); ui.mute.setAttribute('aria-pressed', String(!sound.muted)); }
function toggleMute() { sound.toggleMute(); showMute(); }
showMute();
// le lien de retour ne doit pas lancer la partie
$('home').addEventListener('pointerdown', (e) => e.stopPropagation());
ui.mute.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); toggleMute(); });

// ---- niveaux ------------------------------------------------------------------

function clearCapsules() {
  for (const c of capsules) scene.remove(c.mesh, c.label);
  capsules.length = 0;
}

function clearLevel() {
  brickGroup.clear();
  cells = [];
  for (const b of balls) scene.remove(b.mesh);
  for (const b of bolts) scene.remove(b);
  for (const m of shots) scene.remove(m);
  for (const r of rings) scene.remove(r.mesh);
  clearCapsules();
  saucer.active = saucer.mesh.visible = false; saucer.timer = 9;
  boss.active = boss.mesh.visible = false; boss.dying = 0;
  ui.boss.hidden = true;
  march.i = 0; march.dir = 1;
  balls.length = bolts.length = shots.length = rings.length = timers.length = 0;
  for (const k of Object.keys(effects)) effects[k] = 0;
}

function loadLevel(index) {
  clearLevel();
  state.level = index;
  state.loop = Math.floor(index / LEVELS.length);
  const def = levelDef();
  const ca = new THREE.Color(def.colors.a), cb = new THREE.Color(def.colors.b);
  const rows = def.map.length;
  state.remaining = 0;

  def.map.forEach((line, r) => {
    cells[r] = [];
    for (let c = 0; c < COLS; c++) {
      const ch = line[c];
      if (!ch || ch === '.') { cells[r][c] = null; continue; }
      const kind = ch === '#' ? 'm' : ch === '*' ? 'b' : ch === 'g' ? 'g' : 'n';
      const height = kind === 'n' ? Number(ch) : 1;
      const x = -HALF_W + (c + 0.5) * CELL_W;
      const z = Z_TOP + (r + 0.5) * CELL_D;
      const cell = { kind, bricks: [], x, z };
      for (let h = 0; h < height; h++) {
        // couleur par rangée, en aplats francs : on passe de a à b par paliers
        const steps = Math.min(rows - 1, 3) || 1;
        const k = rows > 1 ? Math.round((r / (rows - 1)) * steps) / steps : 0;
        const col = tmpColor.copy(ca).lerp(cb, k).getHex();
        const geo = kind === 'n' ? ALIENS.n[r % 3] : ALIENS[kind];      // une espèce par rangée
        const mesh = new THREE.Mesh(geo[0], kind === 'm' ? metalMat : kind === 'b' ? bombMat : kind === 'g' ? ghostMat : brickMaterial(col));
        mesh.castShadow = kind !== 'g';
        mesh.userData = { h, geo, targetY: 0, vy: 0, color: kind === 'm' ? C.grey : kind === 'b' ? C.orange : kind === 'g' ? C.cyan : col };
        // Les aliens tombent du ciel, rangée après rangée
        mesh.position.set(x, 26 + r * 3 + c * 0.5 + h * 2, z);
        cell.bricks.push(mesh);
        brickGroup.add(mesh);
      }
      if (kind !== 'm') state.remaining += height;
      cells[r][c] = cell;
    }
  });

  for (const k of Object.keys(colorTargets)) colorTargets[k].set(def.colors[k]);
  cam.elevTarget = def.elev;
  cam.sway = def.sway;
  state.speedRamp = 0;
  state.combo = 0; refreshCombo();
  sound.setSong(def.song);
  if (def.boss) spawnBoss(def.boss);
  refreshHud();
}

function updateBricks(dt) {
  // Les aliens font toujours face à la caméra : couchés vus de dessus, debout en vue rasante
  const e = THREE.MathUtils.degToRad(clamp(cam.elev, 0, 90));
  const stepY = SPRITE_H * Math.sin(e) + SPRITE_T * Math.cos(e) + 0.07;

  // Marche en rythme avec la musique : une image par temps, un pas tous les deux temps
  let flip = false;
  if (state.mode === 'play') {
    march.t -= dt;
    if (march.t <= 0) {
      march.t += 60 / sound.song.bpm;
      if (march.t < 0) march.t = 0;
      march.beat++; march.frame ^= 1; flip = true;
      if (march.beat % 2 === 0 && balls.some((b) => !b.stuck)) {
        march.i += march.dir;
        if (Math.abs(march.i) >= 4) march.dir *= -1;
      }
    }
  }
  brickGroup.position.x = march.i * 0.4;

  for (const m of brickGroup.children) {
    const u = m.userData;
    u.targetY = (u.h + 0.5) * stepY + 0.3;
    if (u.rest) {
      // au repos, ils flottent : une vague qui parcourt la formation
      m.position.y = u.targetY + Math.sin(state.time * 3.4 + m.position.x * 0.5 + m.position.z * 0.45) * 0.2;
    } else {
      u.vy -= 70 * dt;
      m.position.y += u.vy * dt;
      if (m.position.y <= u.targetY) {
        m.position.y = u.targetY;
        if (u.vy < -6) u.vy = -u.vy * 0.28; else { u.vy = 0; u.rest = true; }
      }
    }
    m.rotation.x = -e;
    if (flip) m.geometry = u.geo[march.frame];
  }
  bombMat.color.set(Math.floor(state.time * 5) % 2 ? C.yellow : C.red);   // clignotement franc
  // Fantômes : translucides, la balle les traverse ; solides, on peut les casser
  ghostSolid = Math.sin(state.time * 1.5) > -0.25;
  ghostMat.opacity = ghostSolid ? 0.85 : 0.18;
}

// ---- balles -------------------------------------------------------------------

function ballSpeed() {
  const base = levelDef().speed + state.loop * 2 + state.speedRamp;
  return base * (effects.slow > 0 ? 0.7 : 1) * (effects.fast > 0 ? 1.3 : 1);
}

function addBall(x, z, vx, vz, stuck = false) {
  const mesh = new THREE.Mesh(ballGeo, ballMat);
  mesh.castShadow = true;
  mesh.position.set(x, BALL_R + 0.02, z);
  scene.add(mesh);
  const ball = { mesh, vx, vz, stuck, offset: x - paddleState.x, trail: 0 };
  balls.push(ball);
  return ball;
}

function serve() {
  state.down = false;
  paddleState.safe = 1.6;      // le temps de se dégager
  paddleState.wrecked = false;
  addBall(paddleState.x, paddleState.z - 0.35 - BALL_R - 0.02, 0, 0, true);
  state.combo = 0; refreshCombo();
}

function launchBalls() {
  let launched = false;
  for (const b of balls) {
    if (!b.stuck) continue;
    b.stuck = false;
    const t = clamp(b.offset / (paddleState.width / 2), -1, 1);
    const a = (Math.abs(t) < 0.08 ? rand(-0.18, 0.18) : t * 1.0);
    b.vx = Math.sin(a); b.vz = -Math.cos(a);
    launched = true;
  }
  if (launched) { sound.launch(); message(); }
  return launched;
}

function findCell(x, z) {
  const c = Math.floor((x + HALF_W) / CELL_W), r = Math.floor((z - Z_TOP) / CELL_D);
  return [c, r];
}

function hitCell(c, r, { blast = false, all = false } = {}) {
  const cell = cells[r]?.[c];
  if (!cell || !cell.bricks.length) return false;
  const ox = brickGroup.position.x;
  if (cell.kind === 'g' && !ghostSolid && !blast) return false;
  if (cell.kind === 'm' && !blast) {
    sound.metal();
    tmpV.set(cell.x + ox, 0.4, cell.z);
    burst(tmpV, C.white, 4, 4);
    return false;
  }
  const n = all || blast ? cell.bricks.length : 1;
  for (let i = 0; i < n; i++) {
    const m = cell.bricks.shift();
    tmpV3.copy(m.position).x += ox;
    burst(tmpV3, m.userData.color, blast ? 6 : 12, blast ? 11 : 7);
    brickGroup.remove(m);
  }
  cell.bricks.forEach((m, i) => { m.userData.h = i; m.userData.rest = false; });

  if (cell.kind !== 'm') {
    state.remaining -= n;
    state.combo += n;
    addScore(10 * n * multiplier());
    refreshCombo();
    sound.brick(state.combo);
    // Les premières secondes comptent : une multi-balle, le tonneau de la piste, puis un malus
    // de perspective tombent à coup sûr (au 4e, 9e et 20e alien détruit)
    state.kills += n;
    const gift = [[4, 'multi'], [9, 'spin'], [20, 'warp']][state.gifts];
    const due = gift && state.kills >= gift[0] ? gift[1] : null;
    if (due) { state.gifts++; dropCapsule(cell.x + ox, cell.z, due); }
    else if (Math.random() < 0.16 * n && capsules.length < 4) dropCapsule(cell.x + ox, cell.z);
  }
  state.shake = Math.max(state.shake, 0.12);

  if (cell.kind === 'b') {
    sound.explosion();
    state.shake = 0.7;
    state.timeScale = 0.45;
    tmpV.set(cell.x + ox, 0.5, cell.z);
    shockwave(tmpV.x, tmpV.z, C.yellow);
    burst(tmpV, C.yellow, 20, 14);
    burst(tmpV, C.white, 10, 9);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (dr || dc) after(0.08, () => hitCell(c + dc, r + dr, { blast: true }));
    }
  }
  if (state.remaining <= 0 && state.mode === 'play' && !boss.active) levelCleared();
  return true;
}

function updateBalls(dt) {
  const speed = ballSpeed();
  const pw = paddleState.width;
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    const p = b.mesh.position;

    if (b.stuck) {
      b.offset = clamp(b.offset, -pw / 2, pw / 2);
      p.x = clamp(paddleState.x + b.offset, -WALL_X + BALL_R, WALL_X - BALL_R);
      p.z = paddleState.z - 0.35 - BALL_R - 0.02 - noseDepth(p.x - paddleState.x);
      continue;
    }

    // Vitesse constante, jamais trop horizontale
    const len = Math.hypot(b.vx, b.vz) || 1;
    b.vx /= len; b.vz /= len;
    if (Math.abs(b.vz) < 0.22) { b.vz = Math.sign(b.vz || -1) * 0.22; b.vx = Math.sign(b.vx || 1) * Math.sqrt(1 - 0.22 * 0.22); }

    let remaining = speed * dt;
    let dead = false;
    while (remaining > 0 && !dead) {
      const step = Math.min(remaining, 0.16);
      remaining -= step;
      p.x += b.vx * step; p.z += b.vz * step;

      // Murs
      if (p.x < -WALL_X + BALL_R) { p.x = -WALL_X + BALL_R; b.vx = Math.abs(b.vx); sound.wall(); wallHit(0); }
      else if (p.x > WALL_X - BALL_R) { p.x = WALL_X - BALL_R; b.vx = -Math.abs(b.vx); sound.wall(); wallHit(1); }
      if (p.z < Z_WALL + BALL_R) { p.z = Z_WALL + BALL_R; b.vz = Math.abs(b.vz); sound.wall(); wallHit(2); }

      // Raquette
      const t = clamp((p.x - paddleState.x) / (pw / 2), -1, 1);
      const lift = noseDepth(p.x - paddleState.x);      // le museau déployé avance en pointe
      const tri = lift > 0;
      const top = paddleState.z - 0.35 - lift;
      if (b.vz > 0 && p.z + BALL_R >= top && p.z <= paddleState.z + 0.4 && Math.abs(p.x - paddleState.x) <= pw / 2 + BALL_R) {
        // Raquette : l'angle dépend du point d'impact. Museau : ses flancs renvoient toujours de biais.
        const a = tri ? (Math.sign(t) || (Math.random() < 0.5 ? -1 : 1)) * (0.6 + 0.55 * Math.abs(t)) : t * 1.05;
        b.vx = Math.sin(a); b.vz = -Math.cos(a);
        p.z = top - BALL_R - 0.01;
        state.combo = 0; refreshCombo();
        state.stall = 0;
        sound.paddle();
        paddle.position.y = 0.1;
        tmpV.set(p.x, 0.3, p.z);
        burst(tmpV, C.white, 4, 3);
        if (effects.glue > 0) { b.stuck = true; b.offset = p.x - paddleState.x; break; }
      }

      // Briques : la cellule la plus proche qui touche la balle
      const ox = brickGroup.position.x, lx = p.x - ox;
      const [c0, r0] = findCell(lx, p.z);
      let best = null, bestD = BALL_R * BALL_R, bx = 0, bz = 0;
      for (let r = r0 - 1; r <= r0 + 1; r++) for (let c = c0 - 1; c <= c0 + 1; c++) {
        const cell = cells[r]?.[c];
        if (!cell || !cell.bricks.length || (cell.kind === 'g' && !ghostSolid)) continue;
        const dx = lx - clamp(lx, cell.x - BRICK_W / 2, cell.x + BRICK_W / 2);
        const dz = p.z - clamp(p.z, cell.z - BRICK_D / 2, cell.z + BRICK_D / 2);
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = [c, r, cell]; bx = dx; bz = dz; }
      }
      if (best) {
        const [c, r, cell] = best;
        const pierce = effects.fire > 0 && cell.kind !== 'm';
        if (!pierce) {
          if (bx === 0 && bz === 0) {
            // centre déjà dans la brique : on ressort par où on est entré
            p.x -= b.vx * step; p.z -= b.vz * step;
            if (Math.abs(lx - cell.x) / BRICK_W > Math.abs(p.z - cell.z) / BRICK_D) b.vx = -b.vx; else b.vz = -b.vz;
          } else if (Math.abs(bx) > Math.abs(bz)) {
            b.vx = Math.sign(bx) * Math.abs(b.vx);
            p.x += Math.sign(bx) * (BALL_R - Math.abs(bx));
          } else {
            b.vz = Math.sign(bz) * Math.abs(b.vz);
            p.z += Math.sign(bz) * (BALL_R - Math.abs(bz));
          }
        }
        if (hitCell(c, r, { all: pierce })) state.stall = 0;
        if (state.mode !== 'play') return;
      }

      if (boss.active && !boss.dying) {
        const dx = p.x - clamp(p.x, boss.x - BOSS_HW, boss.x + BOSS_HW);
        const dz = p.z - clamp(p.z, boss.z - BOSS_HD, boss.z + BOSS_HD);
        if (dx * dx + dz * dz < BALL_R * BALL_R) {
          if (Math.abs(dx) > Math.abs(dz)) { b.vx = Math.sign(dx) * Math.abs(b.vx); p.x += Math.sign(dx) * (BALL_R - Math.abs(dx)); }
          else { const sgn = Math.sign(dz) || 1; b.vz = sgn * Math.abs(b.vz); p.z = boss.z + sgn * (BOSS_HD + BALL_R); }
          tmpV.set(p.x, 0.8, p.z);
          damageBoss(effects.fire > 0 ? 2 : 1, tmpV);
          state.stall = 0;
          if (state.mode !== 'play') return;
        }
      }

      if (saucer.active && Math.abs(p.x - saucer.mesh.position.x) < 1.6 + BALL_R && Math.abs(p.z - SAUCER_Z) < 0.4 + BALL_R) {
        b.vz = Math.abs(b.vz);
        killSaucer();
      }

      if (effects.shield > 0 && b.vz > 0 && p.z > DEATH_Z - 0.6 - BALL_R) {
        b.vz = -Math.abs(b.vz);
        effects.shield = 0;
        sound.shieldBreak();
        tmpV.set(p.x, 0.5, DEATH_Z - 0.5);
        for (let k = -4; k <= 4; k++) { tmpV2.copy(tmpV).x += k * 2; burst(tmpV2, C.cyan, 4, 6); }
      }
      if (p.z > DEATH_Z) dead = true;
    }

    if (dead) {
      scene.remove(b.mesh);
      balls.splice(i, 1);
      continue;
    }

    // Traînée de cubes, réservée aux effets (boule de feu, ralenti, accéléré)
    const fire = effects.fire > 0;
    b.trail -= dt;
    if (b.trail <= 0 && (fire || effects.slow > 0 || effects.fast > 0)) {
      b.trail = 0.022;
      tmpV.set(p.x, p.y, p.z);
      spawnParticle(tmpV, tmpV2.set(0, 0, 0), fire ? (Math.random() < 0.5 ? C.red : C.yellow) : effects.slow > 0 ? C.sky : C.plum, fire ? 0.5 : 0.3, 0.26, 0);
    }
    b.mesh.material = effects.fire > 0 ? fireMat : ballMat;
  }

  // Anti-blocage : une balle coincée entre des briques de métal finit par dévier
  state.stall += dt;
  if (state.stall > 9) {
    state.stall = 0;
    for (const b of balls) if (!b.stuck) { b.vx += rand(-0.35, 0.35); b.vz += 0.25; }
  }

  // une seule vie par chute : on attend la remise en jeu avant d'en retirer une autre
  if (!balls.length && state.mode === 'play' && !state.down) loseLife();
}

// ---- bonus --------------------------------------------------------------------

function dropCapsule(x, z, type = POWERUP_BAG[Math.floor(Math.random() * POWERUP_BAG.length)]) {
  const def = POWERUPS[type];
  const mesh = new THREE.Mesh(capsuleGeo, new THREE.MeshBasicMaterial({ color: def.color }));
  mesh.position.set(x, 0.5, z);
  mesh.castShadow = true;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(type), depthTest: false, transparent: true }));
  label.scale.setScalar(1.5);
  label.renderOrder = 10;
  scene.add(mesh, label);
  capsules.push({ mesh, label, type });
}

function applyPowerup(type) {
  const def = POWERUPS[type];
  addScore(def.good ? 50 : 100);
  if (def.time) effects[type] = def.time;
  if (type === 'wide') effects.shrink = 0;
  if (type === 'shrink') effects.wide = 0;
  if (type === 'slow') effects.fast = 0;
  if (type === 'fast') effects.slow = 0;
  if (type === 'life') { state.lives++; refreshHud(); sound.extraLife(); return; }
  if (type === 'shield') { sound.shield(); return; }
  if (type === 'warp') {
    // Malus de perspective : rasante, tête en bas ou caméra ivre
    const kinds = ['FLIP', 'LOW', 'TWIST'].filter((k) => k !== state.warp);
    state.warp = kinds[Math.floor(Math.random() * kinds.length)];
    POWERUPS.warp.name = `WARP:${state.warp}`;
    fxNodes.warp?.remove(); delete fxNodes.warp;
    state.shake = 0.6;
    sound.warp();
    return;
  }
  if (type === 'multi') {
    for (const b of [...balls]) {
      if (balls.length >= 12) break;
      const base = b.stuck ? -Math.PI / 2 : Math.atan2(b.vz, b.vx);
      for (const da of [-0.45, 0.45]) {
        const a = base + da;
        addBall(b.mesh.position.x, b.mesh.position.z, Math.cos(a), Math.sin(a));
      }
    }
  }
  def.good ? sound.bonus() : sound.malus();
}

function updateCapsules(dt) {
  for (let i = capsules.length - 1; i >= 0; i--) {
    const c = capsules[i];
    const p = c.mesh.position;
    p.z += 6.5 * dt;
    c.mesh.rotation.x = Math.floor(state.time * 8) * (Math.PI / 4);   // rotation par crans
    c.label.position.set(p.x, 1.6 + (Math.floor(state.time * 4) % 2) * 0.15, p.z);
    const caught = p.z >= paddleState.z - 0.6 && p.z <= paddleState.z + 0.6 && Math.abs(p.x - paddleState.x) <= paddleState.width / 2 + 0.7;
    if (caught) { applyPowerup(c.type); burst(p, POWERUPS[c.type].color, 14, 8); }
    if (caught || p.z > DEATH_Z + 1) { scene.remove(c.mesh, c.label); capsules.splice(i, 1); }
  }
}

function updateLasers(dt) {
  if (effects.laser > 0 && balls.some((b) => !b.stuck)) {
    state.laserCooldown -= dt;
    if (state.laserCooldown <= 0) {
      state.laserCooldown = 0.32;
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(boltGeo, boltMat);
        m.position.set(clamp(paddleState.x + side * (paddleState.width / 2 - 0.25), -WALL_X + 0.2, WALL_X - 0.2), 0.3, paddleState.z - 0.8);
        scene.add(m); bolts.push(m);
      }
      sound.laser();
    }
  }
  for (let i = bolts.length - 1; i >= 0; i--) {
    const m = bolts[i];
    m.position.z -= 46 * dt;
    const [c, r] = findCell(m.position.x - brickGroup.position.x, m.position.z);
    const cell = cells[r]?.[c];
    let gone = m.position.z < Z_WALL;
    if (cell && cell.bricks.length && !(cell.kind === 'g' && !ghostSolid)) { hitCell(c, r); gone = true; }
    if (!gone && saucer.active && Math.abs(m.position.x - saucer.mesh.position.x) < 1.6 && m.position.z < SAUCER_Z + 0.5) { killSaucer(); gone = true; }
    if (!gone && boss.active && !boss.dying && Math.abs(m.position.x - boss.x) < BOSS_HW && m.position.z < boss.z + BOSS_HD) { damageBoss(0.34, m.position); gone = true; }
    if (gone) { scene.remove(m); bolts.splice(i, 1); }
    if (state.mode !== 'play') return;
  }
}

// ---- aliens : tirs, soucoupe, ondes de choc ---------------------------------

function updateShots(dt) {
  if (state.level >= 1 && balls.some((b) => !b.stuck)) {
    state.shotTimer -= dt;
    if (state.shotTimer <= 0) {
      state.shotTimer = Math.max(1.2, 3.4 - state.level * 0.22) * rand(0.7, 1.3);
      // seul l'alien de tête d'une colonne peut tirer
      const front = [];
      for (let c = 0; c < COLS; c++) {
        for (let r = cells.length - 1; r >= 0; r--) {
          const cell = cells[r]?.[c];
          if (!cell || !cell.bricks.length) continue;
          if (cell.kind === 'n') front.push(cell);
          break;
        }
      }
      if (front.length) {
        const cell = front[Math.floor(Math.random() * front.length)];
        const m = new THREE.Mesh(shotGeo, shotMat);
        m.position.set(cell.x + brickGroup.position.x, 0.4, cell.z + 0.9);
        scene.add(m); shots.push(m);
        sound.alienShot();
      }
    }
  }
  for (let i = shots.length - 1; i >= 0; i--) {
    const m = shots[i];
    m.position.z += 11 * dt;
    m.position.x += (m.userData.vx || 0) * dt;
    m.position.y = 0.4 + (Math.floor(state.time * 12) % 2) * 0.12;
    // Une flamme derrière chaque missile, pour le voir venir
    m.userData.flame = (m.userData.flame || 0) - dt;
    if (m.userData.flame <= 0) {
      m.userData.flame = 0.035;
      const big = m.scale.x > 1 ? 1.4 : 1;
      tmpV.set(m.position.x + rand(-0.08, 0.08), m.position.y, m.position.z - 0.45 * big);
      spawnParticle(tmpV, tmpV2.set(rand(-0.5, 0.5), rand(0, 1.2), -rand(2, 5)), Math.random() < 0.35 ? C.yellow : Math.random() < 0.5 ? C.orange : C.red, rand(0.2, 0.34) * big, 0.32, 0);
    }
    const hit = m.position.z >= paddleState.z - 0.45 && m.position.z <= paddleState.z + 0.45 && Math.abs(m.position.x - paddleState.x) <= paddleState.width / 2;
    if (hit) {
      paddleState.stun = 0.9;            // touchée : la raquette se fige un instant
      state.shake = Math.max(state.shake, 0.5);
      burst(m.position, C.orange, 10, 6);
      sound.stun();
    }
    if (hit || m.position.z > DEATH_Z + 1 || Math.abs(m.position.x) > WALL_X) { scene.remove(m); shots.splice(i, 1); }
  }
}

function updateSaucer(dt) {
  const m = saucer.mesh;
  if (!saucer.active) {
    if (!boss.active && balls.some((b) => !b.stuck)) saucer.timer -= dt;
    if (saucer.timer <= 0) {
      saucer.active = m.visible = true;
      saucer.dir = Math.random() < 0.5 ? -1 : 1;
      m.position.set(-saucer.dir * (WALL_X + 3), 1.9, SAUCER_Z);
      sound.saucer();
    }
    return;
  }
  m.position.x += saucer.dir * 5.5 * dt;
  m.position.y = 1.9 + (Math.floor(state.time * 6) % 2) * 0.12;
  m.rotation.x = -THREE.MathUtils.degToRad(clamp(cam.elev, 0, 90));
  if (Math.abs(m.position.x) > WALL_X + 3.5) { saucer.active = m.visible = false; saucer.timer = rand(11, 17); }
}

function killSaucer() {
  const p = saucer.mesh.position;
  addScore(300 * multiplier());
  burst(p, C.red, 24, 13); burst(p, C.white, 12, 9);
  shockwave(p.x, p.z, C.red);
  dropCapsule(clamp(p.x, -WALL_X + 1, WALL_X - 1), SAUCER_Z + 1.2);
  state.shake = 0.7; state.timeScale = 0.4;
  sound.explosion(); sound.bonus();
  saucer.active = saucer.mesh.visible = false; saucer.timer = rand(11, 17);
}

// ---- boss ---------------------------------------------------------------------

function spawnBoss(def) {
  Object.assign(boss, { active: true, hp: def.hp, max: def.hp, color: def.color ?? C.cyan, phase: 1, t: 0, flash: 0, shot: 2.5, spawn: 2, dying: 0, x: 0, z: -10 });
  boss.mat.color.set(boss.color);
  boss.mesh.visible = true;
  boss.mesh.position.set(0, 40, boss.z);
  ui.boss.hidden = false;
  refreshBossBar();
}

function refreshBossBar() {
  const n = 20, lit = Math.ceil((Math.max(0, boss.hp) / boss.max) * n);
  ui.bossBar.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < lit ? (boss.phase === 2 ? 'on rage' : 'on') : ''}"></i>`).join('');
}

function bossShot(vx) {
  const m = new THREE.Mesh(shotGeo, shotMat);
  m.scale.setScalar(1.6);
  m.userData.vx = vx;
  m.position.set(boss.x, 0.4, boss.z + BOSS_HD + 0.4);
  scene.add(m); shots.push(m);
}

function spawnMinion(r, c) {
  const col = levelDef().colors.a;
  const geo = ALIENS.n[r % 3];
  const x = -HALF_W + (c + 0.5) * CELL_W, z = Z_TOP + (r + 0.5) * CELL_D;
  const mesh = new THREE.Mesh(geo[march.frame], brickMaterial(col));
  mesh.castShadow = true;
  mesh.userData = { h: 0, geo, targetY: 0, vy: 0, color: col };
  mesh.position.set(x, 14, z);
  cells[r][c] = { kind: 'n', bricks: [mesh], x, z };
  brickGroup.add(mesh);
  state.remaining++;
}

function damageBoss(n, at) {
  boss.hp -= n;
  boss.flash = 0.1;
  state.combo++; refreshCombo();
  addScore(Math.round(50 * n) * multiplier());
  burst(at, C.white, 8, 8);
  state.shake = Math.max(state.shake, 0.3);
  sound.bossHit(state.combo);

  if (boss.phase === 1 && boss.hp <= boss.max / 2) {
    // Mi-vie : il enrage, et la caméra plonge au ras du plateau pour la fin du combat
    boss.phase = 2;
    cam.elevTarget = 14; cam.sway = 6;
    state.shake = 0.9; state.timeScale = 0.3;
    shockwave(boss.x, boss.z, C.red);
    sound.warp();
  }
  if (boss.hp <= 0) {
    boss.dying = 1.8; boss.boom = 0;
    for (const m of shots) scene.remove(m);
    shots.length = 0;
    state.timeScale = 0.25;
  }
  refreshBossBar();
}

function updateBoss(dt) {
  if (!boss.active) return;
  const m = boss.mesh;
  const e = THREE.MathUtils.degToRad(clamp(cam.elev, 0, 90));
  const restY = (BOSS_H * Math.sin(e) + BOSS_T * Math.cos(e)) / 2 + 0.5;
  m.rotation.x = -e;
  m.geometry = boss.geo[march.frame];

  if (boss.dying > 0) {
    // Agonie : une chaîne d'explosions, puis il vole en éclats
    boss.dying -= dt; boss.boom -= dt;
    m.position.x = boss.x + rand(-0.25, 0.25);
    boss.mat.color.set(Math.floor(state.time * 16) % 2 ? C.white : C.red);
    if (boss.boom <= 0) {
      boss.boom = 0.16;
      tmpV.set(boss.x + rand(-BOSS_HW, BOSS_HW), rand(0.5, 3), boss.z + rand(-0.5, 0.5));
      burst(tmpV, Math.random() < 0.5 ? C.yellow : C.orange, 12, 11);
      shockwave(tmpV.x, tmpV.z, C.yellow);
      state.shake = 0.6;
      sound.explosion();
    }
    if (boss.dying <= 0) {
      tmpV.set(boss.x, 1.5, boss.z);
      for (let i = 0; i < 6; i++) burst(tmpV, [C.cyan, C.red, C.white, C.yellow][i % 4], 26, 16);
      shockwave(boss.x, boss.z, C.white);
      boss.active = m.visible = false;
      ui.boss.hidden = true;
      state.shake = 1; state.timeScale = 0.2;
      addScore(2000);
      levelCleared();
    }
    return;
  }

  const rage = boss.phase === 2;
  const live = balls.some((b) => !b.stuck);
  if (live) boss.t += dt * (rage ? 1.5 : 1);
  boss.x = Math.sin(boss.t * 0.8) * (WALL_X - BOSS_HW - 0.6);
  boss.z = -10 + Math.sin(boss.t * 0.55) * 1.2;
  m.position.x = boss.x; m.position.z = boss.z;
  m.position.y += (restY + Math.sin(state.time * 2) * 0.15 - m.position.y) * (1 - Math.exp(-dt * 4));

  boss.flash -= dt;
  boss.mat.color.set(boss.flash > 0 ? C.white : rage ? C.red : boss.color);

  if (!live) return;
  boss.shot -= dt;
  if (boss.shot <= 0) {
    boss.shot = rage ? 1.5 : 2.4;
    const aim = clamp((paddleState.x - boss.x) / ((paddleState.z - boss.z) / 11), -6, 6);   // vise la raquette
    for (const spread of rage ? [-3, 0, 3] : [0]) bossShot(aim + spread);
    sound.alienShot();
  }
  boss.spawn -= dt;
  if (boss.spawn <= 0) {
    boss.spawn = rage ? 4.5 : 6;
    const free = [];
    for (const r of [4, 5]) for (let c = 0; c < COLS; c++) if (!cells[r]?.[c]?.bricks.length) free.push([r, c]);
    if (free.length > COLS * 2 - 6) {
      for (let i = 0; i < 3 && free.length; i++) spawnMinion(...free.splice(Math.floor(Math.random() * free.length), 1)[0]);
      sound.saucer();
    }
  }
}

function updateRings(dt) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.t += dt;
    const k = r.t / 0.5;
    r.mesh.scale.setScalar(1 + Math.floor(k * 8) * 1.1);            // grandit par crans
    r.mesh.material.opacity = 0.8 * (1 - k);
    if (k >= 1) { scene.remove(r.mesh); rings.splice(i, 1); }
  }
}

// ---- déroulé ------------------------------------------------------------------

function startGame() {
  sound.init();
  sound.start();
  document.body.classList.remove('menu');
  state.score = 0; state.lives = 3;
  state.kills = state.gifts = 0;
  state.mode = 'play';
  loadLevel(state.startLevel);
  serve();
  stageIntro();
}

function stageIntro() {
  if (levelDef().boss) { message('<em>WARNING</em>', levelDef().name, 'CLICK OR SPACE TO LAUNCH'); sound.alarm(); }
  else message(`STAGE <em>${pad(state.level + 1, 2)}</em>`, levelDef().name, 'CLICK OR SPACE TO LAUNCH');
  // le titre s'efface pour laisser voir les briques
  after(2.2, () => { if (state.mode === 'play' && balls.some((b) => b.stuck)) message('', '', 'CLICK OR SPACE TO LAUNCH'); });
}

// Le vaisseau percute un alien (ou le boss) : il explose, et c'est une vie de moins
function crashCheck() {
  if (state.mode !== 'play' || state.down || paddleState.safe > 0) return;
  const hw = paddleState.width / 2, hd = 0.45, ox = brickGroup.position.x;
  let hit = boss.active && !boss.dying && Math.abs(paddleState.x - boss.x) < hw + BOSS_HW && Math.abs(paddleState.z - boss.z) < hd + BOSS_HD;
  for (const row of cells) for (const cell of row) {
    if (hit) break;
    if (!cell || !cell.bricks.length) continue;
    hit = Math.abs(paddleState.x - ox - cell.x) < hw + BRICK_W / 2 && Math.abs(paddleState.z - cell.z) < hd + BRICK_D / 2;
  }
  if (!hit) return;
  tmpV.set(paddleState.x, 0.4, paddleState.z);
  burst(tmpV, C.white, 26, 13); burst(tmpV, C.red, 18, 9); burst(tmpV, C.orange, 18, 11);
  shockwave(paddleState.x, paddleState.z, C.red);
  sound.explosion();
  for (const b of balls) scene.remove(b.mesh);
  balls.length = 0;
  for (const b of bolts) scene.remove(b);
  bolts.length = 0;
  loseLife();
  paddleState.wrecked = state.mode === 'play';
  // retour à la base, le pointeur ne reprend la main en hauteur qu'au prochain mouvement
  paddleState.z = paddleState.targetZ = PADDLE_Z;
  paddleState.mouseNdcY = null;
}

function loseLife() {
  state.down = true;
  state.lives--;
  refreshHud();
  sound.lost();
  state.shake = 0.9;
  state.timeScale = 0.25;
  for (const k of Object.keys(effects)) effects[k] = 0;
  for (const m of shots) scene.remove(m);
  shots.length = 0;
  clearCapsules();
  if (state.lives <= 0) {
    state.mode = 'over';
    document.body.classList.add('menu');
    after(0.6, () => sound.gameOver());
    after(3, () => {});                       // la musique reste coupée le temps du jingle
    message('GAME<br><em>OVER</em>', `SCORE ${pad(state.score, 6)}`, 'CLICK TO RETRY');
    cam.elevTarget = 24;
  } else {
    state.speedRamp = 0;
    after(0.7, () => { serve(); message('', '', 'CLICK OR SPACE TO LAUNCH'); });
  }
}

function levelCleared() {
  state.mode = 'clear';
  sound.clear();
  const bonus = 500 + state.lives * 100;
  addScore(bonus);
  state.timeScale = 0.2;
  for (const b of balls) { burst(b.mesh.position, C.white, 12, 9); scene.remove(b.mesh); }
  for (const b of bolts) scene.remove(b);
  for (const m of shots) scene.remove(m);
  clearCapsules();
  saucer.active = saucer.mesh.visible = false;
  balls.length = bolts.length = shots.length = 0;
  for (const k of Object.keys(effects)) effects[k] = 0;
  message('STAGE<br><em>CLEAR!</em>', `BONUS ${bonus}`, '', false);
  after(1.5, () => {
    loadLevel(state.level + 1);
    state.mode = 'play';
    serve();
    stageIntro();
  });
}

// Changer de niveau : flèches du panneau STAGE, ou touches N (suivant) et B (précédent)
function changeLevel(delta) {
  const n = (state.level % LEVELS.length + delta + LEVELS.length) % LEVELS.length;
  if (state.paused) togglePause(false);
  state.startLevel = n;      // le niveau choisi à la main reste celui d'où l'on repart après un game over
  if (state.mode === 'title' || state.mode === 'over') {
    // au menu, on l'aperçoit derrière le titre
    loadLevel(n);
    cam.elevTarget = 22;
    ui.boss.hidden = true;
  } else {
    loadLevel(n);
    state.mode = 'play';
    serve();
    stageIntro();
  }
  sound.wall();
}
for (const [id, delta] of [['prev', -1], ['next', 1]]) {
  $(id).addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); changeLevel(delta); });
}

function action() {
  if (state.paused) { togglePause(); return; }
  if (state.mode === 'title' || state.mode === 'over') { startGame(); return; }
  if (state.mode === 'play') { sound.init(); launchBalls(); }
}

function togglePause(force) {
  if (state.mode !== 'play') return;
  state.paused = force ?? !state.paused;
  document.body.classList.toggle('paused', state.paused);
  if (state.paused) { sound.suspend(); message('PAUSE', '', 'CLICK OR SPACE TO RESUME'); }
  else { sound.resume(); message('', '', balls.some((b) => b.stuck) ? 'CLICK OR SPACE TO LAUNCH' : ''); }
}

// ---- entrées -------------------------------------------------------------------

const keys = {};
addEventListener('pointermove', (e) => { paddleState.mouseNdc = (e.clientX / innerWidth) * 2 - 1; paddleState.mouseNdcY = 1 - (e.clientY / innerHeight) * 2; });
addEventListener('pointerdown', (e) => {
  paddleState.mouseNdc = (e.clientX / innerWidth) * 2 - 1;
  action();
});
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); document.activeElement?.blur?.(); if (!e.repeat) action(); }
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyN') changeLevel(1);
  if (e.code === 'KeyB') changeLevel(-1);
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) togglePause(true); });

// ---- caméra --------------------------------------------------------------------

const camTarget = new THREE.Vector3(0, 0, -0.5);
const FIT_POINTS = [];
for (const x of [-WALL_X - 1, WALL_X + 1]) {
  FIT_POINTS.push(new THREE.Vector3(x, 0, DEATH_Z - 0.2), new THREE.Vector3(x, 0, Z_WALL - 0.8), new THREE.Vector3(x, 3, Z_WALL - 0.8), new THREE.Vector3(x, 3, -5));
}

function placeCamera(elevDeg, yawDeg, dist) {
  const e = THREE.MathUtils.degToRad(elevDeg), y = THREE.MathUtils.degToRad(yawDeg);
  camera.position.set(
    camTarget.x + dist * Math.sin(y) * Math.cos(e),
    camTarget.y + dist * Math.sin(e),
    camTarget.z + dist * Math.cos(y) * Math.cos(e),
  );
  camera.lookAt(camTarget);
  camera.updateMatrixWorld();
}

// Plus petite distance à laquelle tout le terrain tient à l'écran pour cet angle
function fitDistance(elev, yaw) {
  let lo = 6, hi = 400;
  camera.clearViewOffset();
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    placeCamera(elev, yaw, mid);
    const ok = FIT_POINTS.every((p) => {
      tmpV.copy(p).project(camera);
      return Math.abs(tmpV.x) <= 0.96 && tmpV.y >= -0.94 && tmpV.y <= 0.7 && tmpV.z < 1;
    });
    if (ok) hi = mid; else lo = mid;
  }
  // on descend l'image pour coller le bord proche du terrain en bas de l'écran
  placeCamera(elev, yaw, hi);
  let yMin = 1;
  for (const p of FIT_POINTS) yMin = Math.min(yMin, tmpV.copy(p).project(camera).y);
  cam.shift = Math.max(0, yMin + 0.78);   // on garde une bande libre en bas pour les panneaux
  return hi;
}

// Compte à rebours du malus SPIN : 3, 2, 1, puis la piste tourne
const SPIN_TURN = 1.6;
const SPIN_AXIS = new THREE.Vector3(0, 0, 1);
let countdownShown = 0;
function updateCountdown() {
  if (countdownShown) {
    // posé au centre de la partie libre de la grille, entre les aliens et le vaisseau
    tmpV.set(0, 0, 3.5).project(camera);
    ui.count.style.left = `${((tmpV.x + 1) / 2) * innerWidth}px`;
    ui.count.style.top = `${((1 - tmpV.y) / 2) * innerHeight}px`;
  }
  const n = effects.spin > SPIN_TURN ? Math.ceil(effects.spin - SPIN_TURN) : 0;
  if (n === countdownShown) return;
  if (n > 0) sound.riff([12], { wave: 'p50', hold: 0.5 });
  else if (effects.spin > 0) sound.warp();
  countdownShown = n;
  ui.count.textContent = n || '';
  ui.count.classList.remove('pop');
  void ui.count.offsetWidth;
  ui.count.classList.add('pop');
}

function updateCamera(dt) {
  const warp = effects.warp > 0 ? state.warp : null;
  cam.elev += ((warp === 'LOW' ? 7 : cam.elevTarget) - cam.elev) * (1 - Math.exp(-dt * (warp ? 3 : 1.6)));
  const key = `${cam.elev.toFixed(2)}|${camera.aspect.toFixed(3)}|${cam.sway}`;
  if (cam.fitFor !== key) {
    cam.dist = fitDistance(cam.elev, cam.sway); // cadré au pire du balancement
    cam.fitFor = key;
  }

  const menu = state.mode === 'title' || state.mode === 'over';
  let yawTarget = menu ? Math.sin(state.time * 0.25) * 35 : Math.sin(state.time * 0.45) * cam.sway;
  let rollTarget = 0;
  if (warp === 'FLIP') rollTarget = 180;                                  // tête en bas
  if (warp === 'TWIST') { yawTarget = Math.sin(state.time * 0.9) * 50; rollTarget = Math.sin(state.time * 1.3) * 16; }
  cam.yaw += (yawTarget - cam.yaw) * (1 - Math.exp(-dt * 2));
  cam.roll += (rollTarget - cam.roll) * (1 - Math.exp(-dt * 3.5));
  // Malus SPIN : la piste fait un tonneau complet, vite
  const spinning = effects.spin > 0 && effects.spin <= SPIN_TURN;      // après le compte à rebours
  const sk = spinning ? 1 - effects.spin / SPIN_TURN : 0;
  const spin = THREE.MathUtils.degToRad(-360 * sk * sk * (3 - 2 * sk));
  cam.zoom += ((menu ? 1.15 : warp ? 1.2 : spinning ? 1.3 : 1) - cam.zoom) * (1 - Math.exp(-dt * (spinning ? 8 : 3)));

  const roll = THREE.MathUtils.degToRad(cam.roll);
  camera.setViewOffset(innerWidth, innerHeight, 0, (-cam.shift / 2) * innerHeight * Math.max(0, Math.cos(roll)), innerWidth, innerHeight);
  placeCamera(cam.elev, cam.yaw, cam.dist * cam.zoom);
  if (spin) {
    // Tonneau : la piste tourne autour de son grand axe, on la voit passer par en dessous
    tmpV.copy(camera.position).sub(camTarget).applyAxisAngle(SPIN_AXIS, spin);
    camera.position.copy(camTarget).add(tmpV);
    camera.up.set(0, 1, 0).applyAxisAngle(SPIN_AXIS, spin);
    camera.lookAt(camTarget);
    camera.up.set(0, 1, 0);
  }
  camera.rotateZ(roll);
  camera.updateMatrixWorld();

  // Souris -> position de la raquette, quelle que soit la perspective
  if (paddleState.mouseNdc !== null) {
    const a = tmpV.set(-1, 0, paddleState.z).project(camera).x;
    const b = tmpV.set(1, 0, paddleState.z).project(camera).x;
    if (Math.abs(b - a) > 0.02) paddleState.target      /* vue de profil : on garde la position */ = -1 + (2 * (paddleState.mouseNdc - a)) / (b - a);
  }
  // ... et sa hauteur sur la piste suit le pointeur, dans une petite marge
  if (paddleState.mouseNdcY !== null) {
    const a = tmpV.set(paddleState.x, 0, PADDLE_Z_MIN).project(camera).y;
    const b = tmpV.set(paddleState.x, 0, PADDLE_Z_MAX).project(camera).y;
    if (Math.abs(b - a) > 0.03) paddleState.targetZ = PADDLE_Z_MIN + ((paddleState.mouseNdcY - a) / (b - a)) * (PADDLE_Z_MAX - PADDLE_Z_MIN);
  }

  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt * 2.2);
    const s = state.shake * state.shake * 0.9;
    camera.position.x += rand(-s, s); camera.position.y += rand(-s, s); camera.position.z += rand(-s, s);
  }
  sky.position.copy(camera.position);

  // Parallaxe de la planète : 96 % du déplacement de la caméra est annulé, comme pour un astre lointain
  const size = 170 * planet.scale.x;
  planet.position.set(camera.position.x * 0.96, camera.position.y * 0.96 - size * 0.12, -620);   // à cheval sur l'horizon, pour rester visible le plus souvent
  planet.lookAt(camera.position);
  const grow = 0.5 + 0.1 * Math.min(state.level, LEVELS.length - 1);      // on s'en approche à chaque niveau
  planet.scale.setScalar(planet.scale.x + (grow - planet.scale.x) * (1 - Math.exp(-dt * 0.9)));
}

function resize() {
  const w = innerWidth, h = innerHeight;
  const px = clamp(Math.round(h / 400), 2, 6);      // taille d'un pixel de jeu à l'écran
  const lw = Math.ceil(w / px), lh = Math.ceil(h / px);
  renderer.setSize(lw, lh, false);
  composer.setSize(lw, lh);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  cam.fitFor = null;
}
addEventListener('resize', resize);
resize();

// ---- boucle --------------------------------------------------------------------

function updatePaddle(dt) {
  const dir = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  if (dir) { paddleState.target = paddleState.x + dir * 26 * dt * 4; paddleState.mouseNdc = null; }
  const dirZ = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
  if (dirZ) { paddleState.targetZ = paddleState.z + dirZ * 12 * dt * 4; paddleState.mouseNdcY = null; }
  if (paddleState.stun > 0) { paddleState.stun -= dt; paddleState.target = paddleState.x; paddleState.targetZ = paddleState.z; }
  if (state.mode !== 'play') paddleState.targetZ = PADDLE_Z;
  paddleState.targetZ = clamp(paddleState.targetZ, PADDLE_Z_MIN, PADDLE_Z_MAX);
  // au pointeur, la hauteur suit en douceur (le vaisseau glisse vers le pointeur) ; au clavier, elle répond net
  const zRate = paddleState.mouseNdcY !== null ? 3.2 : 14;
  const dz = (paddleState.targetZ - paddleState.z) * (1 - Math.exp(-dt * zRate));
  paddleState.z += paddleState.mouseNdcY !== null ? clamp(dz, -9 * dt, 9 * dt) : dz;
  paddle.position.z = paddleState.z;
  paddleState.safe = Math.max(0, (paddleState.safe || 0) - dt);
  crashCheck();
  // détruit : invisible jusqu'à la remise en jeu, puis il clignote le temps d'être à l'abri
  if (state.mode !== 'play') paddleState.wrecked = false;
  paddle.visible = !paddleState.wrecked && !(state.mode === 'play' && paddleState.safe > 0 && Math.floor(state.time * 12) % 2);

  const wTarget = effects.wide > 0 ? PADDLE_W * 1.5 : effects.shrink > 0 ? PADDLE_W * 0.62 : PADDLE_W;
  paddleState.width += (wTarget - paddleState.width) * (1 - Math.exp(-dt * 10));
  const lim = WALL_X - paddleState.width / 2;
  paddleState.target = clamp(paddleState.target, -lim, lim);
  const prevX = paddleState.x;
  paddleState.x += (paddleState.target - paddleState.x) * (1 - Math.exp(-dt * 28));
  paddleState.x = clamp(paddleState.x, -lim, lim);
  // Le vaisseau s'incline dans les virages
  paddleState.vx += ((paddleState.x - prevX) / Math.max(dt, 1e-3) - paddleState.vx) * (1 - Math.exp(-dt * 12));
  paddle.rotation.z = clamp(-paddleState.vx * 0.018, -0.4, 0.4);

  paddle.position.x = paddleState.x;
  paddle.position.y += (0.25 - paddle.position.y) * (1 - Math.exp(-dt * 18));
  // Le museau sort (ou rentre) d'un cran tous les 70 ms
  paddleState.noseT -= dt;
  const noseGoal = effects.tri > 0 ? NOSE_STEPS.length : 0;
  if (paddleState.noseT <= 0 && paddleState.nose !== noseGoal) { paddleState.nose += Math.sign(noseGoal - paddleState.nose); paddleState.noseT = 0.07; }
  nose.forEach((m, i) => { m.visible = i < paddleState.nose; m.scale.x = NOSE_STEPS[i] * (paddleState.width - 1); });
  const ex = paddleState.width / 2 - 0.95;
  engines[0].position.set(-ex, 0, 0.6); engines[1].position.set(ex, 0, 0.6);
  // Flammes des réacteurs
  paddleState.flame -= dt;
  if (paddleState.flame <= 0 && paddleState.stun <= 0) {
    paddleState.flame = 0.03;
    for (const side of [-1, 1]) {
      tmpV.set(paddleState.x + side * ex + rand(-0.12, 0.12), 0.25, paddleState.z + 1);
      spawnParticle(tmpV, tmpV2.set(0, 0, rand(7, 11)), Math.random() < 0.5 ? C.yellow : C.orange, rand(0.16, 0.3), 0.22, 0);
    }
  }
  paddleBody.scale.x = paddleState.width - 0.5;
  paddleCaps[0].position.x = -paddleState.width / 2 + 0.25;
  paddleCaps[1].position.x = paddleState.width / 2 - 0.25;
  paddleCapMat.color.set(effects.laser > 0 ? C.yellow : effects.glue > 0 ? C.green : C.red);
  paddleBodyMat.color.set(paddleState.stun > 0 && Math.floor(state.time * 14) % 2 ? C.orange : C.white);
  shield.visible = effects.shield > 0 && (effects.shield > 3 || Math.floor(state.time * 8) % 2 === 0);
}

function updateColors(dt) {
  const k = 1 - Math.exp(-dt * 2);
  skyMat.uniforms.top.value.lerp(colorTargets.top, k);
  skyMat.uniforms.hor.value.lerp(colorTargets.hor, k);
  gridMat.color.lerp(colorTargets.f1, k);
  railMat.color.lerp(colorTargets.accent, k);
}

let lastFrame = performance.now();
function frame() {
  requestAnimationFrame(frame);
  const nowMs = performance.now();
  const raw = Math.min((nowMs - lastFrame) / 1000, 0.05);
  lastFrame = nowMs;
  if (state.paused) { composer.render(); return; }

  state.timeScale += (1 - state.timeScale) * (1 - Math.exp(-raw * 3));
  const dt = raw * state.timeScale;
  state.time += raw;

  for (let i = timers.length - 1; i >= 0; i--) {
    timers[i].t -= dt;
    if (timers[i].t <= 0) { const { fn } = timers[i]; timers.splice(i, 1); fn(); }
  }

  updateCamera(raw);
  updateColors(raw);
  updatePaddle(raw);
  updateBricks(dt);

  if (state.mode === 'play') {
    if (balls.some((b) => !b.stuck)) state.speedRamp = Math.min(6, state.speedRamp + dt * 0.12);
    for (const k of Object.keys(effects)) if (effects[k] > 0) effects[k] = Math.max(0, effects[k] - dt);
    updateBalls(dt);
    if (state.mode === 'play') updateCapsules(dt);
    if (state.mode === 'play') updateLasers(dt);
    if (state.mode === 'play') { updateShots(dt); updateSaucer(dt); }
    if (state.mode === 'play') updateBoss(dt);
    sound.intensity = Math.min(1, 0.7 + state.combo / 24);
  } else {
    // silence pendant les jingles, puis une version dépouillée du morceau au menu
    sound.intensity = state.mode === 'clear' || (state.mode === 'over' && timers.length) ? 0 : 0.3;
  }
  refreshEffects();
  updateCountdown();
  updateParticles(dt);
  updateRings(dt);

  // Saut en hyperespace entre deux niveaux : les étoiles s'emballent
  state.starSpeed += ((state.mode === 'clear' ? 16 : 1) - state.starSpeed) * (1 - Math.exp(-raw * 2.5));
  state.starScroll += raw * state.starSpeed;
  starMat.uniforms.scroll.value = state.starScroll;
  updateWalls(raw);
  updateWave();
  composer.render();
}

// ---- démarrage -----------------------------------------------------------------

document.body.classList.add('menu');
loadLevel(0);
cam.elevTarget = cam.elev = 22;
refreshHud();
message('<strong>404</strong><em>BREAKER</em><small>PAGE NOT FOUND · LOST IN SPACE</small>', 'PRESS START', 'CLICK · SPACE · ENTER<br>MOUSE · TOUCH · ARROWS<br>P PAUSE · M SOUND · N / B CHANGE STAGE', false);
frame();

if (__DEV__) {
  // Outils de test, en développement seulement : __game.goto(n) saute au niveau n, __game.give('laser') donne un bonus
  window.__game = {
    state, effects, balls, cells, cam, sound, paddleState, march, saucer, boss,
    goto(n) { if (state.mode !== 'play') startGame(); loadLevel(n - 1); state.mode = 'play'; serve(); stageIntro(); },
    give: applyPowerup,
  };
}
