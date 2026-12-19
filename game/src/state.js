// Skyward Post — game state and the flight engine. One state object is
// created at boot and mutated by update(); the renderer and HUD only read
// it. Gameplay moments are reported as events so sound and toasts stay out
// of the physics.

window.Skyward = window.Skyward || {};
(() => {
const {
  DAMAGE, DIFFICULTIES, LEGS, RUNWAY, SCORING, WORLD,
  angleDelta, clamp, headingDeg, lerp, msToKnots,
  buildBoats, buildClouds, buildCourse, buildTown, terrainHeight,
} = window.Skyward;

function createState() {
  return {
    mode: 'title', // title | playing | paused | help | victory | defeat
    helpReturn: 'title',
    difficulty: 'normal',
    color: 'cream',
    muted: false,
    shot: null, // screenshot seed name, when set the clock is frozen
    time: 0, // seconds since boot, drives animation
    runTime: 0, // seconds since take-off
    plane: freshPlane(),
    course: null,
    town: buildTown(),
    clouds: buildClouds(),
    boats: buildBoats(),
    score: 0,
    combo: 0,
    comboTimer: 0,
    ringsPassed: 0,
    ringsMissed: 0,
    fuel: 100,
    hull: 100,
    leg: 0,
    phase: 'rings', // rings | landing | done
    invulnerable: 0,
    shake: 0,
    flash: 0,
    flashColor: '255,90,60',
    windGust: 0,
    warning: '',
    warningTimer: 0,
    toast: '',
    toastTimer: 0,
    particles: [],
    endReason: '',
    endTitle: '',
    landingQuality: '',
    finalStats: null,
    attractZ: 0,
  };
}

function freshPlane() {
  return {
    x: WORLD.startX,
    y: WORLD.startY,
    z: WORLD.startZ,
    heading: WORLD.startHeading,
    bank: 0,
    pitch: 0, // visual pitch, -1 dive .. 1 climb
    climbRate: 0, // m/s
    speed: WORLD.cruiseSpeed,
    throttle: 0.62,
    propAngle: 0,
    gearDown: false,
    landed: false,
    crashed: false,
  };
}

// Begin a fresh run. Also used for restart / rematch.
function startRun(state, difficulty = state.difficulty, color = state.color) {
  state.difficulty = difficulty;
  state.color = color;
  state.plane = freshPlane();
  state.course = buildCourse(difficulty);
  state.score = 0;
  state.combo = 0;
  state.comboTimer = 0;
  state.ringsPassed = 0;
  state.ringsMissed = 0;
  state.fuel = 100;
  state.hull = 100;
  state.leg = 0;
  state.phase = 'rings';
  state.runTime = 0;
  state.invulnerable = 0;
  state.shake = 0;
  state.flash = 0;
  state.warning = '';
  state.warningTimer = 0;
  state.particles = [];
  state.endReason = '';
  state.endTitle = '';
  state.landingQuality = '';
  state.finalStats = null;
  state.mode = 'playing';
  announce(state, `${LEGS[0].name} — ${LEGS[0].brief}`);
  return state;
}

function announce(state, text, seconds = 3.4) {
  state.toast = text;
  state.toastTimer = seconds;
}

function warn(state, text) {
  state.warning = text;
  state.warningTimer = 2.2;
}

function nextRing(state) {
  if (!state.course) return null;
  return state.course.rings.find((r) => r.state === 'next') ?? null;
}

// Where the guidance arrow should point right now.
function currentTarget(state) {
  if (state.phase === 'landing') {
    return { x: RUNWAY.x, y: 26, z: RUNWAY.thresholdZ + 320, landing: true };
  }
  const ring = nextRing(state);
  return ring ? { x: ring.x, y: ring.y, z: ring.z, ring } : null;
}

function duskFactor(state) {
  // Light follows the route: dawn on the coast, dusk over the harbour.
  const z = state.plane.z;
  if (z < 4200) return lerp(0, 0.3, clamp(z / 4200, 0, 1));
  if (z < 8300) return lerp(0.3, 0.62, (z - 4200) / 4100);
  return lerp(0.62, 1, clamp((z - 8300) / 2400, 0, 1));
}

// --- per-frame update -----------------------------------------------------

function update(state, input, dt, events) {
  state.time += dt;
  if (state.toastTimer > 0) state.toastTimer -= dt;
  if (state.warningTimer > 0) state.warningTimer -= dt;
  if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.4);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.8);
  updateParticles(state, dt);
  driftScenery(state, dt);

  if (state.mode === 'title') {
    updateAttract(state, dt);
    return;
  }
  if (state.mode !== 'playing') {
    // Victory / defeat: let the propeller wind down, world keeps breathing.
    state.plane.propAngle += dt * (state.mode === 'victory' ? 6 : 1.5);
    return;
  }

  state.runTime += dt;
  if (state.invulnerable > 0) state.invulnerable -= dt;
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 0;
  }

  const diff = DIFFICULTIES[state.difficulty];
  flyPlane(state, input, dt, diff, events);
  updateCourse(state, dt, diff, events);
  checkObstacles(state, diff, events);
  checkGround(state, events);
  burnFuel(state, input, dt, diff, events);
}

