/* Game: race state machine, results and stats, the menu / result panel, input, the main loop, and startup.

   state:  'menu' -> 'prep' (whistles, step up) -> 'marks' (crouched, waiting for the beep)
             -> 'go' (beep has sounded) -> 'dove' (you left the block) -> 'done' (result shown)
           A press during 'marks' before the beep is a false start. */

const DRIVE = 0.44; // estimated push time from reaction to feet leaving the block (s)
let state = 'menu';
let raceId = 0; // bumped on every new race / false start so stale timers do nothing
let beepPerf = null; // performance.now() time the beep reaches your ears
let beepNode = null; // scheduled beep, so a false start can cancel it
let canRestart = false;
let chop = 0; // water chop, 1 right after the start then decays

const panel = $('#panel');
const capEl = $('#cap');
const muteBtn = $('#mute');

/* ---------------- stats, kept between visits ---------------- */

const KEY = 'otb-stats-v1';
let stats = { hist: [], best: null, starts: 0 }; // hist: reaction times, -1 for a false start
try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && Array.isArray(s.hist)) stats = s;
} catch (e) {}

function saveStats() {
  try {
    localStorage.setItem(KEY, JSON.stringify(stats));
  } catch (e) {}
}

/* ---------------- helpers ---------------- */

// run fn after ms, unless a new race has started in the meantime
function at(ms, fn) {
  const id = raceId;
  setTimeout(() => {
    if (id === raceId) fn();
  }, ms);
}

let capTimer = 0;
function caption(t, bad, ms = 1600) {
  capEl.textContent = t;
  capEl.className = 'on' + (bad ? ' bad' : '');
  clearTimeout(capTimer);
  if (ms) capTimer = setTimeout(() => (capEl.className = ''), ms);
}

/* Move to another lane without reloading: the rival in that lane swaps to yours, and the camera,
   your body, the dive path and the scoreboard all follow. */
function setLane(l) {
  l = l | 0;
  if (l === ME || l < 1 || l > 8) return;
  const old = ME;
  ME = l;
  MX = laneX(l);
  opts.lane = l;
  saveOpts();
  const o = opps.find((o) => o.lane === l);
  if (o) {
    o.lane = old;
    o.root.position.x = laneX(old);
  }
  [NAMES[old], NAMES[l]] = [NAMES[l], NAMES[old]];
  for (const k in POSES) POSES[k].p.x = MX;
  for (const k of DIVE) k[1].x = MX;
  diveCurve.updateArcLengths();
  me.g.position.x = MX;
  if (state === 'menu') moveCam('behind', 650);
  else resetScene();
  drawBoard(null);
  syncLaneText();
}

function syncLaneText() {
  $('#brand span').textContent = '· lane ' + ME;
  const l = $('#lede-lane');
  if (l) l.textContent = 'Lane ' + ME;
}

function applyLens() {
  const k = opts.lens === 'colored' ? opts.color : opts.lens, t = LENSES[k].tint, el = $('#lens');
  el.style.backgroundColor = t || 'transparent';
  el.style.opacity = t ? '1' : '0';
}

/* ---------------- race flow ---------------- */

function resetScene() {
  tweens = [];
  diveT0 = null;
  diveSplashed = false;
  rig.p.copy(POSES.behind.p);
  rig.pitch = POSES.behind.pitch;
  rig.grip = 0;
  oppReset();
  drawBoard(null);
  chop = 0;
  beepPerf = null;
  beepNode = null;
  for (const m of strobeMats) m.emissiveIntensity = 0;
}

// whistles -> step up -> take your marks -> random hold -> beep
function startRace() {
  initAudio();
  if (AC && AC.state !== 'running') AC.resume().catch(() => {});
  raceId++;
  resetScene();
  state = 'prep';
  canRestart = false;
  panel.classList.add('hide');
  crowdTarget = 1;
  caption('Swimmers, behind the blocks', false, 1700);
  crowdOff(0.4);
  at(500, () => whistle(0.13));
  at(800, () => whistle(0.13));
  at(1100, () => whistle(0.13));
  at(2400, () => {
    caption('Step up', false, 1200);
    stepUpSignal();
    crowdTarget = 0.35;
  });
  at(2900, () => {
    moveCam('onblock', 900, true);
    oppStepUp();
  });
  at(4900, () => {
    crowdTarget = 0.05;
    at(500, () => {
      state = 'marks';
      caption('Take your marks', false, 1900);
      tween(1000, (p) => (rig.grip = ease(p)));
      moveCam('crouch', 1000);
      oppCrouch();
      const id = raceId;
      starterCall(() => {
        if (id !== raceId || state !== 'marks') return;
        at(700, () => {
          if (state === 'marks') scheduleGo(rand(0.9, 2.1));
        });
      });
    });
  });
}

