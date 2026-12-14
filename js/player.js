/* Player: your own body seen from the eyes (built-in arms until the model loads, then the rigged model),
   the camera rig and dive path, and loading of swimmer.json. */

/* ---------------- built-in POV arms (until the model loads) ---------------- */

const skinM = wetSkin('#c08560');
const nailM = new THREE.MeshPhysicalMaterial({ color: lin('#e0b2a2'), roughness: 0.22, clearcoat: 0.9 });
const pov = { arms: [] };
const UA_H = 0.3, FA_H = 0.26; // upper / fore arm lengths
const upperGeo = tubeGeo(
  UA_H,
  (t) => [lerp(0.054, 0.041, t) + 0.011 * bump(t, 0.42, 0.24), lerp(0.05, 0.039, t) + 0.013 * bump(t, 0.45, 0.22)],
  { seg: 48, len: 32, cap: 12, capK: 0.8 }
);
const foreGeo = tubeGeo(
  FA_H,
  (t) => [lerp(0.045, 0.03, t) + 0.009 * bump(t, 0.18, 0.2), lerp(0.041, 0.021, t) + 0.007 * bump(t, 0.2, 0.2)],
  { seg: 48, len: 32, cap: 12, capK: 0.7 }
);

// one finger bone of length L and radius r, pointing along +z
function phalanx(L, r, tip) {
  return tubeGeo(
    L,
    (t) => [r * (1 - 0.1 * t) * (1 + 0.12 * bump(t, 0, 0.18)), r * 0.86 * (1 - 0.12 * t) * (1 + 0.1 * bump(t, 0, 0.18))],
    { seg: 20, len: 8, cap: 8, capK: tip ? 1 : 0.6 }
  ).rotateX(PI / 2);
}

// hand space: +z along the fingers, +y back of the hand, thumb on +x*side
function makeHand(side) {
  const hand = new THREE.Group();
  hand.add(new THREE.Mesh(
    tubeGeo(0.094, (t) => [lerp(0.033, 0.046, ease(t)), lerp(0.018, 0.0145, t)], { seg: 40, len: 18, cap: 9, capK: 0.55, sq: 3.2 })
      .rotateX(PI / 2),
    skinM
  ));
  const th = new THREE.Mesh(hiSph, skinM); // thumb pad
  th.scale.set(0.017, 0.013, 0.032);
  th.position.set(0.024 * side, -0.007, 0.035);
  hand.add(th);

  // four fingers, three joints each
  const fingers = [];
  const xs = [0.031, 0.0105, -0.0105, -0.031];
  const rs = [0.0094, 0.0098, 0.0091, 0.0081];
  const ls = [[0.042, 0.026, 0.021], [0.047, 0.029, 0.023], [0.044, 0.027, 0.022], [0.034, 0.021, 0.018]];
  for (let f = 0; f < 4; f++) {
    const kn = new THREE.Mesh(hiSph, skinM); // knuckle
    kn.scale.set(rs[f] * 1.05, rs[f] * 0.8, rs[f] * 1.1);
    kn.position.set(xs[f] * side, 0.006, 0.088);
    hand.add(kn);
    let p = new THREE.Group();
    p.position.set(xs[f] * side, 0, 0.088);
    p.rotation.y = xs[f] * side * 3;
    hand.add(p);
    const js = [];
    for (let k = 0; k < 3; k++) {
      const j = new THREE.Group();
      if (k) j.position.z = ls[f][k - 1];
      p.add(j);
      const r = rs[f] * (1 - k * 0.09);
      j.add(new THREE.Mesh(phalanx(ls[f][k] + r * 0.4, r, k === 2), skinM));
      if (k === 2) {
        const n = new THREE.Mesh(hiSph, nailM);
        n.scale.set(r * 0.72, r * 0.22, ls[f][k] * 0.36);
        n.position.set(0, r * 0.72, ls[f][k] * 0.55);
        j.add(n);
      }
      js.push(j);
      p = j;
    }
    fingers.push(js);
  }

  // thumb, two joints
  const tb = new THREE.Group();
  tb.position.set(0.032 * side, -0.008, 0.02);
  tb.rotation.set(0.2, 0.45 * side, 0);
  hand.add(tb);
  const tjs = [], tl = [0.038, 0.03];
  let p = tb;
  for (let k = 0; k < 2; k++) {
    const j = new THREE.Group();
    if (k) j.position.z = tl[0];
    p.add(j);
    const r = 0.012 * (1 - k * 0.1);
    j.add(new THREE.Mesh(phalanx(tl[k] + r * 0.4, r, k === 1), skinM));
    if (k === 1) {
      const n = new THREE.Mesh(hiSph, nailM);
      n.scale.set(r * 0.7, r * 0.22, tl[k] * 0.38);
      n.position.set(0, r * 0.72, tl[k] * 0.55);
      j.add(n);
    }
    tjs.push(j);
    p = j;
  }
  return { hand, fingers, thumb: tjs };
}

