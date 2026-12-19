// Skyward Post — the cockpit. A lit instrument panel along the bottom of
// the frame (altimeter, airspeed, compass tape, artificial horizon, fuel
// and hull bars), big ALT / SPEED / HDG readouts, route progress, score
// and the guidance arrow that always points at the next ring.

window.Skyward = window.Skyward || {};
(() => {
const {
  LEGS, RUNWAY, clamp, formatTime, headingDeg, lerp, metresToFeet, msToKnots,
  currentTarget, nextRing, makeCamera, projectPoint, terrainHeight,
} = window.Skyward;

const PANEL_H = 148;

function drawHud(ctx, state, w, h) {
  if (state.mode === 'title') return;
  drawTopBar(ctx, state, w);
  drawGuidanceArrow(ctx, state, w, h);
  drawCockpit(ctx, state, w, h);
  if (state.warningTimer > 0 && state.warning) drawWarning(ctx, state, w, h);
  if (state.phase === 'landing' && state.mode === 'playing') {
    drawLandingGuide(ctx, state, w, h);
  }
}

// --- top bar: leg, score, combo, timer, rings --------------------------------

function drawTopBar(ctx, state, w) {
  ctx.save();
  const barH = 58;
  const grad = ctx.createLinearGradient(0, 0, 0, barH + 26);
  grad.addColorStop(0, 'rgba(10,16,30,0.78)');
  grad.addColorStop(1, 'rgba(10,16,30,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, barH + 26);

  ctx.textBaseline = 'middle';

  // Leg name, left.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffc46e';
  ctx.font = '700 13px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(state.phase === 'landing' ? 'FINAL APPROACH' : LEGS[state.leg].name.toUpperCase(), 22, 20);
  ctx.fillStyle = 'rgba(246,239,224,0.85)';
  ctx.font = '600 13px "Avenir Next", system-ui, sans-serif';
  const ring = nextRing(state);
  const objective = state.phase === 'landing'
    ? 'Land on the harbour strip'
    : ring
      ? `Ring ${ring.index + 1} of ${state.course.rings.length}${ring.fuel ? ' · fuel ring' : ''}`
      : '';
  ctx.fillText(objective, 22, 42);

  // Score, centre.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e6';
  ctx.font = '800 30px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(state.score.toLocaleString('en-GB'), w / 2, 24);
  ctx.font = '700 11px "Avenir Next", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(246,239,224,0.75)';
  ctx.fillText('SCORE', w / 2, 47);
  if (state.combo >= 2) {
    const mult = Math.min(2.5, 1 + (state.combo - 1) * 0.25);
    const pulse = 1 + Math.sin(state.time * 6) * 0.05;
    ctx.save();
    ctx.translate(w / 2 + 108, 24);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#7dff9a';
    ctx.font = '800 19px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(`COMBO ×${mult.toFixed(2)}`, 0, 0);
    ctx.restore();
    // Combo fuse.
    ctx.fillStyle = 'rgba(125,255,154,0.25)';
    ctx.fillRect(w / 2 + 58, 40, 100, 4);
    ctx.fillStyle = '#7dff9a';
    ctx.fillRect(w / 2 + 58, 40, 100 * clamp(state.comboTimer / 14, 0, 1), 4);
  }

  // Timer and ring tally, right (clear of the corner buttons).
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff7e6';
  ctx.font = '800 26px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(formatTime(state.runTime), w - 168, 24);
  ctx.font = '600 13px "Avenir Next", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(246,239,224,0.85)';
  const total = state.course ? state.course.rings.length : 0;
  ctx.fillText(`⭕ ${state.ringsPassed}/${total} rings`, w - 168, 45);

  drawRouteProgress(ctx, state, w);
  ctx.restore();
}

// A slim route strip: coast, canyon, harbour, runway — with the Kestrel on it.
function drawRouteProgress(ctx, state, w) {
  const x0 = w * 0.3;
  const x1 = w * 0.7;
  const y = 66;
  ctx.fillStyle = 'rgba(10,16,30,0.45)';
  ctx.beginPath();
  ctx.roundRect(x0 - 10, y - 9, x1 - x0 + 20, 26, 13);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const stops = [
    { z: 0, label: 'Coast' },
    { z: 4500, label: 'Canyon' },
    { z: 8400, label: 'Harbour' },
    { z: RUNWAY.thresholdZ, label: '🛬' },
  ];
  const zMax = RUNWAY.endZ;
  ctx.font = '600 10.5px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const stop of stops) {
    const sx = lerp(x0, x1, clamp(stop.z / zMax, 0, 1));
    ctx.fillStyle = state.plane.z >= stop.z ? '#ffc46e' : 'rgba(246,239,224,0.55)';
    ctx.beginPath();
    ctx.arc(sx, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(stop.label, clamp(sx, x0 + 16, x1 - 16), y + 13);
  }
  ctx.strokeStyle = 'rgba(246,239,224,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
  const px = lerp(x0, x1, clamp(state.plane.z / zMax, 0, 1));
  ctx.strokeStyle = '#ffc46e';
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(px, y);
  ctx.stroke();
  ctx.fillStyle = '#fff7e6';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('✈', px, y - 1);
}

// --- guidance arrow -------------------------------------------------------------

function drawGuidanceArrow(ctx, state, w, h) {
  if (state.mode !== 'playing') return;
  const target = currentTarget(state);
  if (!target) return;
  const cam = makeCamera(state, w, h);
  const pt = projectPoint(cam, target.x, target.y, target.z);
  const dist = Math.round(Math.hypot(state.plane.x - target.x, state.plane.z - target.z));

  // On screen and roughly centred: a soft bracket around the target.
  if (pt && pt.x > 90 && pt.x < w - 90 && pt.y > 90 && pt.y < h - PANEL_H - 40) {
    const r = target.landing ? 44 : 30;
    ctx.strokeStyle = 'rgba(255,247,230,0.75)';
    ctx.lineWidth = 2.5;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(pt.x + sx * r, pt.y + sy * r - sy * 14);
      ctx.lineTo(pt.x + sx * r, pt.y + sy * r);
      ctx.lineTo(pt.x + sx * r - sx * 14, pt.y + sy * r);
      ctx.stroke();
    }
    return;
  }

  // Otherwise an arrow pinned to the screen edge, pointing the way.
  const p = state.plane;
  const bearing = Math.atan2(target.x - p.x, target.z - p.z);
  let rel = bearing - p.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const pitchRel = clamp((target.y - p.y) / Math.max(120, dist), -0.7, 0.7);

  const cx = w / 2;
  const cy = (h - PANEL_H) / 2;
  const ex = cx + Math.sin(rel) * (w * 0.4);
  const ey = cy - pitchRel * h * 0.42 - Math.max(0, Math.cos(rel)) * 0;
  const angle = Math.atan2(ey - cy, ex - cx);
  const ax = clamp(ex, 64, w - 64);
  const ay = clamp(ey, 104, h - PANEL_H - 56);

  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  const pulse = 1 + Math.sin(state.time * 5) * 0.08;
  ctx.scale(pulse, pulse);
  ctx.fillStyle = target.landing ? '#ffc46e' : '#7dff9a';
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.lineTo(-14, -15);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-14, 15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.font = '700 14px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,247,230,0.95)';
  ctx.fillText(`${dist} m`, ax, ay + 34);
}

// --- cockpit panel ----------------------------------------------------------------

function drawCockpit(ctx, state, w, h) {
  const y0 = h - PANEL_H;
  ctx.save();

  // Panel body with a warm instrument glow.
  const grad = ctx.createLinearGradient(0, y0, 0, h);
  grad.addColorStop(0, 'rgba(24,28,44,0.92)');
  grad.addColorStop(0.12, 'rgba(18,22,38,0.96)');
  grad.addColorStop(1, 'rgba(10,13,26,0.98)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, y0 + 26);
  ctx.quadraticCurveTo(w / 2, y0 - 30, w, y0 + 26);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, y0 + 26);
  ctx.quadraticCurveTo(w / 2, y0 - 30, w, y0 + 26);
  ctx.stroke();

  // Rivets along the coaming.
  ctx.fillStyle = 'rgba(255,220,170,0.5)';
  for (let i = 0; i <= 16; i++) {
    const rx = (i / 16) * w;
    const ry = y0 + 26 - Math.sin((i / 16) * Math.PI) * 27 + 9;
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const p = state.plane;
  const altFt = metresToFeet(p.y);
  const knots = msToKnots(p.speed);
  const hdg = headingDeg(p.heading);
  const groundFt = metresToFeet(Math.max(0, p.y - terrainHeight(p.x, p.z)));

  // Layout: gauges left, big readouts centre, bars right.
  const gaugeY = y0 + 82;
  drawDial(ctx, 92, gaugeY, 52, {
    label: 'ALT',
    value: altFt,
    min: 0,
    max: 2000,
    ticks: [0, 500, 1000, 1500, 2000],
    tickLabels: ['0', '5', '10', '15', '20'],
    needle: '#ffc46e',
    sub: '×100 ft',
  });
  drawDial(ctx, 216, gaugeY, 52, {
    label: 'SPEED',
    value: knots,
    min: 0,
    max: 200,
    ticks: [0, 50, 100, 150, 200],
    tickLabels: ['0', '50', '100', '150', '200'],
    needle: '#7dff9a',
    sub: 'knots',
    dangerFrom: 168,
  });
  drawHorizon(ctx, 340, gaugeY, 52, state);
  drawCompassTape(ctx, w / 2, y0 + 30, Math.min(430, w * 0.36), hdg);

  drawBigReadouts(ctx, w / 2, y0 + 88, altFt, knots, hdg, groundFt, state);

  drawBar(ctx, w - 316, y0 + 58, 264, 'FUEL', state.fuel, '#ffb347', state.fuel < 22);
  drawBar(ctx, w - 316, y0 + 96, 264, 'HULL', state.hull, '#57c7b8', state.hull < 30);
  drawThrottle(ctx, w - 316, y0 + 128, 264, state);

  ctx.restore();
}

function drawDial(ctx, cx, cy, r, opts) {
  ctx.save();
  // Bezel and face.
  const face = ctx.createRadialGradient(cx, cy - r * 0.4, r * 0.1, cx, cy, r);
  face.addColorStop(0, '#2c3350');
  face.addColorStop(1, '#141a2e');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.65)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
  ctx.stroke();

  const startA = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const angleFor = (v) => startA + sweep * clamp((v - opts.min) / (opts.max - opts.min), 0, 1);

  if (opts.dangerFrom !== undefined) {
    ctx.strokeStyle = 'rgba(255,80,60,0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 11, angleFor(opts.dangerFrom), angleFor(opts.max));
    ctx.stroke();
  }

  ctx.font = '700 11px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  opts.ticks.forEach((tick, i) => {
    const a = angleFor(tick);
    const x1 = cx + Math.cos(a) * (r - 9);
    const y1 = cy + Math.sin(a) * (r - 9);
    const x2 = cx + Math.cos(a) * (r - 16);
    const y2 = cy + Math.sin(a) * (r - 16);
    ctx.strokeStyle = 'rgba(246,239,224,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(246,239,224,0.9)';
    ctx.fillText(opts.tickLabels[i], cx + Math.cos(a) * (r - 27), cy + Math.sin(a) * (r - 27));
  });

  // Needle.
  const a = angleFor(opts.value);
  ctx.strokeStyle = opts.needle;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.shadowColor = opts.needle;
  ctx.shadowBlur = 7;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 9, cy - Math.sin(a) * 9);
  ctx.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#f6efe0';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffc46e';
  ctx.font = '800 12px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(opts.label, cx, cy + r * 0.52);
  ctx.fillStyle = 'rgba(246,239,224,0.65)';
  ctx.font = '600 9.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(opts.sub, cx, cy + r * 0.52 + 13);
  ctx.restore();
}