// schedule the beep `hold` seconds from now; reaction time is measured from when it is heard
function scheduleGo(hold) {
  const lat = AC ? (AC.outputLatency || AC.baseLatency || 0) * 1000 : 0;
  beepPerf = performance.now() + hold * 1000 + lat;
  if (AC) beepNode = beepAt(AC.currentTime + hold);
  at(hold * 1000 + lat, onGo);
}

// the beep: lights flash, rivals react, crowd roars
function onGo() {
  if (state !== 'marks' && state !== 'dove') return;
  crowdOn();
  for (const m of strobeMats) m.emissiveIntensity = 4;
  at(160, () => {
    for (const m of strobeMats) m.emissiveIntensity = 0;
  });
  for (const o of opps) {
    o.rt = clamp(0.21 + gauss() * 0.03, 0.14, 0.31);
    o.drive = clamp(DRIVE + gauss() * 0.025, 0.38, 0.52);
    at(o.rt * 1000, () => (o.dive = performance.now()));
  }
  at(250, () => {
    crowdTarget = 1.35;
    chop = 1;
  });
  if (state === 'marks') {
    state = 'go';
    at(2600, () => {
      if (state === 'go') noReaction();
    });
  }
}

// you pressed dive at event time ts
function react(ts) {
  if (state === 'marks' && (beepPerf === null || ts < beepPerf)) {
    falseStart();
    return;
  }
  if (state !== 'marks' && state !== 'go') return;
  const rt = (ts - beepPerf) / 1000;
  if (state === 'marks') state = 'go';
  dive(rt, rt < 0.1); // under 0.1 s is faster than human reaction: counted as a guess
}

// fill the scoreboard. you = your reaction time, or 'DSQ' / '—'. Returns your block and reaction places.
function finishRes(you) {
  const rt = {}, blk = {}, pos = {};
  const f = opps.map((o) => ({ lane: o.lane, rt: o.rt, b: o.rt + o.drive }));
  if (typeof you === 'number') f.push({ lane: ME, rt: you, b: you + DRIVE });
  f.sort((a, b) => a.b - b.b).forEach((x, i) => {
    rt[x.lane] = x.rt;
    blk[x.lane] = x.b;
    pos[x.lane] = i + 1;
  });
  if (typeof you !== 'number') blk[ME] = you;
  drawBoard({ rt, blk, pos });
  return { pos: pos[ME], rpos: typeof you === 'number' ? 1 + opps.filter((o) => o.rt < you).length : null };
}

function dive(rt, anticipated) {
  state = 'dove';
  diveT0 = performance.now();
  at(1700, () => {
    stats.starts++;
    if (anticipated) {
      finishRes('DSQ');
      stats.hist.push(-1);
      saveStats();
      caption('False start', true, 2000);
      buzzer();
      ooh();
      showResult({ kind: 'anti', rt });
    } else {
      const pl = finishRes(rt);
      stats.hist.push(rt);
      if (stats.best === null || rt < stats.best) stats.best = rt;
      saveStats();
      showResult({ kind: 'ok', rt, place: pl.pos, rplace: pl.rpos });
    }
  });
}

// moved before the beep: cancel it, flinch, stand back up
function falseStart() {
  state = 'done';
  if (beepNode) beepNode.cancel();
  beepNode = null;
  beepPerf = null;
  raceId++;
  const f = rig.p.clone(), fp = rig.pitch;
  tween(700, (p) => {
    const k = Math.sin(PI * Math.min(p * 1.6, 1));
    rig.p.set(f.x, f.y + k * 0.03, f.z - k * 0.14);
    rig.pitch = fp - k * 0.08;
  });
  caption('False start', true, 2200);
  buzzer();
  ooh();
  crowdTarget = 0.75;
  setTimeout(() => {
    oppStand();
    tween(700, (p) => (rig.grip = 1 - ease(p)));
    moveCam('onblock', 700);
  }, 900);
  drawBoard({ rt: {}, blk: { [ME]: 'DSQ' }, pos: {} });
  stats.starts++;
  stats.hist.push(-1);
  saveStats();
  setTimeout(() => showResult({ kind: 'early' }), 1500);
}

