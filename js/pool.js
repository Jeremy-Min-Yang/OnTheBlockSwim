/* Pool: saved options (lane, goggle lens), pool tank and deck, water and caustic shaders,
   lane ropes, backstroke flags and the ten starting blocks. */

/* ---------------- options, kept between visits ---------------- */

const LENSES = {
  clear: { name: 'Clear', tint: null },
  mirrored: { name: 'Mirrored', tint: '#8a93a0' },
  amber: { name: 'Amber', tint: '#ffc96e' },
  blue: { name: 'Blue', tint: '#8fbcff' },
  rose: { name: 'Rose', tint: '#ffa9c0' },
  purple: { name: 'Purple', tint: '#c0a8ff' },
};
const COLORED = ['amber', 'blue', 'rose', 'purple'];
const opts = { lane: 4, lens: 'clear', color: 'amber' };

try {
  const o = JSON.parse(localStorage.getItem('otb-opts') || 'null');
  if (o) {
    if (o.lane >= 1 && o.lane <= 8) opts.lane = o.lane | 0;
    if (o.lens === 'clear' || o.lens === 'mirrored' || o.lens === 'colored') opts.lens = o.lens;
    if (COLORED.includes(o.color)) opts.color = o.color;
  }
} catch (e) {}

function saveOpts() {
  try {
    localStorage.setItem('otb-opts', JSON.stringify(opts));
  } catch (e) {}
}

/* ---------------- pool tank ----------------
   World units are metres. Water surface at y=0, the pool runs from z=0 (start wall) to z=-50,
   lanes 0..9 across x. ME = your lane, MX = its x position. */

const DECK = 0.3, DEPTH = 2;
let ME = opts.lane;
const laneX = (i) => -11.25 + i * 2.5;
let MX = laneX(ME);

const floorTex = canvasTex(1024, 2048, (g, w, h) => {
  const s = w / 25; // pixels per metre
  g.fillStyle = '#8ed2e6';
  g.fillRect(0, 0, w, h);

  // tile grid
  g.strokeStyle = 'rgba(255,255,255,.3)';
  g.lineWidth = 1;
  for (let x = 0; x <= w; x += s / 2) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
  }
  for (let y = 0; y <= h; y += s / 2) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
  }

  // black lane lines with T ends
  g.fillStyle = '#132f4d';
  for (let i = 0; i < 10; i++) {
    const cx = (1.25 + i * 2.5) * s;
    g.fillRect(cx - 0.13 * s, 2 * s, 0.26 * s, 46 * s);
    g.fillRect(cx - 0.5 * s, 2 * s - 0.13 * s, s, 0.26 * s);
    g.fillRect(cx - 0.5 * s, 48 * s - 0.13 * s, s, 0.26 * s);
  }
});
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(25, 50).rotateX(-PI / 2),
  mat(0xffffff, { map: floorTex, roughness: 0.85 })
);
floor.position.set(0, -DEPTH, -25);
scene.add(floor);

const tileTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#a6dcec';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke();
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke();
  }
});
tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;