// Title-screen attract flight: a gentle scenic circuit over the coast so
// the briefing panel sits over a living world.
function updateAttract(state, dt) {
  const p = state.plane;
  state.attractZ += dt * 34;
  const z = -250 + (state.attractZ % 5200);
  p.z = z;
  p.x = -190 + Math.sin(z * 0.0009) * 240;
  p.y = 178 + Math.sin(state.time * 0.35) * 16;
  p.heading = Math.cos(z * 0.0009) * 0.32;
  p.bank = Math.sin(state.time * 0.5) * 0.16;
  p.pitch = Math.sin(state.time * 0.35 + 0.6) * 0.08;
  p.speed = WORLD.cruiseSpeed;
  p.propAngle += dt * 42;
  if (!state.course) state.course = buildCourse(state.difficulty);
}

function driftScenery(state, dt) {
  for (const cloud of state.clouds) {
    cloud.x += cloud.drift * dt;
    if (cloud.x > 1900) cloud.x = -1700;
  }
  if (!state.course) return;
  for (const storm of state.course.storms) {
    storm.x = storm.baseX + Math.sin(state.time * 0.05 + storm.driftPhase) * storm.driftAmp;
    storm.lightning -= dt;
    if (storm.lightning < -0.12) storm.lightning = 2.5 + Math.random() * 4;
  }
  for (const flock of state.course.birds) {
    flock.x += flock.dir * flock.speed * dt;
    flock.y += Math.sin(state.time * 1.7 + flock.phase) * dt * 2.2;
    if (flock.x > 1100) flock.dir = -1;
    if (flock.x < -1100) flock.dir = 1;
    if (flock.scattered > 0) flock.scattered = Math.max(0, flock.scattered - dt);
  }
}