function noReaction() {
  state = 'done';
  finishRes('—');
  caption('Still on the blocks', true, 2000);
  crowdTarget = 1;
  setTimeout(() => showResult({ kind: 'none' }), 1400);
}

/* ---------------- panel UI ---------------- */

const fmt = (x) => x.toFixed(3);
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

// stats row and the bar chart of the last 16 starts
function statHTML() {
  const ok = stats.hist.filter((x) => x > 0), last = ok.slice(-5);
  const avg = last.length ? last.reduce((a, b) => a + b, 0) / last.length : null;
  const fs = stats.hist.filter((x) => x < 0).length;
  const h = stats.hist.slice(-16);
  const mx = Math.max(0.35, ...h.filter((x) => x > 0));
  const bar = (x) => x < 0
    ? '<i class="fs" style="height:100%" title="False start"></i>'
    : `<i class="${x === stats.best ? 'best' : ''}" style="height:${Math.round((x / mx) * 100)}%" title="${fmt(x)} s"></i>`;
  const bars = h.length
    ? `<div class="bars" aria-label="Your last starts, taller is slower">${h.map(bar).join('')}</div>`
    : '';
  const best = stats.best !== null;
  return `<div class="stats">
      <div><b>${best ? fmt(stats.best) + ' s' : '—'}</b>Best reaction</div>
      <div><b>${best ? (stats.best + DRIVE).toFixed(2) + ' s' : '—'}</b>Best block time</div>
      <div><b>${avg !== null ? fmt(avg) + ' s' : '—'}</b>Average of last ${last.length || 5}</div>
      <div><b>${stats.starts}</b>Starts</div>
      <div><b>${fs}</b>False starts</div>
    </div>${bars}`;
}

// segmented button group for the options
const seg = (id, label, items) =>
  `<span class="ol" id="${id}">${label}</span><div class="seg" role="group" aria-labelledby="${id}">${items.join('')}</div>`;

function showMenu() {
  const laneBtns = [1, 2, 3, 4, 5, 6, 7, 8].map(
    (l) => `<button type="button" data-lane="${l}" aria-pressed="${l === ME}">${l}</button>`
  );
  const lensBtns = [['clear', 'Clear'], ['mirrored', 'Mirrored'], ['colored', 'Colored']].map(
    ([k, n]) => `<button type="button" data-lens="${k}" aria-pressed="${opts.lens === k}">${n}</button>`
  );
  const colorBtns = COLORED.map(
    (k) => `<button type="button" class="sw" data-color="${k}" aria-pressed="${opts.color === k}"><i style="background:${LENSES[k].tint}"></i>${LENSES[k].name}</button>`
  );

  panel.innerHTML = `<h1>On the blocks</h1>
    <p class="lede"><span id="lede-lane">Lane ${ME}</span>, 50 m freestyle final. Step up when the referee whistles, hold still on <i>take your marks</i>, and dive the instant the start beep sounds.</p>
    <p class="hint">Press <kbd>Space</kbd>, click or tap to dive. Move before the beep and you're out. You get two times: your reaction to the beep, and the block time a pool scoreboard shows. Turn your sound up: the start is a sound, not a light.</p>
    ${stats.starts ? statHTML() : ''}
    <div class="opts">
      <div class="opt">${seg('ol-lane', 'Lane', laneBtns)}</div>
      <div class="opt">${seg('ol-lens', 'Goggle lens', lensBtns)}</div>
      <div class="opt" id="opt-color"${opts.lens === 'colored' ? '' : ' hidden'}>${seg('ol-color', 'Lens color', colorBtns)}</div>
    </div>
    <div class="row"><button class="btn" id="go" type="button">Step up</button><span class="hint">or press <kbd>Space</kbd></span></div>
    <p class="credits"><b>Sound credits</b> · Crowd: “Stadium Roar (concert)” by MrMark81, via Pixabay · Starter tone, call and beep: “TAKE YOUR MARK” by 내가 좋아하는 나의 일상, via YouTube · Whistles and other effects made for this game.</p>`;
  panel.classList.remove('hide');
  canRestart = true;

  $('#go').onclick = (e) => {
    e.currentTarget.blur();
    startRace();
  };
  const press = (sel, attr, val) =>
    panel.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === String(val))));
  panel.querySelectorAll('[data-lane]').forEach((b) => (b.onclick = () => {
    b.blur();
    setLane(+b.dataset.lane);
    press('[data-lane]', 'lane', ME);
  }));
  panel.querySelectorAll('[data-lens]').forEach((b) => (b.onclick = () => {
    b.blur();
    opts.lens = b.dataset.lens;
    saveOpts();
    applyLens();
    press('[data-lens]', 'lens', opts.lens);
    $('#opt-color').hidden = opts.lens !== 'colored';
  }));
  panel.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => {
    b.blur();
    opts.color = b.dataset.color;
    saveOpts();
    applyLens();
    press('[data-color]', 'color', opts.color);
  }));
}