// tiled pool wall of width w, plus the blue band at the waterline
function wall(w, x, z, ry) {
  const t = tileTex.clone();
  t.needsUpdate = true;
  t.repeat.set(w, DEPTH + DECK);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, DEPTH + DECK), mat(0xffffff, { map: t, roughness: 0.6 }));
  m.position.set(x, (DECK - DEPTH) / 2, z);
  m.rotation.y = ry;
  scene.add(m);

  const band = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.36), mat('#1c5b95', { roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
  band.position.set(x, 0.12, z);
  band.rotation.y = ry;
  band.translateZ(0.004);
  scene.add(band);
}
wall(50, -12.5, -25, PI / 2);
wall(50, 12.5, -25, -PI / 2);
wall(25, 0, -50, 0);
wall(25, 0, 0, PI);

// deck around the pool and the white coping on its edge
const deckMat = mat('#d7dde2', { roughness: 0.55 });
const coping = mat('#f4f6f8', { roughness: 0.4 });
const deckH = DEPTH + DECK + 0.5, deckY = (DECK - DEPTH - 0.5) / 2;
// deck blocks sit 5 cm behind the tiled walls: coplanar faces z-fight (flicker) far from the camera; the coping hides the gap
box(23, deckH, 70, deckMat, -24.05, deckY, -25);
box(23, deckH, 70, deckMat, 24.05, deckY, -25);
box(25, deckH, 12, deckMat, 0, deckY, 6.05);
box(25, deckH, 8, deckMat, 0, deckY, -54.05);
box(0.35, 0.04, 50.7, coping, -12.68, DECK + 0.02, -25);
box(0.35, 0.04, 50.7, coping, 12.68, DECK + 0.02, -25);
box(25.7, 0.04, 0.35, coping, 0, DECK + 0.02, 0.17);
box(25.7, 0.04, 0.35, coping, 0, DECK + 0.02, -50.17);

/* ---------------- water surface ----------------
   Vertex shader: small rolling waves (uChop grows after the start). Fragment shader: from above, a fresnel mix
   of the water colour and a fake reflection of the ceiling lights / stands; from below, a bright surface. */

const fogU = { uFogColor: { value: AIR.col.clone() }, uFogNear: { value: AIR.near }, uFogFar: { value: AIR.far } };
const waterU = Object.assign({ uTime: { value: 0 }, uChop: { value: 0 } }, fogU);

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(25, 50, 50, 100).rotateX(-PI / 2),
  new THREE.ShaderMaterial({
    uniforms: waterU,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime, uChop;
      varying vec3 vW;
      void main() {
        vec3 p = position;
        vec4 w0 = modelMatrix * vec4(p, 1.);
        p.y += (sin(w0.x * 1.3 + uTime * 1.1) * .5
              + sin(w0.z * .9 - uTime * .8) * .5
              + sin((w0.x + w0.z) * 2.1 + uTime * 1.7) * .25) * (.01 + uChop * .035);
        vec4 w = modelMatrix * vec4(p, 1.);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uChop, uFogNear, uFogFar;
      uniform vec3 uFogColor;
      varying vec3 vW;

      // surface normal from a sum of 8 travelling waves
      vec3 nrm(vec2 p) {
        vec2 g = vec2(0.);
        float a = 1. + uChop * 1.6;
        for (int i = 0; i < 8; i++) {
          float fi = float(i);
          float an = fi * 2.399 + .3;
          vec2 d = vec2(cos(an), sin(an));
          float f = 1.2 + fi * 1.15;
          float ph = dot(d, p) * f + uTime * (1. + fi * .31);
          g += d * cos(ph) * (.034 / (1. + fi * .45)) * a;
        }
        return normalize(vec3(-g.x, 1., -g.y));
      }

      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = nrm(vW.xz);
        vec3 col;
        float al;
        if (cameraPosition.y > 0.) {
          float fr = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.);
          // reflected ray hits the ceiling (y = 23.5): grid of light panels
          vec3 R = reflect(-V, N);
          float ry = max(R.y, .001);
          vec3 hit = vW + R * ((23.5 - vW.y) / ry);
          float lx = 1. - smoothstep(.5, 1.3, abs(hit.x - 12. * floor(hit.x / 12. + .5)));
          float lz = 1. - smoothstep(.3, .9, abs(hit.z - 7. * floor(hit.z / 7. + .5)));
          float L = lx * lz * step(abs(hit.x), 30.) * step(-72., hit.z) * step(hit.z, 12.);
          vec3 ceil = vec3(.05, .09, .15) + L * vec3(3.2, 3., 2.7);
          vec3 stands = vec3(.2, .19, .23)
                      + .07 * vec3(sin(hit.z * 3.1 + hit.x), sin(hit.z * 2.3 + 1.), sin(hit.z * 4.7 + 2. + hit.x));
          vec3 refl = mix(stands, ceil, smoothstep(.1, .3, R.y));
          col = mix(vec3(.04, .4, .6), refl, fr);
          al = mix(.4, .97, fr);
        } else {
          float c = max(dot(-N, V), 0.);
          col = mix(vec3(.05, .33, .43), vec3(.6, .9, .98), smoothstep(.55, .9, c));
          al = .93;
        }
        float d = length(vW - cameraPosition);
        col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, d));
        gl_FragColor = vec4(col, al);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`,
  })
);
water.position.set(0, 0, -25);
water.renderOrder = 2;
scene.add(water);

// animated caustic light pattern, added on top of the pool floor
const causticU = Object.assign({ uTime: { value: 0 } }, fogU);
const caustics = new THREE.Mesh(
  new THREE.PlaneGeometry(25, 50).rotateX(-PI / 2),
  new THREE.ShaderMaterial({
    uniforms: causticU,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true, // stops flicker against the floor 1 cm below
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFogNear, uFogFar;
      uniform vec3 uFogColor;
      varying vec3 vW;
      void main() {
        vec2 p = mod(vW.xz * 1.05, 6.28318) - 250.;
        vec2 i = p;
        float c = 1.;
        float k = .005;
        float t0 = uTime * .45 + 23.;
        for (int n = 0; n < 4; n++) {
          float t = t0 * (1. - (3.5 / float(n + 1)));
          i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
          c += 1. / length(vec2(p.x / (sin(i.x + t) / k), p.y / (cos(i.y + t) / k)));
        }
        c /= 4.;
        c = 1.17 - pow(c, 1.4);
        float v = pow(abs(c), 8.);
        float f = 1. - smoothstep(uFogNear, uFogFar, length(vW - cameraPosition));
        gl_FragColor = vec4(vec3(.65, .95, 1.) * clamp(v, 0., 2.) * .38 * f, 1.);
      }`,
  })
);
caustics.position.set(0, -DEPTH + 0.01, -25);
caustics.renderOrder = 1;
scene.add(caustics);