function flyPlane(state, input, dt, diff, events) {
  const p = state.plane;

  // --- steering: keys and mouse blend into bank / pitch targets.
  let bankTarget = 0;
  let pitchTarget = 0;
  if (input.left) bankTarget -= 1;
  if (input.right) bankTarget += 1;
  if (input.climb) pitchTarget += 1;
  if (input.dive) pitchTarget -= 1;
  if (input.pointerActive) {
    bankTarget += clamp(input.pointerX * 1.25, -1, 1);
    pitchTarget += clamp(-input.pointerY * 1.15, -1, 1);
  }
  bankTarget = clamp(bankTarget, -1, 1);
  pitchTarget = clamp(pitchTarget, -1, 1);

  // Wind gusts shove the wings around; worse on Storm Post and near storms.
  const gustBase = Math.sin(state.time * 0.7) * 0.5 + Math.sin(state.time * 1.9 + 2) * 0.3;
  state.windGust = gustBase * diff.wind;
  const gustRoll = state.windGust * 0.022;

  const bankGoal = bankTarget * WORLD.maxBank + gustRoll;
  p.bank += (bankGoal - p.bank) * Math.min(1, dt * 4.2);
  p.pitch += (pitchTarget - p.pitch) * Math.min(1, dt * 3.4);

  // --- speed: boost / brake / drag toward cruise, climbing costs speed.
  let speedGoal = WORLD.cruiseSpeed;
  if (input.boost) speedGoal = WORLD.boostSpeed;
  if (input.brake) speedGoal = WORLD.brakeSpeed;
  speedGoal -= p.pitch * 7;
  p.speed += (speedGoal - p.speed) * Math.min(1, dt * (input.brake ? 1.5 : 0.85));
  p.speed = clamp(p.speed, WORLD.minSpeed, WORLD.maxSpeed);
  p.throttle = clamp((p.speed - WORLD.minSpeed) / (WORLD.maxSpeed - WORLD.minSpeed), 0.08, 1);

  // --- heading from bank; a stalled wing barely turns.
  const authority = clamp((p.speed - 26) / 30, 0.25, 1);
  p.heading += Math.sin(p.bank) * WORLD.turnRate * authority * dt;

  // --- vertical: pitch sets climb, low speed and the ceiling fight back.
  let climb = p.pitch > 0 ? p.pitch * WORLD.maxClimb : p.pitch * -WORLD.maxSink;
  if (p.speed < WORLD.stallSpeed + 6) {
    climb -= (WORLD.stallSpeed + 6 - p.speed) * 0.85;
    if (p.speed < WORLD.stallSpeed) warn(state, 'STALL — dive to regain speed!');
  }
  if (p.y > WORLD.ceiling) climb -= (p.y - WORLD.ceiling) * 0.08;
  p.climbRate += (climb - p.climbRate) * Math.min(1, dt * 3);

  // --- integrate position, plus a sideways push from the gust.
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  p.x += fx * p.speed * dt + state.windGust * 0.35 * dt;
  p.z += fz * p.speed * dt;
  p.y += p.climbRate * dt;
  p.y = Math.max(p.y, 2);
  p.propAngle += dt * (26 + p.throttle * 46);

  // Landing gear comes down on the final approach.
  p.gearDown = state.phase === 'landing' && p.y < 190;

  // Exhaust puffs, denser under boost.
  if (Math.random() < dt * (input.boost ? 26 : 10)) {
    spawnParticle(state, {
      x: p.x - fx * 9,
      y: p.y - 1.5,
      z: p.z - fz * 9,
      vx: -fx * 6 + (Math.random() - 0.5) * 2,
      vy: 1.2,
      vz: -fz * 6 + (Math.random() - 0.5) * 2,
      life: 0.9,
      size: 2.2,
      kind: 'exhaust',
    });
  }

  if (state.phase === 'landing') checkLanding(state, events);
}

function updateCourse(state, dt, diff, events) {
  const p = state.plane;
  for (const ring of state.course.rings) {
    if (ring.flash > 0) ring.flash = Math.max(0, ring.flash - dt * 1.6);
    // Later rings sway gently; the one you are aiming at sways most.
    if (ring.swayAmp > 0 && ring.state === 'next') {
      const sway = Math.sin(state.time * 0.9 + ring.swayPhase) * ring.swayAmp;
      ring.x = ring.baseX + sway * ring.dirZ;
      ring.y = ring.baseY + Math.cos(state.time * 0.7 + ring.swayPhase) * ring.swayAmp * 0.45;
    }
  }

  const ring = nextRing(state);
  if (!ring || state.phase !== 'rings') return;

  const dist = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
  if (dist < ring.radius) {
    collectRing(state, ring, dist, diff, events);
    return;
  }

  // Sailed well past the ring without threading it: it counts as missed
  // and the route moves on, so one mistake never ends the run.
  const along = (p.x - ring.x) * ring.dirX + (p.z - ring.z) * ring.dirZ;
  if (along > 260 && dist > ring.radius * 1.6) {
    ring.state = 'missed';
    state.ringsMissed += 1;
    state.combo = 0;
    state.comboTimer = 0;
    state.score = Math.max(0, state.score - SCORING.missedPenalty);
    announce(state, 'Ring missed — keep to the route!', 2.4);
    events.push({ type: 'missed' });
    advanceRoute(state, events);
  }
}

