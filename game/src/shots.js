// Skyward Post — screenshot seeds. Opening the game with ?shot=title,
// ?shot=play, ?shot=landing, ?shot=victory or ?shot=defeat places the real
// engine in that exact moment — same state, same renderer, same HUD — with
// the clock frozen so the frame is stable to capture.

window.Skyward = window.Skyward || {};
(() => {
const { RUNWAY, announce, computeStats, startRun } = window.Skyward;

const SHOT_NAMES = ['title', 'play', 'landing', 'victory', 'defeat'];

function shotFromUrl(search) {
  const params = new URLSearchParams(search);
  const name = params.get('shot');
  return SHOT_NAMES.includes(name) ? name : null;
}

function applyShot(state, name) {
  state.shot = name;
  switch (name) {
    case 'title':
      seedTitle(state);
      break;
    case 'play':
      seedPlay(state);
      break;
    case 'landing':
      seedLanding(state);
      break;
    case 'victory':
      seedVictory(state);
      break;
    case 'defeat':
      seedDefeat(state);
      break;
    default:
      break;
  }
  return state;
}

// The cover: briefing panel over a dawn coast, Kestrel banking gently.
function seedTitle(state) {
  state.mode = 'title';
  state.difficulty = 'normal';
  state.color = 'cream';
  state.time = 12.4;
  state.attractZ = 950;
  const p = state.plane;
  p.x = -260;
  p.y = 192;
  p.z = 700;
  p.heading = 0.1;
  p.bank = 0.22;
  p.pitch = 0.05;
  p.speed = 62;
  p.throttle = 0.62;
  p.propAngle = 0.7;
  if (!state.course) startRun(state, 'normal', 'cream');
  state.mode = 'title';
  // Put the plane back after startRun reset it.
  Object.assign(state.plane, p);
  state.toastTimer = 0;
}

// Mid-flight on the coast: ring ahead, combo alive, instruments lit.
function seedPlay(state) {
  startRun(state, 'normal', 'teal');
  state.time = 38.2;
  state.runTime = 47;
  state.score = 1450;
  state.combo = 4;
  state.comboTimer = 9;
  state.ringsPassed = 3;
  state.fuel = 78;
  state.hull = 92;
  // First three rings done; the fourth is dead ahead.
  state.course.rings.forEach((ring, i) => {
    if (i < 3) ring.state = 'passed';
    else if (i === 3) ring.state = 'next';
    else ring.state = 'waiting';
  });
  const target = state.course.rings[3];
  const p = state.plane;
  p.x = target.x - 26;
  p.y = target.y + 6;
  p.z = target.z - 430;
  p.heading = Math.atan2(target.x - p.x, target.z - p.z);
  p.bank = 0.18;
  p.pitch = 0.04;
  p.speed = 66;
  p.throttle = 0.7;
  p.propAngle = 1.9;
  announce(state, 'Combo ×1.75 · +315 pts', 99);
}

// On final: runway lights ahead, gear down, checks on screen.
function seedLanding(state) {
  startRun(state, 'normal', 'cream');
  state.time = 164.6;
  state.runTime = 196;
  state.score = 3900;
  state.ringsPassed = 16;
  state.ringsMissed = 2;
  state.fuel = 34;
  state.hull = 81;
  state.leg = 2;
  state.phase = 'landing';
  state.course.rings.forEach((ring) => {
    ring.state = 'passed';
  });
  const p = state.plane;
  p.x = 9;
  p.y = 74;
  p.z = RUNWAY.thresholdZ - 1180;
  p.heading = 0.02;
  p.bank = -0.05;
  p.pitch = -0.22;
  p.climbRate = -3.4;
  p.speed = 46;
  p.throttle = 0.34;
  p.gearDown = true;
  p.propAngle = 2.6;
  announce(state, 'Final approach — line up on the runway lights and land gently.', 99);
}

// Delivery report over the harbour strip at dusk.
function seedVictory(state) {
  seedLanding(state);
  const p = state.plane;
  p.x = 2;
  p.y = 7;
  p.z = RUNWAY.thresholdZ + 620;
  p.heading = 0;
  p.bank = 0;
  p.pitch = 0;
  p.climbRate = 0;
  p.speed = 12;
  p.throttle = 0.08;
  p.gearDown = true;
  p.landed = true;
  state.mode = 'victory';
  state.phase = 'done';
  state.score = 4400;
  state.ringsPassed = 17;
  state.ringsMissed = 1;
  state.runTime = 228;
  state.fuel = 29;
  state.hull = 81;
  state.landingQuality = 'Greased it on';
  state.endTitle = 'Mail delivered!';
  state.endReason =
    'A greaser of a landing as the harbour lights blink out. Every letter home before breakfast.';
  state.finalStats = computeStats(state, true);
  state.toastTimer = 0;
}

function seedDefeat(state) {
  startRun(state, 'hard', 'sunset');
  state.time = 96.3;
  state.runTime = 88;
  state.score = 1200;
  state.ringsPassed = 7;
  state.ringsMissed = 1;
  state.fuel = 41;
  state.hull = 0;
  state.leg = 1;
  state.course.rings.forEach((ring, i) => {
    ring.state = i < 7 ? 'passed' : i === 7 ? 'next' : 'waiting';
  });
  const p = state.plane;
  p.x = 430;
  p.y = 150;
  p.z = 5900;
  p.heading = 0.3;
  p.bank = 0.7;
  p.pitch = -0.4;
  p.speed = 54;
  p.throttle = 0.4;
  p.crashed = true;
  state.mode = 'defeat';
  state.phase = 'done';
  state.endTitle = 'The Kestrel came apart';
  state.endReason = 'Hull damage finally told — the mail went down with her over Route 7.';
  state.finalStats = computeStats(state, false);
  state.toastTimer = 0;
}

Object.assign(window.Skyward, { SHOT_NAMES, shotFromUrl, applyShot });
})();