/* ---------------- lane ropes ----------------
   One instanced mesh of floats: green outer ropes, blue, yellow middle; red for the last 5 m at each end. */
{
  const geo = new THREE.CylinderGeometry(0.065, 0.065, 0.085, 10).rotateX(PI / 2);
  const per = 500, ropes = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const im = new THREE.InstancedMesh(geo, mat(0xffffff, { roughness: 0.35 }), per * ropes.length);
  const cols = {
    1: '#1fae4b', 9: '#1fae4b',
    2: '#1e5fd2', 3: '#1e5fd2', 7: '#1e5fd2', 8: '#1e5fd2',
    4: '#ffd21a', 5: '#ffd21a', 6: '#ffd21a',
  };
  const o = new THREE.Object3D(), c = new THREE.Color();
  let n = 0;
  for (const k of ropes) {
    const x = -12.5 + k * 2.5;
    for (let j = 0; j < per; j++) {
      const z = -0.05 - j * 0.1;
      o.position.set(x, 0.02, z);
      o.updateMatrix();
      im.setMatrixAt(n, o.matrix);
      const end = Math.min(-z, 50 + z);
      c.set(end < 5 ? '#e3262b' : Math.floor(-z * 2) % 4 === 0 ? '#f3f3f3' : cols[k]).convertSRGBToLinear();
      im.setColorAt(n, c);
      n++;
    }
  }
  scene.add(im);
}

/* ---------------- backstroke flags (5 m from each wall) ---------------- */

const flags = [];
const flagIM = new THREE.InstancedMesh(
  (() => {
    const g = new THREE.BufferGeometry(); // one triangle pennant
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.34, 0], 3));
    g.computeVertexNormals();
    return g;
  })(),
  mat(0xffffff, { side: THREE.DoubleSide, roughness: 0.8 }),
  130
);
{
  const c = new THREE.Color(), palette = ['#e3262b', '#ffffff', '#1e5fd2'];
  const poleM = mat('#c9d0d6', { metalness: 0.6, roughness: 0.35 });
  let n = 0;
  for (const z of [-5, -45]) {
    bar([-13.2, DECK, z], [-13.2, 2.05, z], 0.035, poleM, scene);
    bar([13.2, DECK, z], [13.2, 2.05, z], 0.035, poleM, scene);
    bar([-13.2, 1.95, z], [13.2, 1.95, z], 0.006, poleM, scene);
    for (let x = -12.9; x <= 12.9 && n < 130; x += 0.42) {
      flags.push({ x, z, n });
      c.set(palette[n % 3]).convertSRGBToLinear();
      flagIM.setColorAt(n, c);
      n++;
    }
  }
  flagIM.count = n;
  scene.add(flagIM);
}

