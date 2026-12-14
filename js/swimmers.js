/* Swimmers: the seven rivals. Each rival has simple built-in figures (stand / crouch / streamline) that show
   until the rigged model in swimmer.json loads; after that a clone of the model is posed instead.
   Also holds the rigged-model helpers (posing, foot planting, cloning) that js/player.js uses for your own body. */

/* ---------------- built-in fallback figures ---------------- */

// [width, depth] radius profiles for each body part, see tubeGeo()
const PR = {
  thigh: (t) => [lerp(0.082, 0.058, t), lerp(0.088, 0.055, t)],
  shin: (t) => [lerp(0.048, 0.03, t) + 0.012 * bump(t, 0.25, 0.2), lerp(0.05, 0.03, t) + 0.016 * bump(t, 0.25, 0.18)],
  uarm: (t) => [lerp(0.05, 0.04, t) + 0.01 * bump(t, 0.42, 0.24), lerp(0.047, 0.037, t) + 0.012 * bump(t, 0.45, 0.22)],
  farm: (t) => [lerp(0.043, 0.029, t) + 0.008 * bump(t, 0.18, 0.2), lerp(0.039, 0.02, t)],
  torso: (t) => [0.15 - 0.02 * bump(t, 0.3, 0.2) + 0.075 * t * t, 0.1 + 0.018 * bump(t, 0.7, 0.25)],
  neck: () => [0.048, 0.05],
  foot: (t) => [lerp(0.034, 0.045, t), lerp(0.04, 0.018, t)],
  hand: (t) => [lerp(0.03, 0.04, t), lerp(0.016, 0.011, t)],
  jam: (t) => [lerp(0.092, 0.067, t), lerp(0.098, 0.064, t)], // suit legs
  hips: () => [0.162, 0.108],
};
const lensGeo = new THREE.SphereGeometry(1, 20, 14);
const strapGeo = new THREE.TorusGeometry(1, 0.035, 8, 64).rotateX(PI / 2);
const TORSO = { capK: 0.45, sq: 2.4, seg: 30 };
const HAND = { side: V(0, 0, 1) };