// r.kind: 'ok' (valid start), 'anti' (dove under 0.1 s), 'early' (moved before the beep), 'none' (never dove)
function showResult(r) {
  let head, verdict;
  if (r.kind === 'ok') {
    head = `<div class="times">
        <div><div class="big">${fmt(r.rt)}<small>s</small></div><span class="lbl">Reaction</span></div>
        <div><div class="big alt">${(r.rt + DRIVE).toFixed(2)}<small>s</small></div><span class="lbl">Block time</span></div>
      </div>`;
    const v = r.rt < 0.15 ? 'Electric. That is a trained sprinter’s reflex.'
      : r.rt < 0.19 ? 'Sharp start, right with the best of the field.'
      : r.rt < 0.24 ? 'Solid. Quicker than most people.'
      : r.rt < 0.3 ? 'A touch late off the blocks.'
      : 'The field was already in the water.';
    verdict = `<p class="verdict">${v}</p>
      <p class="hint">${ORD[r.rplace]} of 8 to react · ${ORD[r.place]} off the blocks${stats.best === r.rt ? ' · new personal best' : ''}</p>
      <p class="hint">Block time is what pool scoreboards show: when your feet leave the block. It is your reaction plus an estimated ${DRIVE.toFixed(2)} s push. Elite swimmers leave in about 0.60–0.70 s.</p>`;
  } else if (r.kind === 'anti') {
    head = `<div class="big bad">False start</div>`;
    verdict = `<p class="verdict">${fmt(r.rt)} s is faster than a human can react to a sound (under 0.100 s), so it counts as a guess.</p>`;
  } else if (r.kind === 'early') {
    head = `<div class="big bad">False start</div>`;
    verdict = `<p class="verdict">You moved before the beep. Disqualified.</p>
      <p class="hint">Real starters vary the hold, so don’t try to time it.</p>`;
  } else {
    head = `<div class="big bad">No start</div>`;
    verdict = `<p class="verdict">The beep went and you stayed on the blocks.</p>`;
  }

  panel.innerHTML = `${head}${verdict}${statHTML()}
    <div class="row">
      <button class="btn" id="go" type="button">Race again</button>
      <button class="chip" id="opts" type="button">Lane &amp; lens</button>
      <span class="hint"><kbd>Space</kbd> to go again · timed from the beep to your press; Bluetooth audio adds delay</span>
    </div>`;
  panel.classList.remove('hide');
  $('#go').onclick = (e) => {
    e.currentTarget.blur();
    startRace();
  };
  $('#opts').onclick = (e) => {
    e.currentTarget.blur();
    resetScene();
    state = 'menu';
    showMenu();
  };
  canRestart = false;
  setTimeout(() => (canRestart = true), 700); // so a late dive press doesn't instantly restart
  state = 'done';
}

/* ---------------- sound toggle and input ---------------- */

function syncMute() {
  muteBtn.textContent = muted ? 'Sound off' : 'Sound on';
  muteBtn.setAttribute('aria-pressed', String(!muted));
  if (AC) master.gain.setTargetAtTime(muted ? 0 : 1, AC.currentTime, 0.05);
}

muteBtn.onclick = (e) => {
  muted = !muted;
  try {
    localStorage.setItem('otb-muted', muted ? '1' : '0');
  } catch (_) {}
  syncMute();
  e.currentTarget.blur();
  if (muted && window.speechSynthesis) speechSynthesis.cancel();
};

