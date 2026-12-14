/* Effects: point-sprite particles. Camera flashes in the stands, entry splashes, underwater bubbles. */

// soft round dot used by every particle system
const dotTex = canvasTex(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.4, 'rgba(255,255,255,.6)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
});

/* ---------------- camera flashes in the stands ---------------- */

const FN = 90;
const fPos = new Float32Array(FN * 3), fCol = new Float32Array(FN * 3), fT = new Float32Array(FN);
for (let i = 0; i < FN; i++) {
  const s = pick(seats);
  fPos.set([s[0], s[1] + 0.9, s[2]], i * 3);
}
const fGeo = new THREE.BufferGeometry();
fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
fGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
const flashPts = new THREE.Points(
  fGeo,
  new THREE.PointsMaterial({
    size: 0.9, map: dotTex, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
);
flashPts.frustumCulled = false;
scene.add(flashPts);

// rate = flashes per second per camera
function updateFlashes(dt, rate) {
  for (let i = 0; i < FN; i++) {
    if (fT[i] <= 0 && Math.random() < rate * dt) fT[i] = 0.09;
    fT[i] -= dt;
    const v = fT[i] > 0 ? 2.5 : 0;
    fCol[i * 3] = fCol[i * 3 + 1] = fCol[i * 3 + 2] = v;
  }
  fGeo.attributes.color.needsUpdate = true;
}

/* ---------------- splash droplets ----------------
   Ring buffer of PN droplets; a droplet parked at y=-60 is inactive. */

const PN = 1000;
const pPos = new Float32Array(PN * 3).fill(-60), pVel = new Float32Array(PN * 3);
let pIdx = 0;
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
const splashPts = new THREE.Points(
  pGeo,
  new THREE.PointsMaterial({ size: 0.12, map: dotTex, color: 0xeaf8ff, transparent: true, opacity: 0.95, depthWrite: false })
);
splashPts.frustumCulled = false;
scene.add(splashPts);

function splashAt(x, z, n = 140, power = 1) {
  for (let k = 0; k < n; k++) {
    const i = (pIdx++ % PN) * 3;
    pPos[i] = x + rand(-0.35, 0.35);
    pPos[i + 1] = 0.02;
    pPos[i + 2] = z + rand(-0.5, 0.5);
    pVel[i] = rand(-1.3, 1.3) * power;
    pVel[i + 1] = rand(1.2, 4.6) * power;
    pVel[i + 2] = rand(-2, 1) * power;
  }
}

function updateSplash(dt) {
  for (let i = 0; i < PN * 3; i += 3) {
    if (pPos[i + 1] < -50) continue;
    pVel[i + 1] -= 9.8 * dt;
    pPos[i] += pVel[i] * dt;
    pPos[i + 1] += pVel[i + 1] * dt;
    pPos[i + 2] += pVel[i + 2] * dt;
    if (pPos[i + 1] < 0 && pVel[i + 1] < 0) pPos[i + 1] = -60; // back in the water
  }
  pGeo.attributes.position.needsUpdate = true;
}

/* ---------------- bubbles around the camera when underwater ---------------- */

const BN = 180;
const bPos = new Float32Array(BN * 3), bSpd = new Float32Array(BN);
const bGeo = new THREE.BufferGeometry();
bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
const bubbles = new THREE.Points(
  bGeo,
  new THREE.PointsMaterial({ size: 0.035, map: dotTex, color: 0xdff8ff, transparent: true, opacity: 0.8, depthWrite: false })
);
bubbles.frustumCulled = false;
bubbles.visible = false;
scene.add(bubbles);

// anywhere: spread through the whole water column, otherwise start below the camera
function seedBubble(i, anywhere) {
  const c = camera.position;
  bPos[i * 3] = c.x + rand(-1, 1);
  bPos[i * 3 + 1] = anywhere ? rand(c.y - 1.2, -0.05) : c.y - rand(0.4, 1.4);
  bPos[i * 3 + 2] = c.z + rand(-3, 0.6);
  bSpd[i] = rand(0.25, 0.9);
}

function updateBubbles(dt) {
  for (let i = 0; i < BN; i++) {
    bPos[i * 3 + 1] += bSpd[i] * dt;
    bPos[i * 3] += Math.sin(bPos[i * 3 + 1] * 9 + i) * 0.002;
    if (bPos[i * 3 + 1] > -0.03 || bPos[i * 3 + 2] > camera.position.z + 1) seedBubble(i, false);
  }
  bGeo.attributes.position.needsUpdate = true;
}