function drawHorizon(ctx, cx, cy, r, state) {
  const p = state.plane;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-clamp(p.bank, -1.1, 1.1) * 0.9);
  const pitchPx = clamp(p.pitch, -1, 1) * r * 0.55 + clamp(p.climbRate, -16, 16) * 0.7;
  ctx.fillStyle = '#6fa8d8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#fff7e6';
  ctx.fillRect(-r * 1.6, pitchPx - 1.2, r * 3.2, 2.4);
  // Pitch ladder.
  ctx.strokeStyle = 'rgba(255,247,230,0.65)';
  ctx.lineWidth = 1.6;
  for (const off of [-30, -15, 15, 30]) {
    const ly = pitchPx + off * 0.9;
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, ly);
    ctx.lineTo(r * 0.34, ly);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(255,196,110,0.65)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffc46e';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.lineTo(cx - r * 0.1, cy + 6);
  ctx.moveTo(cx + r * 0.55, cy);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx + r * 0.1, cy + 6);
  ctx.stroke();
  ctx.fillStyle = '#ffc46e';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'butt';
  ctx.font = '800 11px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HORIZON', cx, cy + r + 13 > cy + 60 ? cy + r * 0.78 : cy + r * 0.78);
  ctx.restore();
}

function drawCompassTape(ctx, cx, cy, width, hdg) {
  ctx.save();
  const half = width / 2;
  ctx.fillStyle = 'rgba(16,22,40,0.85)';
  ctx.beginPath();
  ctx.roundRect(cx - half, cy - 17, width, 34, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - half + 3, cy - 15, width - 6, 30, 7);
  ctx.clip();
  const pxPerDeg = width / 120;
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const firstDeg = Math.floor((hdg - 72) / 5) * 5;
  for (let abs = firstDeg; abs <= hdg + 72; abs += 5) {
    const deg = ((abs % 360) + 360) % 360;
    const x = cx + (abs - hdg) * pxPerDeg;
    if (deg % 45 === 0) {
      ctx.fillStyle = deg === 0 ? '#ff8a70' : '#ffc46e';
      ctx.font = '800 16px "Avenir Next", system-ui, sans-serif';
      ctx.fillText(cardinals[deg], x, cy + 1);
    } else if (deg % 30 === 0) {
      ctx.fillStyle = 'rgba(246,239,224,0.85)';
      ctx.font = '700 11px "Avenir Next", system-ui, sans-serif';
      ctx.fillText(String(deg / 10), x, cy + 1);
    } else {
      ctx.fillStyle = 'rgba(246,239,224,0.5)';
      ctx.fillRect(x - 0.7, cy - 6, 1.4, 12);
    }
  }
  // Target bearing bug.
  ctx.restore();
  ctx.fillStyle = '#7dff9a';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 19);
  ctx.lineTo(cx - 7, cy + 28);
  ctx.lineTo(cx + 7, cy + 28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBigReadouts(ctx, cx, cy, altFt, knots, hdg, groundFt, state) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cells = [
    { label: 'ALT', value: `${Math.round(altFt).toLocaleString('en-GB')}`, unit: 'ft', color: '#ffc46e' },
    { label: 'SPEED', value: `${Math.round(knots)}`, unit: 'kt', color: '#7dff9a' },
    { label: 'HDG', value: `${String(Math.round(hdg) % 360).padStart(3, '0')}°`, unit: '', color: '#9fd4e8' },
  ];
  const cellW = 148;
  cells.forEach((cell, i) => {
    const x = cx + (i - 1) * cellW;
    ctx.fillStyle = 'rgba(10,14,28,0.72)';
    ctx.beginPath();
    ctx.roundRect(x - cellW / 2 + 5, cy - 30, cellW - 10, 62, 11);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,110,0.4)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(246,239,224,0.72)';
    ctx.font = '800 12px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(cell.label, x, cy - 17);
    ctx.fillStyle = cell.color;
    ctx.font = '800 31px "Avenir Next", system-ui, sans-serif';
    ctx.shadowColor = cell.color;
    ctx.shadowBlur = 9;
    ctx.fillText(cell.unit ? `${cell.value} ${cell.unit}` : cell.value, x, cy + 10);
    ctx.shadowBlur = 0;
  });

  // Vertical speed and ground clearance, small under the readouts.
  const vsFpm = Math.round(state.plane.climbRate * 196.85);
  ctx.font = '700 12.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillStyle = vsFpm < -900 ? '#ff8a70' : 'rgba(246,239,224,0.8)';
  ctx.fillText(
    `V/S ${vsFpm >= 0 ? '+' : ''}${vsFpm} ft/min · ground ${Math.round(groundFt)} ft below` +
      (state.plane.gearDown ? ' · gear down' : ''),
    cx,
    cy + 47,
  );
  ctx.restore();
}