// Space / Enter: start a race from the menu, dive during a race. M: mute.
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    muteBtn.click();
    return;
  }
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  const ae = document.activeElement;
  if (ae && ae.tagName === 'BUTTON' && state !== 'marks' && state !== 'go') return; // let the button handle it
  e.preventDefault();
  if (e.repeat) return;
  if (state === 'menu' || state === 'done') {
    if (canRestart) startRace();
    return;
  }
  react(e.timeStamp);
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  if (state === 'marks' || state === 'go') {
    e.preventDefault();
    react(e.timeStamp);
  }
});

addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    look.tx = (e.clientX / innerWidth - 0.5) * 2;
    look.ty = (e.clientY / innerHeight - 0.5) * 2;
  }
});

/* ---------------- main loop ---------------- */

let last = performance.now(), under = false, ex = 0, frame = 0; // ex = smoothed crowd excitement

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  frame++;

  for (let i = tweens.length - 1; i >= 0; i--) {
    const w = tweens[i];
    const p = clamp((now - w.t0) / w.dur, 0, 1);
    w.fn(p);
    if (p >= 1) tweens.splice(i, 1);
  }
  look.x += (look.tx - look.x) * 0.06;
  look.y += (look.ty - look.y) * 0.06;

  // camera: dive path after take-off, else the rig with a slight breathing bob
  let diveArm = 0, d = null;
  if (diveT0 !== null) {
    const dtv = (now - diveT0) / 1000;
    d = diveState(dtv);
    camera.position.copy(d.p);
    camera.rotation.set(d.pitch, -look.x * 0.08, 0);
    diveArm = ease(clamp(dtv / 0.32, 0, 1));
    if (!diveSplashed && dtv > 0.8) {
      diveSplashed = true;
      splashAt(MX, -4.1, 200, 1.1);
      splash(1);
      const fl = $('#flash');
      fl.style.transition = 'none';
      fl.style.opacity = '.55';
      requestAnimationFrame(() => {
        fl.style.transition = 'opacity .5s';
        fl.style.opacity = '0';
      });
    }
  } else {
    const still = state === 'marks' || state === 'go' ? 0.25 : 1; // hold still on the marks
    camera.position.copy(rig.p);
    camera.position.y += Math.sin(t * 1.5) * 0.006 * still;
    camera.rotation.set(rig.pitch - look.y * 0.13 * still, -look.x * 0.3 * still, 0);
  }
  camera.updateMatrixWorld();
  updatePov(rig.grip, diveArm);
  updateMyBody(rig.grip, diveArm, d);

  // crossing the water surface: swap fog, tint the goggles, bubbles on, muffle the sound
  const nu = camera.position.y < 0;
  if (nu !== under) {
    under = nu;
    const F = under ? WET : AIR;
    scene.fog.color.copy(F.col);
    scene.fog.near = F.near;
    scene.fog.far = F.far;
    scene.background.copy(F.col);
    fogU.uFogColor.value.copy(F.col);
    fogU.uFogNear.value = F.near;
    fogU.uFogFar.value = F.far;
    $('#goggles').classList.toggle('under', under);
    bubbles.visible = under;
    setMuffle(under);
    if (under) for (let i = 0; i < BN; i++) seedBubble(i, true);
  }

  chop = Math.max(0, chop - dt * 0.08);
  waterU.uChop.value = chop;
  waterU.uTime.value = t;
  causticU.uTime.value = t;
  ex += (crowdTarget - ex) * Math.min(1, dt * 2.5);
  if (frame % 2 === 0) updateCrowd(t, ex);
  updateFlags(t);
  updateOpps(now);
  updateSplash(dt);
  if (under) updateBubbles(dt);
  updateFlashes(dt, state === 'marks' ? 0 : (ex > 1 ? 3 : 0.5) * (under ? 0 : 1));
  renderer.render(scene, camera);
}

/* ---------------- startup ---------------- */

syncMute();
loadSounds();
loadSwimmerModel();
if (document.fonts) {
  // the scoreboard canvas was drawn before the font arrived
  document.fonts.load('700 40px "Barlow Condensed"').then(() => {
    if (state === 'menu') drawBoard(null);
  }).catch(() => {});
}
for (let i = 0; i < BN; i++) seedBubble(i, true);
syncLaneText();
applyLens();
showMenu();
requestAnimationFrame(loop);