for (const side of [1, -1]) { // 1 = right arm
  const upper = new THREE.Mesh(upperGeo, skinM), fore = new THREE.Mesh(foreGeo, skinM), elbow = new THREE.Mesh(hiSph, skinM);
  const h = makeHand(side);
  scene.add(upper, fore, elbow, h.hand);
  pov.arms.push(Object.assign({ side, upper, fore, elbow }, h));
}

function setPovVisible(v) {
  for (const a of pov.arms) for (const m of [a.upper, a.fore, a.elbow, a.hand]) m.visible = v;
}
setPovVisible(false);

const tv1 = V(0, 0, 0), tv2 = V(0, 0, 0), tv3 = V(0, 0, 0), camUp = V(0, 0, 0), camRight = V(0, 0, 0), hx = V(0, 0, 0);
const mB = new THREE.Matrix4(), qD = new THREE.Quaternion();
// hand orientation when gripping the block's front edge
const qGrip = (() => {
  const f = V(0, -0.25, -1).normalize(), b = V(0, 1, -0.25).normalize(), x = V(0, 0, 0).crossVectors(b, f).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, b, f));
})();

// gripP: 0 hanging .. 1 gripping the block. diveArm: 0 .. 1 arms into streamline
function updatePov(gripP, diveArm) {
  const show = !me.m && (gripP > 0.01 || diveArm > 0);
  setPovVisible(show);
  if (!show) return;
  camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  for (const a of pov.arms) {
    const s = a.side;
    // shoulder, and the wrist blended between hanging, gripping and streamline
    const sh = camera.localToWorld(tv1.set(s * 0.2, -0.4, 0.06));
    const hang = camera.localToWorld(V(s * 0.28, -0.95, 0.2));
    const grip = V(MX + s * 0.2, 0.8, 0.1);
    const strm = camera.localToWorld(V(s * 0.035, -0.13 + (s > 0 ? 0.012 : 0), -0.78));
    const w = hang.lerp(grip, ease(gripP)).lerp(strm, diveArm);
    const el = sh.clone().lerp(w, 0.5).addScaledVector(camRight, s * 0.07).addScaledVector(camUp, -0.03 * (1 - diveArm));

    const f = tv2.copy(w).sub(el).normalize();
    const b = camUp.clone().addScaledVector(f, -f.dot(camUp)).normalize();
    mB.makeBasis(tv3.crossVectors(b, f).normalize(), b, f);
    qD.setFromRotationMatrix(mB);
    a.hand.quaternion.copy(qGrip).slerp(qD, diveArm);
    a.hand.position.copy(w);
    hx.set(1, 0, 0).applyQuaternion(a.hand.quaternion);
    orient(a.upper, sh, el, camRight, UA_H);
    orient(a.fore, el, w, hx, FA_H);
    a.elbow.position.copy(el);
    a.elbow.scale.set(0.041, 0.041, 0.041);

    const curl = gripP * (1 - diveArm);
    for (const js of a.fingers) {
      js[0].rotation.x = curl * 0.3;
      js[1].rotation.x = curl * 1.25;
      js[2].rotation.x = curl * 0.65;
    }
    a.thumb[0].rotation.x = curl * 0.35;
    a.thumb[1].rotation.x = curl * 0.9;
  }
}