function drawBar(ctx, x, y, width, label, value, color, alarm) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = alarm && Math.sin(performance.now() / 140) > 0 ? '#ff6a55' : '#ffc46e';
  ctx.font = '800 13px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(label, x, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff7e6';
  ctx.fillText(`${Math.round(value)}%`, x + width, y);

  const barY = y + 11;
  ctx.fillStyle = 'rgba(246,239,224,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, barY, width, 13, 6.5);
  ctx.fill();
  const fillW = Math.max(0, (width - 4) * clamp(value / 100, 0, 1));
  if (fillW > 2) {
    const grad = ctx.createLinearGradient(x, 0, x + width, 0);
    grad.addColorStop(0, alarm ? '#ff6a55' : color);
    grad.addColorStop(1, alarm ? '#c8432b' : color);
    ctx.fillStyle = grad;
    ctx.shadowColor = alarm ? '#ff6a55' : color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(x + 2, barY + 2, fillW, 9, 4.5);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Quarter ticks.
  ctx.fillStyle = 'rgba(10,14,28,0.55)';
  for (const t of [0.25, 0.5, 0.75]) ctx.fillRect(x + width * t, barY + 1, 1.6, 11);
  ctx.restore();
}

function drawThrottle(ctx, x, y, width, state) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(246,239,224,0.75)';
  ctx.font = '700 11px "Avenir Next", system-ui, sans-serif';
  const wind = state.windGust;
  ctx.fillText(
    `THROTTLE ${Math.round(state.plane.throttle * 100)}% · WIND ${wind >= 0 ? '→' : '←'} ${Math.abs(wind).toFixed(1)} m/s`,
    x,
    y,
  );
  ctx.fillStyle = 'rgba(246,239,224,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y + 9, width, 7, 3.5);
  ctx.fill();
  ctx.fillStyle = '#f08a2e';
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 10, (width - 2) * state.plane.throttle, 5, 2.5);
  ctx.fill();
  ctx.restore();
}