function collectRing(state, ring, dist, diff, events) {
  ring.state = 'passed';
  ring.flash = 1;
  state.ringsPassed += 1;
  state.combo += 1;
  state.comboTimer = SCORING.comboWindow;

  const multiplier = Math.min(
    SCORING.comboCap,
    1 + (state.combo - 1) * SCORING.comboStep,
  );
  const centre = 1 - clamp(dist / ring.radius, 0, 1);
  let gained = (ring.fuel ? SCORING.fuelRingBase : SCORING.ringBase) +
    Math.round(SCORING.centreBonus * centre);
  gained = Math.round(gained * multiplier * diff.scoreScale);
  state.score += gained;

  if (ring.fuel) {
    state.fuel = clamp(state.fuel + diff.fuelRingBonus, 0, 100);
    announce(state, `Fuel ring +${diff.fuelRingBonus} · +${gained} pts`, 2.6);
  } else if (state.combo >= 3) {
    announce(state, `Combo ×${multiplier.toFixed(2)} · +${gained} pts`, 2.2);
  } else {
    announce(state, `Ring threaded · +${gained} pts`, 2.0);
  }
  events.push({ type: ring.fuel ? 'fuelRing' : 'ring', combo: state.combo });

  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    spawnParticle(state, {
      x: ring.x + Math.cos(a) * ring.radius * 0.8,
      y: ring.y + Math.sin(a) * ring.radius * 0.8,
      z: ring.z,
      vx: Math.cos(a) * 9,
      vy: Math.sin(a) * 9,
      vz: (Math.random() - 0.5) * 6,
      life: 0.8,
      size: 2.6,
      kind: ring.fuel ? 'amber' : 'spark',
    });
  }

  advanceRoute(state, events);
}

function advanceRoute(state, events) {
  const next = state.course.rings.find((r) => r.state === 'waiting');
  if (next) {
    next.state = 'next';
    if (next.leg !== state.leg) {
      state.leg = next.leg;
      announce(state, `${LEGS[state.leg].name} — ${LEGS[state.leg].brief}`, 4);
      events.push({ type: 'leg', leg: state.leg });
    }
    return;
  }
  // Every ring resolved: bring her home.
  state.phase = 'landing';
  state.leg = 2;
  announce(state, 'Final approach — line up on the runway lights and land gently.', 5);
  events.push({ type: 'landingPhase' });
}

function damage(state, amount, reason, events) {
  if (state.invulnerable > 0 || state.mode !== 'playing') return;
  const diff = DIFFICULTIES[state.difficulty];
  state.hull = Math.max(0, state.hull - amount * diff.hullDamageScale);
  state.invulnerable = DAMAGE.invulnerableSeconds;
  state.shake = Math.min(1, 0.45 + amount / 30);
  state.flash = 0.85;
  state.flashColor = '255,90,60';
  state.combo = 0;
  warn(state, reason);
  events.push({ type: 'hit', amount });
  if (state.hull <= 0) {
    endRun(state, false, 'The Kestrel came apart', 'Hull damage finally told — the mail went down with her over Route 7.', events);
  }
}