// returns three groups, one per pose; only one is visible at a time
function makeSwimmer(skinC, capC, suitC) {
  const sk = wetSkin(skinC);
  const cp = new THREE.MeshPhysicalMaterial({ color: lin(capC), roughness: 0.25, clearcoat: 0.8 });
  const su = mat(suitC, { roughness: 0.45 });
  const gg = new THREE.MeshPhysicalMaterial({ color: lin('#14181d'), roughness: 0.05, metalness: 0.6, clearcoat: 1 });

  // head with cap, nose, ears and goggles, pitched by rx
  const head = (g, p, rx) => {
    const h = new THREE.Group();
    h.position.set(...p);
    h.rotation.x = rx;
    g.add(h);
    const sc = new THREE.Mesh(hiSph, sk);
    sc.scale.set(0.088, 0.112, 0.1);
    h.add(sc);
    const c = new THREE.Mesh(capGeo, cp);
    c.scale.set(0.095, 0.118, 0.107);
    c.position.y = 0.012;
    h.add(c);
    const nose = new THREE.Mesh(sphGeo, sk);
    nose.scale.set(0.012, 0.02, 0.014);
    nose.position.set(0, -0.02, -0.097);
    h.add(nose);
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(lensGeo, gg);
      l.scale.set(0.022, 0.015, 0.012);
      l.position.set(s * 0.033, 0.008, -0.091);
      h.add(l);
      const ear = new THREE.Mesh(sphGeo, sk);
      ear.scale.set(0.012, 0.024, 0.017);
      ear.position.set(s * 0.087, -0.005, 0.005);
      h.add(ear);
    }
    const st = new THREE.Mesh(strapGeo, gg);
    st.scale.set(0.092, 0.12, 0.104);
    st.position.y = 0.008;
    h.add(st);
  };

  const stand = new THREE.Group(), crouch = new THREE.Group(), stream = new THREE.Group();

  // shoulders (deltoids)
  const delt = (g, p) => {
    const d = new THREE.Mesh(hiSph, sk);
    d.scale.set(0.058, 0.066, 0.062);
    d.position.set(...p);
    g.add(d);
  };
  for (const s of [-1, 1]) {
    delt(stand, [s * 0.195, 1.38, 0]);
    delt(crouch, [s * 0.19, 0.55, 0.05]);
    delt(stream, [s * 0.18, 1.39, 0]);
  }

  // standing
  for (const s of [-1, 1]) {
    limbO([s * 0.1, 0.92, 0], [s * 0.1, 0.5, 0], PR.thigh, sk, stand);
    limbO([s * 0.1, 0.98, 0], [s * 0.1, 0.62, 0], PR.jam, su, stand);
    limbO([s * 0.1, 0.5, 0], [s * 0.1, 0.08, 0], PR.shin, sk, stand);
    limbO([s * 0.1, 0.035, 0.07], [s * 0.1, 0.03, -0.15], PR.foot, sk, stand);
    limbO([s * 0.2, 1.4, 0], [s * 0.245, 1.12, 0.02], PR.uarm, sk, stand);
    limbO([s * 0.245, 1.12, 0.02], [s * 0.258, 0.88, 0], PR.farm, sk, stand);
    limbO([s * 0.258, 0.88, 0], [s * 0.26, 0.72, 0], PR.hand, sk, stand, HAND);
  }
  limbO([0, 0.86, 0], [0, 1.02, 0], PR.hips, su, stand);
  limbO([0, 0.95, 0], [0, 1.42, 0], PR.torso, sk, stand, TORSO);
  limbO([0, 1.4, 0], [0, 1.53, 0], PR.neck, sk, stand);
  head(stand, [0, 1.64, 0], 0);

  // crouched on the block (track start: right foot forward, left foot on the kick plate)
  const hip = [0, 0.78, 0.42], sh = [0, 0.56, 0.02];
  limbO(hip, sh, PR.torso, sk, crouch, TORSO);
  limbO(hip, [0, 0.71, 0.3], PR.hips, su, crouch);
  for (const s of [-1, 1]) {
    limbO([s * 0.19, 0.56, 0.04], [s * 0.2, 0.3, 0.01], PR.uarm, sk, crouch);
    limbO([s * 0.2, 0.3, 0.01], [s * 0.205, 0.07, -0.005], PR.farm, sk, crouch);
    limbO([s * 0.205, 0.07, -0.005], [s * 0.205, -0.05, -0.03], PR.hand, sk, crouch, HAND);
  }
  limbO(sh, [0, 0.47, -0.07], PR.neck, sk, crouch);
  head(crouch, [0, 0.4, -0.12], -1.25);
  limbO([0.08, 0.03, 0.2], [0.08, 0.02, -0.02], PR.foot, sk, crouch);
  limbO([0.08, 0.06, 0.18], [0.1, 0.44, 0.04], PR.shin, sk, crouch);
  limbO([0.1, 0.44, 0.04], [0.08, 0.78, 0.4], PR.thigh, sk, crouch);
  limbO([0.09, 0.8, 0.42], [0.1, 0.52, 0.12], PR.jam, su, crouch);
  limbO([-0.09, 0.2, 0.8], [-0.09, 0.1, 0.6], PR.foot, sk, crouch);
  limbO([-0.09, 0.18, 0.76], [-0.1, 0.36, 0.46], PR.shin, sk, crouch);
  limbO([-0.1, 0.36, 0.46], [-0.08, 0.78, 0.42], PR.thigh, sk, crouch);
  limbO([-0.09, 0.8, 0.42], [-0.1, 0.45, 0.45], PR.jam, su, crouch);

  // streamline (arms overhead) for the flight and entry
  for (const s of [-1, 1]) {
    limbO([s * 0.06, 0.06, 0], [s * 0.06, -0.15, 0.01], PR.foot, sk, stream);
    limbO([s * 0.06, 0.05, 0], [s * 0.065, 0.45, 0], PR.shin, sk, stream);
    limbO([s * 0.065, 0.45, 0], [s * 0.08, 0.9, 0], PR.thigh, sk, stream);
    limbO([s * 0.075, 0.97, 0], [s * 0.07, 0.62, 0], PR.jam, su, stream);
    limbO([s * 0.19, 1.4, 0], [s * 0.1, 1.7, 0], PR.uarm, sk, stream);
    limbO([s * 0.1, 1.7, 0], [s * 0.04, 1.98, 0], PR.farm, sk, stream);
    limbO([s * 0.04, 1.98, 0], [s * 0.02, 2.16, 0], PR.hand, sk, stream, HAND);
  }
  limbO([0, 0.86, 0], [0, 1.02, 0], PR.hips, su, stream);
  limbO([0, 0.95, 0], [0, 1.42, 0], PR.torso, sk, stream, TORSO);
  limbO([0, 1.4, 0], [0, 1.52, 0], PR.neck, sk, stream);
  head(stream, [0, 1.6, 0], 0);

  return { stand, crouch, stream };
}

