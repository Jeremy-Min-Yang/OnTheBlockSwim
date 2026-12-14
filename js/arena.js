/* Arena: grandstands, hall walls and ceiling lights, the scoreboard, the animated crowd and scene lighting. */

/* ---------------- grandstands ---------------- */

const concrete = mat('#252f3b', { roughness: 0.92 });
const seatMat = mat('#1b4e8a', { roughness: 0.6 });
const bannerTex = canvasTex(1024, 64, (g, w, h) => {
  g.fillStyle = '#0c2f55';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd400';
  g.fillRect(0, h - 8, w, 8);
  g.fillStyle = '#fff';
  g.font = '700 40px "Barlow Condensed",sans-serif';
  g.textBaseline = 'middle';
  for (let x = 20; x < w; x += 512) g.fillText('Aquatics championships 2026', x, h / 2 - 3);
});
bannerTex.wrapS = THREE.RepeatWrapping;

const seats = []; // [x, y, z, rotationY] of every occupied seat; spectators are placed on these
const ROWS = 18;

// side stands (left and right of the pool)
for (const sg of [-1, 1]) {
  for (let r = 0; r < ROWS; r++) {
    const x = sg * (18.6 + r * 0.85), top = DECK + 1.4 + r * 0.5;
    box(0.85, top, 66, concrete, x, top / 2, -24);
    box(0.5, 0.1, 66, seatMat, x + sg * 0.12, top + 0.05, -24);
    for (let z = -56.5; z < 8.5; z += 0.6) {
      if (Math.random() < 0.9) seats.push([x + sg * 0.12, top, z + rand(-0.05, 0.05), PI / 2]);
    }
  }
  const bt = bannerTex.clone();
  bt.needsUpdate = true;
  bt.repeat.set(8, 1);
  box(0.12, 1.3, 66, mat(0xffffff, { map: bt, roughness: 0.6 }), sg * 18.12, DECK + 0.65, -24);
}

// end stand (far end, under the scoreboard)
for (let r = 0; r < 16; r++) {
  const z = -57.6 - r * 0.85, top = DECK + 1.4 + r * 0.5;
  box(37.2, top, 0.85, concrete, 0, top / 2, z);
  box(37.2, 0.1, 0.5, seatMat, 0, top + 0.05, z - 0.12);
  for (let x = -18; x < 18; x += 0.6) {
    if (Math.random() < 0.9) seats.push([x + rand(-0.05, 0.05), top, z - 0.12, 0]);
  }
}
{
  const bt = bannerTex.clone();
  bt.needsUpdate = true;
  bt.repeat.set(4.5, 1);
  box(37, 1.3, 0.12, mat(0xffffff, { map: bt }), 0, DECK + 0.65, -57.1);
}

/* ---------------- hall: walls, ceiling, light panels, hanging flags ---------------- */

const wallMat = mat('#0c1f33', { roughness: 0.9 });
box(0.5, 26, 100, wallMat, -35.6, 13, -30);
box(0.5, 26, 100, wallMat, 35.6, 13, -30);
box(72, 26, 0.5, wallMat, 0, 13, -75);
box(72, 26, 0.5, wallMat, 0, 13, 16);
box(72, 0.5, 92, mat('#0a1724', { roughness: 1 }), 0, 25, -30);
{
  const lights = [];
  for (let z = -70; z <= 12; z += 7) for (const x of [-24, -12, 0, 12, 24]) lights.push([x, z]);
  const lm = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.8, 0.2, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.35, 2.2) }),
    lights.length
  );
  const o = new THREE.Object3D();
  lights.forEach(([x, z], i) => {
    o.position.set(x, 23.6, z);
    o.updateMatrix();
    lm.setMatrixAt(i, o.matrix);
  });
  scene.add(lm);

  const truss = mat('#3a4552', { metalness: 0.5, roughness: 0.5 });
  for (let z = -70; z <= 12; z += 7) box(70, 0.35, 0.35, truss, 0, 23.95, z);

  const bc = ['#e3262b', '#ffd400', '#1e5fd2', '#ffffff', '#1fae4b', '#ff7a1a'];
  for (const sg of [-1, 1]) {
    for (let z = -66; z <= 8; z += 8) {
      box(0.08, 7, 2.2, mat(pick(bc), { roughness: 0.8, side: THREE.DoubleSide }), sg * 35.2, 17, z);
    }
  }
}

/* ---------------- scoreboard ----------------
   A canvas texture on the far wall, redrawn by drawBoard(): start list before the race, results after. */

const boardC = document.createElement('canvas');
boardC.width = 1024;
boardC.height = 456;
const bctx = boardC.getContext('2d');
const boardTex = new THREE.CanvasTexture(boardC);
boardTex.encoding = THREE.sRGBEncoding;
boardTex.anisotropy = 8;
box(19, 9, 0.6, mat('#111418', { metalness: 0.4, roughness: 0.5 }), 0, 14, -74.5);
{
  const s = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 8),
    new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false })
  );
  s.position.set(0, 14, -74.18);
  scene.add(s);
}

// NAMES[lane]; "You" sits in your lane
const NAMES = ['', 'K. Moreno', 'T. Okafor', 'L. Berg', 'You', 'D. Tanaka', 'A. Rossi', 'J. Kovac', 'M. Silva'];
if (ME !== 4) {
  NAMES[4] = NAMES[ME];
  NAMES[ME] = 'You';
}