/* ---------------- camera rig ----------------
   Before the dive the camera eases between fixed POSES (rig.p / rig.pitch); rig.grip drives the arms.
   On the dive it follows the DIVE spline instead. */

const CROUCH_PITCH = -1.22;
const CAM_OFF = V(0, 0.03, 0.06); // crouch camera sits a little behind the eyes so the block edge and toes show
const POSES = {
  behind: { p: V(MX, 2.02, 1.35), pitch: -0.1 },
  onblock: { p: V(MX, 2.5, 0.42), pitch: -0.2 },
  crouch: { p: V(MX, 1.3, 0.42), pitch: -0.47 },
};
const rig = { p: POSES.behind.p.clone(), pitch: POSES.behind.pitch, grip: 0 };
const look = { x: 0, y: 0, tx: 0, ty: 0 }; // mouse look, smoothed toward tx/ty

// tweens: fn(p) is called each frame with p going 0..1 over dur ms
let tweens = [];
function tween(dur, fn) {
  tweens.push({ t0: performance.now(), dur, fn });
}

function moveCam(name, dur, hop) {
  const f = rig.p.clone(), fp = rig.pitch, t = POSES[name];
  tween(dur, (p) => {
    const e = ease(p);
    rig.p.lerpVectors(f, t.p, e);
    if (hop) rig.p.y += Math.sin(PI * p) * 0.22;
    rig.pitch = lerp(fp, t.pitch, e);
  });
}

// dive keyframes: [seconds after take-off, camera position, pitch]
const DIVE = [
  [0, V(MX, 1.3, 0.42), -0.47],
  [0.2, V(MX, 1.36, -0.3), -0.16],
  [0.52, V(MX, 1.28, -2.3), -0.3],
  [0.78, V(MX, 0.3, -3.8), -0.72],
  [1, V(MX, -0.55, -4.8), -0.5],
  [1.6, V(MX, -0.9, -6.7), -0.14],
  [3.4, V(MX, -0.8, -10.6), 0],
  [7, V(MX, -0.72, -15), 0.03],
];
const diveCurve = new THREE.CatmullRomCurve3(DIVE.map((k) => k[1]));
let diveT0 = null, diveSplashed = false; // diveT0 = performance.now() at take-off, null on the block

function diveState(t) {
  let i = 0;
  while (i < DIVE.length - 2 && t > DIVE[i + 1][0]) i++;
  const a = DIVE[i], b = DIVE[i + 1];
  const u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  const s = (i + u) / (DIVE.length - 1);
  return { p: diveCurve.getPoint(clamp(s, 0, 1)), pitch: lerp(a[2], b[2], u * u * (3 - 2 * u)) };
}

/* ---------------- your own body from the rigged model ---------------- */

const me = { m: null, eyeLocal: null, g: new THREE.Group() };
me.g.position.x = MX;
scene.add(me.g);

// world position of your eyes on the model
function eyeW(out = V(0, 0, 0)) {
  return me.m.byName.neck_01.localToWorld(out.copy(me.eyeLocal));
}

function updateMyBody(grip, diveArm, d) {
  const m = me.m;
  if (!m) return;
  const vis = grip > 0.01 || diveT0 !== null;
  m.mw.visible = vis;
  if (!vis) return;
  m.mdl.position.set(0, 0, 0);
  if (diveT0 === null) {
    const e = ease(grip);
    applyPose(m, 'stand', 'crouch', e);
    m.mw.rotation.set(0, 0, 0);
    m.mw.position.lerpVectors(STAND_AT, CROUCH_AT, e);
    plantFeet(m, e);
    return;
  }
  // in flight: rotate with the camera and keep the eyes on the camera
  applyPose(m, 'crouch', 'stream', diveArm);
  m.mw.rotation.set(lerp(0, d.pitch - PI / 2, diveArm), 0, 0);
  m.mw.position.copy(CROUCH_AT);
  me.g.updateMatrixWorld(true);
  m.mw.position.add(tv0.copy(camera.position).sub(eyeW()).addScaledVector(CAM_OFF, -(1 - diveArm)));
}