// opps: one entry per rival lane. rt = reaction time, drive = push time, dive = performance.now() at take-off
const opps = [];
{
  const caps = ['#e3262b', '#ffffff', '#1e5fd2', '#111111', '#ffd400', '#1fae4b', '#ff7a1a', '#9b5de5'];
  const skins = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69', '#ffdbac', '#a86b3c'];
  const suits = ['#101820', '#0c2f55', '#202020', '#3a0f1f'];
  for (let l = 1; l <= 8; l++) {
    if (l === ME) continue;
    const m = makeSwimmer(pick(skins), caps[l - 1], pick(suits));
    const root = new THREE.Group();
    root.position.x = laneX(l);
    scene.add(root);
    root.add(m.stand, m.crouch, m.stream);
    opps.push(Object.assign(m, { lane: l, root, rt: 0, dive: null, splashed: false }));
  }
}

/* ---------------- rigged model (swimmer.json, a glTF file) ----------------
   SW = {scene, poses, names, footD} once loaded. poses[name][boneName] = {q: quaternion, p?: position}. */

const H_C = V(0, 1.4, 0.58), H_S = V(0, 1.05, 0); // pivot for the dive rotation, crouch and streamline
const STAND_AT = V(0, 0.822, 0.35), CROUCH_AT = V(0, DECK, 0); // model root on the block in each pose
const SUITS = [['#0b0d10', '#e3262b'], ['#0d1b2e', '#00b3e6'], ['#0b0d10', '#ffd400'], ['#14171c', '#33d17a'],
  ['#0d1b2e', '#ff7a1a'], ['#0b0d10', '#b06cff'], ['#14171c', '#ff3d8b'], ['#0d1b2e', '#c9d1d9']]; // [base, accent] per lane
const SKINS = ['#e9b98f', '#c68642', '#8d5524', '#d9a066', '#f1c9a5', '#a86b3c', '#6f4325'];
let SW = null;

// pose model m as pose a, or blended from a to b by t
const tq1 = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), tv0 = V(0, 0, 0);
function applyPose(m, a, b, t) {
  const A = SW.poses[a], B = SW.poses[b || a];
  for (let i = 0; i < m.bones.length; i++) {
    const bn = m.bones[i];
    if (!bn) continue;
    const n = SW.names[i], pa = A[n], pb = B[n];
    if (!pa) continue;
    tq1.fromArray(pa.q);
    if (t > 0 && pb) {
      tq2.fromArray(pb.q);
      tq1.slerp(tq2, t);
    }
    bn.quaternion.copy(tq1);
    if (pa.p) {
      bn.position.fromArray(pa.p);
      if (t > 0 && pb && pb.p) bn.position.lerp(tv0.fromArray(pb.p), t);
    }
  }
}

/* Keep the feet out of the block while blending stand -> crouch: the root slides and the joints turn
   independently, so mid-blend a foot can dip into the grip surface or the kick plate. Sample the soles,
   find how deep the deepest one is, and lift the body by that much (less whatever depth is already there
   at the two end poses, so the lift is zero at both ends and the motion stays smooth). */
const TOP_C = Math.cos(0.14), TOP_S = Math.sin(0.14), KP_C = Math.cos(0.62), KP_S = Math.sin(0.62);
const fpV = V(0, 0, 0), fpM = new THREE.Matrix4();

// vertex indices of the body mesh mostly weighted to a foot bone (cached on m.feet)
function footSamples(m) {
  if (m.feet) return m.feet;
  let body = null;
  m.mw.traverse((o) => {
    if (o.isSkinnedMesh && o.name === 'Human') body = o;
  });
  if (!body) return null;
  const g = body.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, B = body.skeleton.bones;
  const C = ['getX', 'getY', 'getZ', 'getW'], idx = [];
  for (let i = 0; i < si.count; i++) {
    let bw = -1, bi = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw[C[k]](i);
      if (w > bw) {
        bw = w;
        bi = si[C[k]](i);
      }
    }
    if (/^(foot|ball)_[lr]$/.test(B[bi].name)) idx.push(i);
  }
  return (m.feet = { body, idx });
}

