// Skyward Post — boot and wiring. Owns the canvas, the frame loop, the DOM
// overlays (briefing, help, pause, delivery report) and the translation of
// engine events into sound and toasts. All gameplay lives in state.js.

(() => {
const {
  formatTime, createState, describeState, startRun, update,
  drawScene, drawHud, createInput, SoundEngine, applyShot, shotFromUrl,
} = window.Skyward;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const state = createState();
const sound = new SoundEngine();

const els = {
  toast: document.getElementById('toast'),
  title: document.getElementById('overlay-title'),
  help: document.getElementById('overlay-help'),
  pause: document.getElementById('overlay-pause'),
  end: document.getElementById('overlay-end'),
  endKicker: document.getElementById('end-kicker'),
  endTitle: document.getElementById('end-title'),
  endMessage: document.getElementById('end-message'),
  endGrade: document.getElementById('end-grade'),
  endStats: document.getElementById('end-stats'),
  mute: document.getElementById('btn-mute'),
};

// --- canvas sizing -------------------------------------------------------------

let viewW = 1280;
let viewH = 800;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// --- overlay management -----------------------------------------------------------

function syncOverlays() {
  els.title.hidden = state.mode !== 'title';
  els.help.hidden = state.mode !== 'help';
  els.pause.hidden = state.mode !== 'paused';
  els.end.hidden = !(state.mode === 'victory' || state.mode === 'defeat');
  if (!els.end.hidden) fillEndPanel();
  els.mute.textContent = state.muted ? '🔇' : '🔊';
}

let endPanelFilledFor = '';
function fillEndPanel() {
  const stats = state.finalStats;
  if (!stats) return;
  const key = `${state.mode}-${stats.finalScore}-${stats.time}`;
  if (key === endPanelFilledFor) return;
  endPanelFilledFor = key;

  els.endKicker.textContent = stats.won
    ? 'ROUTE 7 · DELIVERY REPORT'
    : 'ROUTE 7 · INCIDENT REPORT';
  els.endTitle.textContent = state.endTitle;
  els.endMessage.textContent = state.endReason;
  els.endGrade.textContent = stats.grade;
  els.endGrade.classList.toggle('grade-low', stats.grade === 'C');
  els.endGrade.setAttribute('aria-label', `Run grade ${stats.grade}`);

  const rows = [
    ['Final score', `${stats.finalScore.toLocaleString('en-GB')}`],
    ['Rings threaded', `${stats.ringsPassed}<small> / ${stats.totalRings}</small>`],
    ['Flight time', formatTime(stats.time)],
    ['Hull remaining', `${stats.hull}<small>%</small>`],
    ['Fuel remaining', `${stats.fuel}<small>%</small>`],
    ['Difficulty', stats.difficulty],
  ];
  if (stats.won && stats.landingQuality) {
    rows.push(['Landing', stats.landingQuality]);
    rows.push(['Completion bonus', `+${stats.bonus.toLocaleString('en-GB')}`]);
  } else if (stats.ringsMissed > 0) {
    rows.push(['Rings missed', `${stats.ringsMissed}`]);
  }
  els.endStats.innerHTML = rows
    .map(([label, value]) => `<div class="stat"><dt>${label}</dt><dd>${value}</dd></div>`)
    .join('');
}

// --- actions ------------------------------------------------------------------------

function userInteracted() {
  sound.ensure();
}

function beginRun() {
  userInteracted();
  endPanelFilledFor = '';
  startRun(state);
  sound.play({ type: 'takeoff' });
  syncOverlays();
}

function toggleHelp() {
  if (state.mode === 'help') {
    state.mode = state.helpReturn;
  } else if (['title', 'playing', 'paused'].includes(state.mode)) {
    state.helpReturn = state.mode === 'paused' ? 'paused' : state.mode;
    state.mode = 'help';
  }
  sound.play({ type: 'click' });
  syncOverlays();
}

function togglePause() {
  if (state.mode === 'playing') state.mode = 'paused';
  else if (state.mode === 'paused') state.mode = 'playing';
  else return;
  sound.play({ type: 'click' });
  syncOverlays();
}

function toggleMute() {
  userInteracted();
  state.muted = !state.muted;
  sound.setMuted(state.muted);
  syncOverlays();
}

function backToBriefing() {
  state.mode = 'title';
  state.course = null;
  endPanelFilledFor = '';
  sound.play({ type: 'click' });
  syncOverlays();
}

const input = createInput(canvas, (action) => {
  if (action === 'interact') userInteracted();
  else if (action === 'help') toggleHelp();
  else if (action === 'pause') togglePause();
  else if (action === 'mute') toggleMute();
  else if (action === 'confirm') {
    if (state.mode === 'title') beginRun();
    else if (state.mode === 'victory' || state.mode === 'defeat') beginRun();
  }
});

// Briefing choices.
document.querySelectorAll('#difficulty-row .choice').forEach((button) => {
  button.addEventListener('click', () => {
    userInteracted();
    state.difficulty = button.dataset.difficulty;
    document.querySelectorAll('#difficulty-row .choice').forEach((b) => {
      b.classList.toggle('is-selected', b === button);
    });
    state.course = null; // attract flight rebuilds with the new course
    sound.play({ type: 'click' });
  });
});
document.querySelectorAll('#color-row .swatch').forEach((button) => {
  button.addEventListener('click', () => {
    userInteracted();
    state.color = button.dataset.color;
    document.querySelectorAll('#color-row .swatch').forEach((b) => {
      b.classList.toggle('is-selected', b === button);
    });
    sound.play({ type: 'click' });
  });
});

document.getElementById('btn-start').addEventListener('click', beginRun);
document.getElementById('btn-help-title').addEventListener('click', toggleHelp);
document.getElementById('btn-help').addEventListener('click', toggleHelp);
document.getElementById('btn-help-close').addEventListener('click', toggleHelp);
document.getElementById('btn-pause').addEventListener('click', togglePause);
document.getElementById('btn-resume').addEventListener('click', togglePause);
document.getElementById('btn-restart-pause').addEventListener('click', beginRun);
document.getElementById('btn-quit-pause').addEventListener('click', backToBriefing);
document.getElementById('btn-rematch').addEventListener('click', beginRun);
document.getElementById('btn-change').addEventListener('click', backToBriefing);
els.mute.addEventListener('click', toggleMute);

// --- frame loop ------------------------------------------------------------------------

let lastStamp = performance.now();
let toastShown = '';

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastStamp) / 1000;
  lastStamp = now;
  dt = Math.min(dt, 0.05);
  if (state.shot) dt = 0; // frozen frame for screenshots

  input.tick(dt);
  const events = [];
  if (dt > 0) update(state, input, dt, events);

  for (const event of events) {
    sound.play(event);
    if (event.type === 'victory' || event.type === 'defeat') syncOverlays();
  }
  if (state.warningTimer > 0 && state.mode === 'playing') {
    sound.warningBeep(state.time);
  }
  sound.update(state);

  drawScene(ctx, state, viewW, viewH);
  drawHud(ctx, state, viewW, viewH);

  // Toast element mirrors engine announcements.
  const toastText = state.toastTimer > 0 ? state.toast : '';
  if (toastText !== toastShown) {
    toastShown = toastText;
    els.toast.textContent = toastText;
    els.toast.classList.toggle('show', Boolean(toastText));
  }
}