// res: null for the start list, or {rt, blk, pos} each keyed by lane
function drawBoard(res) {
  const g = bctx, W = 1024, H = 456, F = '"Barlow Condensed",sans-serif';
  g.fillStyle = '#02050a';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#0c2f55';
  g.fillRect(0, 0, W, 76);

  // title bar
  g.textBaseline = 'middle';
  g.font = '700 46px ' + F;
  g.fillStyle = '#ffd400';
  g.textAlign = 'left';
  g.fillText('50 m freestyle · final', 26, 39);
  g.textAlign = 'right';
  g.fillStyle = '#fff';
  g.fillText(res ? 'Start' : 'Start list', W - 26, 39);

  // column headers
  g.font = '600 26px ' + F;
  g.fillStyle = '#7fa6c8';
  g.textAlign = 'left';
  g.fillText('Lane', 34, 100);
  g.fillText('Name', 130, 100);
  g.textAlign = 'right';
  g.fillText('React', 690, 100);
  g.fillText('Block', 850, 100);
  g.fillText('Pos', 980, 100);

  for (let l = 1; l <= 8; l++) {
    const y = 136 + (l - 1) * 40, you = l === ME;
    if (you) {
      g.fillStyle = 'rgba(255,212,0,.16)';
      g.fillRect(14, y - 19, W - 28, 38);
    }
    g.fillStyle = you ? '#ffd400' : '#fff';
    g.font = '700 34px ' + F;
    g.textAlign = 'left';
    g.fillText(String(l), 48, y);
    g.fillText(NAMES[l], 130, y);

    if (res) {
      g.textAlign = 'right';
      const r = res.rt[l], b = res.blk[l];
      g.fillStyle = you ? '#ffd400' : '#a9c3d6';
      if (typeof r === 'number') g.fillText(r.toFixed(3), 690, y);
      g.fillStyle = b === 'DSQ' ? '#ff4a3d' : you ? '#ffd400' : '#fff';
      g.fillText(typeof b === 'number' ? b.toFixed(2) : b || '', 850, y);
      if (res.pos[l]) {
        g.fillStyle = you ? '#ffd400' : '#fff';
        g.fillText(String(res.pos[l]), 980, y);
      }
    }
  }
  boardTex.needsUpdate = true;
}
drawBoard(null);

/* ---------------- spectators ----------------
   Two instanced meshes (bodies, heads), one instance per seat. They sway, and jump when excitement > 0.85. */

const NS = seats.length;
const bodyIM = new THREE.InstancedMesh(
  tubeGeo(0.5, (t) => [lerp(0.16, 0.21, t * t), lerp(0.125, 0.11, t)], { seg: 14, len: 5, cap: 4, capK: 0.55, sq: 2.4 }),
  mat(0xffffff, { roughness: 0.85 }),
  NS
);
const headIM = new THREE.InstancedMesh(
  new THREE.SphereGeometry(1, 14, 12).scale(0.095, 0.118, 0.105),
  mat(0xffffff, { roughness: 0.7 }),
  NS
);
const sPh = new Float32Array(NS), sAmp = new Float32Array(NS); // per-spectator phase and bounce amount
{
  const shirts = ['#e63946', '#f1faee', '#1d3557', '#ffb703', '#219ebc', '#2a9d8f', '#fb8500',
    '#8338ec', '#ffffff', '#222831', '#ef476f', '#06d6a0', '#3a86ff', '#d62828'];
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#5c3a21', '#d4a373'];
  const c = new THREE.Color();
  for (let i = 0; i < NS; i++) {
    const s = seats[i];
    sPh[i] = Math.random() * 6.28;
    sAmp[i] = rand(0.5, 1.3);
    // a third of the crowd wears the colour of their block of seats, so fan groups show
    const zone = Math.floor((s[2] + 60) / 9) + Math.floor(s[0] / 9);
    c.set(Math.random() < 0.35 ? shirts[(zone * 7 + 3) % shirts.length] : pick(shirts)).convertSRGBToLinear();
    bodyIM.setColorAt(i, c);
    c.set(pick(skins)).convertSRGBToLinear();
    headIM.setColorAt(i, c);
  }
  scene.add(bodyIM, headIM);
}

const so = new THREE.Object3D();
// ex = crowd excitement (0 quiet .. ~1.35 roaring)
function updateCrowd(t, ex) {
  const jump = clamp(ex - 0.85, 0, 1);
  for (let i = 0; i < NS; i++) {
    const s = seats[i];
    const up = 0.03 * ex * Math.sin(t * 2.2 + sPh[i])
      + jump * (0.22 + 0.16 * Math.max(0, Math.sin(t * 8 * sAmp[i] + sPh[i]))) * sAmp[i];
    so.position.set(s[0], s[1] + up, s[2]);
    so.rotation.set(0, s[3], 0);
    so.updateMatrix();
    bodyIM.setMatrixAt(i, so.matrix);
    so.position.y += 0.7;
    so.updateMatrix();
    headIM.setMatrixAt(i, so.matrix);
  }
  bodyIM.instanceMatrix.needsUpdate = true;
  headIM.instanceMatrix.needsUpdate = true;
}
updateCrowd(0, 0);

/* ---------------- lighting ---------------- */

scene.add(new THREE.HemisphereLight(0xe6f2ff, 0x16465f, 0.95));
const sun = new THREE.DirectionalLight(0xffffff, 0.85);
sun.position.set(6, 24, -8);
scene.add(sun);
scene.add(new THREE.AmbientLight(0x8fb4d0, 0.18));