// How far the deepest foot vertex sinks into the grip top or the kick plate.
// Also sets footDepth.k: how much one unit of lift raises a foot off that surface.
function footDepth(m) {
  const F = footSamples(m);
  if (!F) return 0;
  const b = F.body, pos = b.geometry.attributes.position;
  m.mw.updateMatrixWorld(true);
  b.skeleton.update();
  fpM.copy(m.mw.parent.matrixWorld).invert().multiply(b.matrixWorld);
  let d = 0;
  footDepth.k = TOP_C;
  for (const i of F.idx) {
    fpV.fromBufferAttribute(pos, i);
    b.boneTransform(i, fpV);
    fpV.applyMatrix4(fpM);

    // block top frame (top surface tilted by .14 rad at y=.76)
    const y0 = fpV.y - 0.76, yl = y0 * TOP_C - fpV.z * TOP_S, zl = y0 * TOP_S + fpV.z * TOP_C;
    if (Math.abs(fpV.x) > 0.27 || zl < -0.015 || zl > 0.74) continue;
    if (yl < 0 && yl > -0.05 && -yl > d) {
      d = -yl;
      footDepth.k = TOP_C;
    }

    // kick plate frame (plate top at +.015)
    const ky = yl - 0.06, kz = zl - 0.62, py = ky * KP_C - kz * KP_S, pz = ky * KP_S + kz * KP_C;
    if (Math.abs(fpV.x) < 0.26 && Math.abs(pz) < 0.1 && py < 0.015 && py > -0.04 && 0.015 - py > d) {
      d = 0.015 - py;
      footDepth.k = Math.cos(0.76);
    }
  }
  return d;
}

// e = stand->crouch blend. A lift clears the steeper kick plate more slowly than the grip,
// so divide by that surface's factor and re-check.
function plantFeet(m, e) {
  if (!SW || !SW.footD || e <= 0 || e >= 1) return;
  const base = lerp(SW.footD[0], SW.footD[1], e);
  for (let it = 0; it < 4; it++) {
    const need = footDepth(m) - base;
    if (need <= 0.0005) break;
    m.mw.position.y += need / footDepth.k;
  }
}