/* ---------------- loading swimmer.json ----------------
   A glTF with a skinned swimmer and three one-frame animations: stand, crouch, stream.
   On success the rivals switch to the model, your POV arms are replaced by it, and the
   camera poses are moved to the model's real eye positions. */

function loadSwimmerModel() {
  if (!THREE.GLTFLoader || !THREE.SkeletonUtils) return;
  new THREE.GLTFLoader().load('swimmer.json?v=8', (g) => {
    // read the first keyframe of every bone track into poses[clip][bone]
    const poses = {};
    for (const c of g.animations) {
      const P = {};
      for (const tr of c.tracks) {
        const i = tr.name.lastIndexOf('.'), n = tr.name.slice(0, i), prop = tr.name.slice(i + 1);
        const e = P[n] || (P[n] = {});
        if (prop === 'quaternion') e.q = Array.from(tr.values.slice(0, 4));
        else if (prop === 'position') e.p = Array.from(tr.values.slice(0, 3));
      }
      poses[c.name] = P;
    }
    if (!poses.stand || !poses.crouch || !poses.stream) return;
    const names = [];
    g.scene.traverse((o) => {
      if (o.isBone) names.push(o.name);
    });
    SW = { scene: g.scene, poses, names };

    // rivals
    for (const o of opps) {
      const [b, a] = SUITS[o.lane - 1];
      o.m = makeModel(pick(SKINS), b, a, Math.random() < 0.5 ? a : '#101215');
      o.root.add(o.m.mw);
      o.stand.visible = o.crouch.visible = o.stream.visible = false;
    }
    if (state === 'menu' || state === 'done') oppReset();
    else for (const o of opps) if (!o.dive) oppPlace(o, state === 'prep' ? 'stand' : 'crouch');

    // your body (head hidden so it doesn't block the camera)
    const m = makeModel('#c08560', '#0b0d10', '#e8b400', '#101215', { noHead: true });
    me.m = m;
    me.g.add(m.mw);
    m.byName.head.scale.setScalar(0.001);

    // foot depth already present in the two end poses, see plantFeet()
    {
      const sv = m.bones.map((bn) => bn && [bn.quaternion.clone(), bn.position.clone()]), sp = m.mw.position.clone();
      applyPose(m, 'stand');
      m.mw.position.copy(STAND_AT);
      const c0 = footDepth(m);
      applyPose(m, 'crouch');
      m.mw.position.copy(CROUCH_AT);
      const c1 = footDepth(m);
      SW.footD = [c0, c1];
      m.bones.forEach((bn, i) => {
        if (bn) {
          bn.quaternion.copy(sv[i][0]);
          bn.position.copy(sv[i][1]);
        }
      });
      m.mw.position.copy(sp);
    }

    // put the crouch / on-block cameras and the dive start at the model's eyes
    me.g.updateMatrixWorld(true);
    me.eyeLocal = m.byName.neck_01.worldToLocal(m.mdl.localToWorld(V(0, 1.79, 0.12)));
    applyPose(m, 'crouch');
    m.mw.position.copy(CROUCH_AT);
    me.g.updateMatrixWorld(true);
    const ec = eyeW().add(CAM_OFF);
    applyPose(m, 'stand');
    m.mw.position.copy(STAND_AT);
    me.g.updateMatrixWorld(true);
    const es = eyeW();
    POSES.crouch.p.copy(ec);
    POSES.crouch.pitch = CROUCH_PITCH;
    POSES.onblock.p.copy(es);
    DIVE[0][1].copy(ec);
    DIVE[0][2] = CROUCH_PITCH;
    DIVE[1][1].set(MX, ec.y + 0.14, ec.z - 0.55);
    diveCurve.updateArcLengths();
    m.mw.visible = false;
  }, undefined, () => {});
}