function checkObstacles(state, diff, events) {
  const p = state.plane;

  for (const storm of state.course.storms) {
    const dist = Math.hypot(p.x - storm.x, (p.y - storm.y) * 1.4, p.z - storm.z);
    if (dist < storm.radius) {
      p.bank += (Math.random() - 0.5) * 0.12;
      state.shake = Math.max(state.shake, 0.5);
      damage(state, DAMAGE.storm, 'Storm cell! Hail is tearing at the wings!', events);
    } else if (dist < storm.radius * 1.7) {
      state.shake = Math.max(state.shake, 0.18);
      warn(state, 'Turbulence — storm cell close by');
    }
  }

  for (const flock of state.course.birds) {
    const dist = Math.hypot(p.x - flock.x, p.y - flock.y, p.z - flock.z);
    if (dist < flock.radius) {
      flock.scattered = 2.5;
      damage(state, DAMAGE.bird, 'Bird strike! Feathers everywhere!', events);
      for (let i = 0; i < 12; i++) {
        spawnParticle(state, {
          x: p.x, y: p.y, z: p.z,
          vx: (Math.random() - 0.5) * 14,
          vy: Math.random() * 6,
          vz: (Math.random() - 0.5) * 14,
          life: 1.1, size: 2, kind: 'feather',
        });
      }
    }
  }

  for (const mast of state.course.masts) {
    const horizontal = Math.hypot(p.x - mast.x, p.z - mast.z);
    if (horizontal < mast.radius && p.y < mast.groundY + mast.height) {
      damage(state, DAMAGE.mast, 'Radio mast! You clipped the aerial!', events);
      p.x += (p.x - mast.x) * 0.6 + 6;
    }
  }
}

function checkGround(state, events) {
  const p = state.plane;
  if (state.mode !== 'playing') return;
  const ground = terrainHeight(p.x, p.z);
  const clearance = p.y - ground;

  if (clearance < 26 && state.phase !== 'landing') {
    warn(state, ground <= 0.5 ? 'Too low over the water!' : 'Terrain — pull up!');
  }

  if (clearance <= 3) {
    if (state.phase === 'landing') {
      judgeTouchdown(state, events);
    } else if (ground <= 0.5) {
      endRun(state, false, 'Ditched at sea', 'The Kestrel settled onto the dawn water. The mail is soggy, the pilot is swimming.', events);
    } else {
      endRun(state, false, 'Into the hillside', 'The route ended in the terrain. Watch the altimeter and give the ground its respect.', events);
    }
  }
}

function checkLanding(state, events) {
  const p = state.plane;
  // Overshot the whole strip without touching down.
  if (p.z > RUNWAY.endZ + 650 && Math.abs(p.x) < 500) {
    endRun(state, false, 'Overshot the field', 'You sailed past the harbour strip with the town waking below. No second circuit on this fuel.', events);
  }
}

// Touchdown judgement, called the moment the wheels meet the ground.
function judgeTouchdown(state, events = []) {
  const p = state.plane;
  const knots = msToKnots(p.speed);
  const headingError = Math.abs(angleDelta(RUNWAY.heading, p.heading));
  const onStrip = Math.abs(p.x - RUNWAY.x) <= RUNWAY.halfWidth &&
    p.z >= RUNWAY.thresholdZ - 60 && p.z <= RUNWAY.endZ;
  const gentle = p.climbRate >= RUNWAY.maxDescent;
  const slowEnough = knots <= RUNWAY.maxTouchdownKnots;
  const aligned = headingError <= RUNWAY.maxHeadingError;

  if (!onStrip) {
    endRun(state, false, 'Off the strip', 'Touchdown in the rough beside the runway tore the gear away. Line up on the approach lights next time.', events);
    return;
  }
  if (!gentle) {
    endRun(state, false, 'Too steep', `You arrived at ${Math.abs(Math.round(p.climbRate * 196.85))} ft/min. The Kestrel's gear folded like paper.`, events);
    return;
  }
  if (!slowEnough) {
    endRun(state, false, 'Too fast', `Touchdown at ${Math.round(knots)} kt ran out of runway. Brake with Space on final.`, events);
    return;
  }
  if (!aligned) {
    endRun(state, false, 'Ground loop', 'Touching down sideways swung the Kestrel around in a cloud of harbour dust.', events);
    return;
  }

  const smooth = p.climbRate >= -2.6 && knots <= 82 && Math.abs(p.x) < 16;
  state.landingQuality = smooth ? 'Greased it on' : 'Firm but fair';
  p.landed = true;
  p.y = terrainHeight(p.x, p.z) + 3;
  p.bank = 0;
  p.pitch = 0;
  state.score += SCORING.landingBonus + (smooth ? SCORING.smoothLandingBonus : 0);
  endRun(
    state,
    true,
    'Mail delivered!',
    smooth
      ? 'A greaser of a landing as the harbour lights blink out. Every letter home before breakfast.'
      : 'Down safe on the harbour strip. The town wakes to fresh post and a slightly bent Kestrel.',
    events,
  );
}