// --- boot -------------------------------------------------------------------------------

const shot = shotFromUrl(window.location.search);
if (shot) {
  applyShot(state, shot);
  // Reflect the seeded choices in the briefing controls.
  document.querySelectorAll('#difficulty-row .choice').forEach((b) => {
    b.classList.toggle('is-selected', b.dataset.difficulty === state.difficulty);
  });
  document.querySelectorAll('#color-row .swatch').forEach((b) => {
    b.classList.toggle('is-selected', b.dataset.color === state.color);
  });
}
syncOverlays();
requestAnimationFrame(frame);

// Test / playtest hook: lets an automated pilot read the engine and place
// the Kestrel for landing practice. End states still come from the engine.
window.__skyward = {
  state,
  describe: () => describeState(state),
  start: (difficulty, color) => {
    if (difficulty) state.difficulty = difficulty;
    if (color) state.color = color;
    beginRun();
    return describeState(state);
  },
  // Skip the rings and set up on final approach, through engine state.
  setupLanding: () => {
    if (state.mode !== 'playing') beginRun();
    state.course.rings.forEach((ring) => {
      ring.state = 'passed';
    });
    state.ringsPassed = state.course.rings.length;
    state.phase = 'landing';
    state.leg = 2;
    Object.assign(state.plane, {
      x: 4, y: 68, z: 9950, heading: 0, bank: 0, pitch: -0.2,
      climbRate: -3.2, speed: 45, throttle: 0.32, gearDown: true,
    });
    syncOverlays();
    return describeState(state);
  },
  teleportToNextRing: (distance = 320) => {
    const ring = state.course?.rings.find((r) => r.state === 'next');
    if (!ring) return describeState(state);
    Object.assign(state.plane, {
      x: ring.x - ring.dirX * distance,
      y: ring.y,
      z: ring.z - ring.dirZ * distance,
      heading: Math.atan2(ring.dirX, ring.dirZ),
      bank: 0,
      pitch: 0,
      climbRate: 0,
    });
    return describeState(state);
  },
};

})();