const flagObj = new THREE.Object3D();
function updateFlags(t) {
  for (const f of flags) {
    flagObj.position.set(f.x, 1.95, f.z);
    flagObj.rotation.set(Math.sin(t * 1.7 + f.x * 0.6) * 0.18, 0, 0);
    flagObj.updateMatrix();
    flagIM.setMatrixAt(f.n, flagObj.matrix);
  }
  flagIM.instanceMatrix.needsUpdate = true;
}

/* ---------------- starting blocks ----------------
   A modern competition block. The grip surface (front edge at the wall, 0.76 m high, tilted 8°)
   and the kick plate stay exactly where the swimmers' crouch is posed. */

const strobeMats = []; // start lights on every block, flashed by onGo()
const blockBody = mat('#eef1f4', { roughness: 0.28, metalness: 0.12 });
const blockDark = mat('#1c2229', { roughness: 0.55, metalness: 0.2 });
const blockGrip = mat('#363d44', { roughness: 0.95 });
const blockTrim = mat('#0f3d6e', { roughness: 0.4 });
const handleM = mat('#c9d0d6', { metalness: 0.85, roughness: 0.22 });
const edgeM = mat('#f5f7f9', { roughness: 0.35 });

// speckled, cross-hatched non-slip surface
const gripTex = canvasTex(256, 256, (c, w, h) => {
  c.fillStyle = '#3a4148';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) {
    c.fillStyle = Math.random() < 0.5 ? 'rgba(20,24,28,.55)' : 'rgba(120,130,140,.35)';
    c.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
  }
  c.strokeStyle = 'rgba(15,18,22,.35)';
  c.lineWidth = 1;
  for (let x = -h; x < w; x += 10) {
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x + h, h); c.stroke();
    c.beginPath(); c.moveTo(x + h, 0); c.lineTo(x, h); c.stroke();
  }
});
gripTex.wrapS = gripTex.wrapT = THREE.RepeatWrapping;
const gripTop = new THREE.MeshStandardMaterial({
  map: gripTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
});
const gripKick = gripTop.clone();
gripKick.map = gripTex.clone();
gripKick.map.needsUpdate = true;
gripKick.map.repeat.set(2, 0.6);
gripTop.map.repeat.set(2, 3);

// pedestal: side profile (u = back along z, v = up along y), extruded across x
const pedGeo = (() => {
  const sh = new THREE.Shape();
  sh.moveTo(0.07, DECK + 0.03);
  sh.lineTo(0.035, 0.62);
  sh.quadraticCurveTo(0.03, 0.69, 0.1, 0.705);
  sh.lineTo(0.64, 0.785);
  sh.quadraticCurveTo(0.7, 0.79, 0.69, 0.74);
  sh.lineTo(0.5, DECK + 0.03);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: 0.38, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.02, bevelSegments: 4, curveSegments: 10,
  });
  g.translate(0, 0, -0.19);
  g.rotateY(-PI / 2); // extrusion now runs across x, profile u maps to +z
  return g;
})();