function burnFuel(state, input, dt, diff, events) {
  const burn = diff.fuelDrain * (input.boost ? 2.1 : input.brake ? 0.55 : 1) *
    (0.7 + state.plane.throttle * 0.6);
  state.fuel = Math.max(0, state.fuel - burn * dt);
  if (state.fuel < 22 && state.fuel > 0) {
    warn(state, 'Fuel low — find an amber ring!');
  }
  if (state.fuel <= 0 && state.mode === 'playing') {
    endRun(state, false, 'Out of fuel', 'The engine coughed, sighed and stopped. Glide her somewhere soft, postie.', events);
  }
}

function endRun(state, won, title, reason, events = []) {
  if (state.mode === 'victory' || state.mode === 'defeat') return;
  state.mode = won ? 'victory' : 'defeat';
  state.phase = 'done';
  state.endTitle = title;
  state.endReason = reason;
  if (!won) {
    state.plane.crashed = true;
    state.shake = 1;
    state.flash = 1;
    state.flashColor = '255,70,40';
  }
  state.finalStats = computeStats(state, won);
  events.push({ type: won ? 'victory' : 'defeat' });
}

function computeStats(state, won) {
  const diff = DIFFICULTIES[state.difficulty];
  const totalRings = state.course ? state.course.rings.length : 0;
  let bonus = 0;
  if (won) {
    bonus += Math.round(state.hull * SCORING.hullBonusPerPoint);
    bonus += Math.round(state.fuel * SCORING.fuelBonusPerPoint);
    const timeBonus = Math.max(0, Math.round((diff.parTime - state.runTime) * 2));
    bonus += timeBonus;
  }
  const finalScore = state.score + bonus;
  const ratio = totalRings ? state.ringsPassed / totalRings : 0;
  let grade = 'C';
  if (won && ratio >= 0.94 && state.hull >= 70) grade = 'S';
  else if (won && ratio >= 0.78) grade = 'A';
  else if (won || ratio >= 0.6) grade = 'B';
  return {
    won,
    score: state.score,
    bonus,
    finalScore,
    ringsPassed: state.ringsPassed,
    ringsMissed: state.ringsMissed,
    totalRings,
    time: state.runTime,
    hull: Math.round(state.hull),
    fuel: Math.round(state.fuel),
    grade,
    difficulty: diff.name,
    landingQuality: state.landingQuality,
  };
}

// --- particles --------------------------------------------------------------

function spawnParticle(state, particle) {
  if (state.particles.length > 420) state.particles.shift();
  state.particles.push({ age: 0, ...particle });
}

function updateParticles(state, dt) {
  for (const particle of state.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    if (particle.kind === 'feather') particle.vy -= dt * 3;
    if (particle.kind === 'exhaust') particle.vy += dt * 1.5;
  }
  state.particles = state.particles.filter((p) => p.age < p.life);
}

// A readable one-line summary, used by the test hook and end panel.
function describeState(state) {
  const p = state.plane;
  return {
    mode: state.mode,
    phase: state.phase,
    leg: state.leg,
    score: state.score,
    combo: state.combo,
    ringsPassed: state.ringsPassed,
    ringsMissed: state.ringsMissed,
    fuel: Math.round(state.fuel),
    hull: Math.round(state.hull),
    altitudeFt: Math.round(p.y * 3.28084),
    speedKt: Math.round(msToKnots(p.speed)),
    headingDeg: Math.round(headingDeg(p.heading)),
    x: Math.round(p.x),
    y: Math.round(p.y),
    z: Math.round(p.z),
  };
}

Object.assign(window.Skyward, {
  createState, startRun, announce, nextRing, currentTarget, duskFactor,
  update, judgeTouchdown, endRun, computeStats, spawnParticle, describeState,
});
})();