// --- warnings and landing guide -----------------------------------------------------

function drawWarning(ctx, state, w, h) {
  const blink = Math.sin(state.time * 9) > -0.35;
  if (!blink) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 21px "Avenir Next", system-ui, sans-serif';
  const tw = ctx.measureText(state.warning).width;
  const y = h - PANEL_H - 44;
  ctx.fillStyle = 'rgba(90,18,10,0.82)';
  ctx.beginPath();
  ctx.roundRect(w / 2 - tw / 2 - 20, y - 19, tw + 40, 38, 19);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,120,90,0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#ffe2d8';
  ctx.fillText(`⚠ ${state.warning}`, w / 2, y + 1);
  ctx.restore();
}

function drawLandingGuide(ctx, state, w, h) {
  const p = state.plane;
  const knots = msToKnots(p.speed);
  const lateral = p.x - RUNWAY.x;
  const distToThreshold = Math.max(0, RUNWAY.thresholdZ - p.z);
  const idealY = 10 + (distToThreshold + 320) * 0.052;
  const heightError = p.y - idealY;

  const checks = [
    { label: 'LINE UP', ok: Math.abs(lateral) < 42, detail: `${Math.abs(Math.round(lateral))} m ${lateral > 0 ? 'right' : 'left'}` },
    { label: 'SPEED < 102 kt', ok: knots <= 102, detail: `${Math.round(knots)} kt` },
    { label: 'GLIDESLOPE', ok: Math.abs(heightError) < 26, detail: heightError > 0 ? 'high' : 'low' },
    { label: 'DESCENT', ok: p.climbRate >= -7.5, detail: `${Math.round(p.climbRate * 196.85)} ft/min` },
  ];

  ctx.save();
  const boxW = 252;
  const x = 20;
  const y = 104;
  ctx.fillStyle = 'rgba(10,16,30,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, 34 + checks.length * 27, 13);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffc46e';
  ctx.font = '800 13px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(`🛬 LANDING CHECKS · ${Math.round(distToThreshold)} m to threshold`, x + 14, y + 18);
  checks.forEach((check, i) => {
    const cy = y + 46 + i * 27;
    ctx.fillStyle = check.ok ? '#7dff9a' : '#ff8a70';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(check.ok ? '✓' : '✗', x + 14, cy);
    ctx.fillStyle = 'rgba(246,239,224,0.92)';
    ctx.font = '700 12.5px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(check.label, x + 38, cy);
    ctx.textAlign = 'right';
    ctx.fillStyle = check.ok ? 'rgba(125,255,154,0.9)' : '#ff8a70';
    ctx.fillText(check.detail, x + boxW - 14, cy);
    ctx.textAlign = 'left';
  });
  void w;
  void h;
  ctx.restore();
}

Object.assign(window.Skyward, { drawHud });
})();