for (let i = 0; i < 10; i++) {
  const g = new THREE.Group();
  g.position.x = laneX(i);
  scene.add(g);

  // pedestal, base plate and anchor bolts
  g.add(new THREE.Mesh(pedGeo, blockBody));
  box(0.5, 0.02, 0.62, blockDark, 0, DECK + 0.01, 0.3, g);
  for (const sx of [-1, 1]) {
    for (const z of [0.08, 0.52]) {
      const bolt = new THREE.Mesh(railGeo, handleM);
      bolt.scale.set(0.012, 0.012, 0.012);
      bolt.position.set(sx * 0.22, DECK + 0.025, z);
      g.add(bolt);
    }
  }
  box(0.012, 0.34, 0.3, blockTrim, 0.212, 0.48, 0.33, g);
  box(0.012, 0.34, 0.3, blockTrim, -0.212, 0.48, 0.33, g);

  // lane number panels on both sides and on the back, like the digital displays on current blocks
  const numTex = canvasTex(160, 160, (c, w, h) => {
    c.fillStyle = '#0d1116';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2a3440';
    c.lineWidth = 4;
    c.strokeRect(4, 4, w - 8, h - 8);
    c.fillStyle = '#ffffff';
    c.font = '700 118px "Arial Narrow","Helvetica Neue",Arial,sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(i), w / 2, h / 2 + 6);
  });
  const numM = new THREE.MeshStandardMaterial({
    map: numTex, roughness: 0.4, emissive: lin('#ffffff'), emissiveMap: numTex, emissiveIntensity: 0.35,
  });
  for (const sx of [-1, 1]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), numM);
    pl.position.set(sx * 0.2195, 0.47, 0.33);
    pl.rotation.y = (sx * PI) / 2;
    g.add(pl);
  }
  {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), numM);
    pl.position.set(0, 0.527, 0.616);
    pl.rotation.x = 0.43;
    g.add(pl);
  }
  {
    // speaker grille
    const gr = new THREE.Mesh(
      new THREE.CircleGeometry(0.045, 28),
      new THREE.MeshStandardMaterial({ color: lin('#2b3138'), roughness: 0.8 })
    );
    gr.position.set(0, 0.37, 0.543);
    gr.rotation.x = 0.43;
    g.add(gr);
  }

  // top: grip platform on a dark housing
  const top = new THREE.Group();
  top.position.set(0, 0.76, 0);
  top.rotation.x = -0.14;
  g.add(top);
  {
    const slab = new THREE.Mesh(
      tubeGeo(0.74, () => [0.27, 0.024], { seg: 48, len: 2, cap: 5, capK: 0.9, sq: 7 }).rotateX(PI / 2),
      blockGrip
    );
    slab.position.y = -0.024;
    top.add(slab);
  }
  {
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.66).rotateX(-PI / 2), gripTop);
    gp.position.set(0, 0.0008, 0.36);
    top.add(gp);
  }
  box(0.58, 0.06, 0.78, blockDark, 0, -0.075, 0.39, top);
  box(0.5, 0.006, 0.006, edgeM, 0, -0.016, -0.0015, top); // bright front-edge line

  // start / relay take-off lights along both sides and across the front
  const sm = new THREE.MeshStandardMaterial({ color: lin('#2a1010'), emissive: lin('#ff3020'), emissiveIntensity: 0 });
  strobeMats.push(sm);
  for (const sx of [-1, 1]) box(0.006, 0.014, 0.6, sm, sx * 0.2925, -0.07, 0.4, top);
  box(0.42, 0.012, 0.006, sm, 0, -0.08, -0.002, top);

  // kick plate on two numbered rails
  for (const sx of [-1, 1]) {
    box(0.022, 0.014, 0.44, handleM, sx * 0.258, 0.007, 0.5, top);
    for (let k = 0; k < 6; k++) box(0.026, 0.003, 0.004, edgeM, sx * 0.258, 0.0155, 0.33 + k * 0.065, top);
  }
  const kp = new THREE.Group();
  kp.position.set(0, 0.06, 0.62);
  kp.rotation.x = -0.62;
  top.add(kp);
  box(0.52, 0.03, 0.2, blockDark, 0, 0, 0, kp);
  {
    const kg = new THREE.Mesh(new THREE.PlaneGeometry(0.49, 0.18).rotateX(-PI / 2), gripKick);
    kg.position.y = 0.0152;
    kp.add(kg);
  }
  bar([-0.26, 0.02, 0.1], [0.26, 0.02, 0.1], 0.012, handleM, kp);
  box(0.52, 0.006, 0.012, blockTrim, 0, 0.012, -0.1, kp);
  for (const sx of [-1, 1]) box(0.018, 0.1, 0.17, handleM, sx * 0.258, -0.055, 0.005, kp);

  // backstroke grips: a bar under the front edge and handles on both sides
  bar([-0.25, 0.62, -0.03], [0.25, 0.62, -0.03], 0.014, handleM, g);
  for (const sx of [-1, 1]) {
    bar([sx * 0.2, 0.62, -0.03], [sx * 0.2, 0.665, 0.01], 0.009, handleM, g);
    bar([sx * 0.31, 0.66, 0.06], [sx * 0.31, 0.66, 0.3], 0.013, handleM, g);
    bar([sx * 0.31, 0.66, 0.06], [sx * 0.29, 0.712, 0.06], 0.011, handleM, g);
    bar([sx * 0.31, 0.66, 0.3], [sx * 0.29, 0.745, 0.3], 0.011, handleM, g);
  }
}