// Clone the loaded model and recolour it. Materials are picked by name: skin, suit, cap, goggle, lens.
// The suit's vertex colours mark accent (r) and seam (g) areas. noHead hides cap and goggles (your own POV body).
function makeModel(skinC, base, accent, capC, opts = {}) {
  const sc = THREE.SkeletonUtils.clone(SW.scene);
  const mw = new THREE.Group(), mdl = sc;
  mdl.rotation.y = PI;
  mw.add(mdl);
  const byName = {};
  sc.traverse((o) => {
    if (o.isBone) byName[o.name] = o;
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const nm = (o.material && o.material.name) || '';
    if (nm === 'skin') {
      o.material = new THREE.MeshPhysicalMaterial({
        skinning: true, color: lin(skinC), roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3,
        normalMap: o.material.normalMap, normalScale: o.material.normalScale.clone(),
      });
    } else if (nm === 'suit') {
      const g = o.geometry.clone(), mk = g.attributes.color, n = mk.count;
      const ns = mk.normalized ? (mk.array instanceof Uint8Array ? 1 / 255 : 1 / 65535) : 1;
      const col = new Float32Array(n * 3);
      const cb = lin(base), ca = lin(accent), cs = lin(base).lerp(new THREE.Color(0.5, 0.5, 0.52), 0.18);
      for (let i = 0; i < n; i++) {
        const a = Math.min(1, mk.getX(i) * ns), sm = Math.min(1, mk.getY(i) * ns) * (1 - a), k = 1 - a - sm;
        col[i * 3] = cb.r * k + ca.r * a + cs.r * sm;
        col[i * 3 + 1] = cb.g * k + ca.g * a + cs.g * sm;
        col[i * 3 + 2] = cb.b * k + ca.b * a + cs.b * sm;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      o.geometry = g;
      o.material = new THREE.MeshStandardMaterial({ skinning: true, vertexColors: true, roughness: 0.5, metalness: 0.05 });
    } else if (nm === 'cap') {
      o.material = new THREE.MeshPhysicalMaterial({ skinning: true, color: lin(capC), roughness: 0.28, clearcoat: 0.8 });
      if (opts.noHead) o.visible = false;
    } else if (nm === 'goggle') {
      o.material = new THREE.MeshPhysicalMaterial({ skinning: true, color: lin('#15181c'), roughness: 0.3, clearcoat: 0.6 });
      if (opts.noHead) o.visible = false;
    } else if (nm === 'lens') {
      o.material = new THREE.MeshPhysicalMaterial({
        skinning: true, color: lin('#1b3550'), roughness: 0.05, metalness: 0.85, clearcoat: 1,
      });
      if (opts.noHead) o.visible = false;
    }
  });
  const bones = SW.names.map((n) => byName[n] || null);
  return { mw, mdl, bones, byName };
}

/* ---------------- rival animation ---------------- */

function oppPlace(o, pose) {
  const m = o.m;
  m.mdl.position.set(0, 0, 0);
  m.mw.rotation.set(0, 0, 0);
  m.mw.visible = true;
  applyPose(m, pose);
  m.mw.position.copy(pose === 'crouch' ? CROUCH_AT : STAND_AT);
}

// everyone standing behind the blocks
function oppReset() {
  for (const o of opps) {
    o.dive = null;
    o.splashed = false;
    if (o.m) {
      o.stand.visible = o.crouch.visible = o.stream.visible = false;
      oppPlace(o, 'stand');
      o.m.mw.position.set(0, DECK, 1.15);
      continue;
    }
    o.stand.visible = true;
    o.stand.position.set(0, DECK, 1.15);
    o.stand.rotation.set(0, 0, 0);
    o.crouch.visible = false;
    o.crouch.position.set(0, 0.76, 0);
    o.crouch.rotation.set(-0.1, 0, 0);
    o.stream.visible = false;
  }
}
oppReset();

// hop up onto the block, each rival at a slightly different moment
function oppStepUp() {
  for (const o of opps) {
    setTimeout(() => tween(800, (p) => {
      const e = ease(p), g = o.m ? o.m.mw : o.stand;
      g.position.set(0, lerp(DECK, STAND_AT.y, e) + Math.sin(PI * p) * 0.22, lerp(1.15, 0.35, e));
    }), rand(0, 350));
  }
}

function oppCrouch() {
  for (const o of opps) {
    setTimeout(() => {
      if (o.dive) return;
      if (o.m) {
        const id = raceId;
        tween(650, (p) => {
          if (o.dive || id !== raceId) return;
          const e = ease(p);
          applyPose(o.m, 'stand', 'crouch', e);
          o.m.mw.position.lerpVectors(STAND_AT, CROUCH_AT, e);
          plantFeet(o.m, e);
        });
        return;
      }
      o.stand.visible = false;
      o.crouch.visible = true;
    }, 400 + rand(0, 500));
  }
}

// back up to standing after a false start
function oppStand() {
  for (const o of opps) {
    if (o.dive) continue;
    if (o.m) {
      oppPlace(o, 'stand');
      continue;
    }
    o.crouch.visible = false;
    o.stand.visible = true;
    o.stand.position.set(0, 0.81, 0.35);
  }
}

// dive flight for every rival that has left the block (s = seconds since take-off / 0.95)
function updateOpps(now) {
  for (const o of opps) {
    if (o.dive === null) continue;
    const s = (now - o.dive) / 950;
    if (o.m) {
      const m = o.m, b = ease(clamp(s / 0.35, 0, 1));
      applyPose(m, 'crouch', 'stream', b);
      const off = tv0.lerpVectors(H_C, H_S, b);
      m.mdl.position.set(-off.x, -off.y, -off.z);
      const sg = Math.min(s, 1.05);
      const y = DECK + H_C.y + 0.9 * sg - 2.9 * sg * sg - (s > 1.05 ? Math.min(0.7, (s - 1.05) * 1.4) : 0);
      m.mw.position.set(0, Math.max(y, -0.95), H_C.z - 4.5 * Math.pow(s, 0.9));
      m.mw.rotation.x = s < 0.35 ? lerp(0, -1.3, b)
        : s < 1 ? lerp(-1.3, -2.05, (s - 0.35) / 0.65)
        : lerp(-2.05, -1.6, clamp((s - 1) / 0.5, 0, 1));
      m.mw.visible = s < 2.2;
    } else {
      if (s < 0.14) {
        o.crouch.visible = true;
        o.stand.visible = false;
        o.crouch.position.z = -s * 1.6;
        o.crouch.rotation.x = -0.1 - s * 2.5;
        continue;
      }
      o.crouch.visible = false;
      o.stream.visible = s < 1.25;
      o.stream.position.set(0, 0.95 + 1.0 * s - 2.4 * s * s, -3.9 * Math.pow(s, 0.9));
      o.stream.rotation.x = lerp(-1.25, -2.15, clamp(s, 0, 1.25));
    }
    if (!o.splashed && s > 0.72) {
      o.splashed = true;
      splashAt(laneX(o.lane), -4.4, 110, 0.9);
      if (AC) splash(0.45);
    }
  }
}
