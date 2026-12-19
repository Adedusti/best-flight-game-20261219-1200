// Skyward Post — drawing the Kestrel herself: a big chase-view mail plane
// low in the frame, banking and pitching with the flight model, propeller
// spinning, nav lights blinking, gear dropping on final approach.

window.Skyward = window.Skyward || {};
(() => {
const { PLANE_COLORS, clamp } = window.Skyward;

// The plane is drawn in a local space centred on the fuselage, then rotated
// by bank and squashed by pitch, so the airframe always agrees with the
// physics the player is feeling.
function drawPlane(ctx, state, w, h) {
  const p = state.plane;
  const paint = PLANE_COLORS[state.color] ?? PLANE_COLORS.cream;

  const scale = Math.min(w, h) / 725;
  const cx = w / 2;
  const cy = h * 0.802 + p.pitch * -h * 0.03;
  const bank = clamp(p.bank, -1.15, 1.15);
  const pitchSquash = 1 - Math.abs(p.pitch) * 0.16;

  // Soft shadow blob on the ground far below is handled by the renderer;
  // here a faint glow separates the airframe from bright terrain.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bank * 0.82);
  ctx.scale(scale, scale * pitchSquash);

  drawTail(ctx, paint, p);
  drawWings(ctx, paint, p, state.time);
  drawFuselage(ctx, paint, p);
  drawCanopy(ctx, paint, p);
  drawPropeller(ctx, paint, p, state.time);
  if (p.gearDown || p.landed) drawGear(ctx, paint);
  drawNavLights(ctx, state.time, p);

  ctx.restore();
}

function roundedPath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
}

function drawTail(ctx, paint, p) {
  // Horizontal stabiliser, nearest the camera, with the mail stripe.
  const rudderLean = Math.sin(p.bank) * 10;
  ctx.fillStyle = paint.accentShade;
  roundedPath(ctx, [[-86, 66], [-30, 44], [30, 44], [86, 66], [70, 82], [-70, 82]]);
  ctx.fill();
  ctx.fillStyle = paint.accent;
  roundedPath(ctx, [[-86, 66], [-30, 44], [30, 44], [86, 66], [78, 74], [-78, 74]]);
  ctx.fill();

  // Vertical fin rising toward the camera, registration stripe on it.
  ctx.fillStyle = paint.accent;
  ctx.beginPath();
  ctx.moveTo(-7 + rudderLean * 0.2, 78);
  ctx.quadraticCurveTo(-4 + rudderLean, 8, 6 + rudderLean, -2);
  ctx.quadraticCurveTo(16 + rudderLean, 34, 12, 78);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  ctx.moveTo(-2 + rudderLean * 0.5, 62);
  ctx.quadraticCurveTo(1 + rudderLean * 0.8, 26, 7 + rudderLean, 12);
  ctx.quadraticCurveTo(11 + rudderLean * 0.7, 36, 9, 62);
  ctx.closePath();
  ctx.fill();
}

function drawWings(ctx, paint, p, time) {
  // Main wing: a broad tapered plank sweeping past the fuselage. Ailerons
  // deflect opposite each other with bank input.
  const aileron = clamp(p.bank, -1, 1) * 9;
  const flex = Math.sin(time * 7) * 1.6 + Math.abs(p.bank) * 5;

  for (const side of [-1, 1]) {
    const tipX = side * 252;
    const tipY = -34 - flex;
    const rootY = 6;

    const grad = ctx.createLinearGradient(0, rootY, tipX, tipY);
    grad.addColorStop(0, paint.body);
    grad.addColorStop(0.72, paint.body);
    grad.addColorStop(1, paint.bodyShade);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 26, rootY - 26);
    ctx.quadraticCurveTo(side * 150, rootY - 34, tipX, tipY - 8);
    ctx.quadraticCurveTo(tipX + side * 12, tipY + 4, tipX - side * 6, tipY + 16);
    ctx.quadraticCurveTo(side * 140, rootY + 20, side * 30, rootY + 24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,24,18,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Accent tip and a mail roundel.
    ctx.fillStyle = paint.accent;
    ctx.beginPath();
    ctx.moveTo(side * 206, -40 - flex * 0.8);
    ctx.quadraticCurveTo(tipX, tipY - 8, tipX + side * 10, tipY + 5);
    ctx.quadraticCurveTo(tipX - side * 8, tipY + 15, side * 202, -12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = paint.stripe;
    ctx.beginPath();
    ctx.ellipse(side * 148, -12, 25, 13, side * -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7e6';
    ctx.beginPath();
    ctx.ellipse(side * 148, -12, 15, 7.5, side * -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = paint.accent;
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✉', side * 148, -11);

    // Aileron hinge line, deflected by bank.
    ctx.strokeStyle = 'rgba(30,24,18,0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(side * 120, 8 + aileron * side);
    ctx.quadraticCurveTo(side * 185, -2 + aileron * side, side * 238, tipY + 12 + aileron * side);
    ctx.stroke();

    // Wing struts down to the fuselage.
    ctx.strokeStyle = paint.bodyShade;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 96, -2);
    ctx.lineTo(side * 30, 52);
    ctx.stroke();
  }
}

function drawFuselage(ctx, paint, p) {
  // Tapered body from tail (near, low) to nose (far, high in local space).
  const grad = ctx.createLinearGradient(-44, 0, 44, 0);
  grad.addColorStop(0, paint.bodyShade);
  grad.addColorStop(0.32, paint.body);
  grad.addColorStop(0.55, '#fffaf0');
  grad.addColorStop(0.78, paint.body);
  grad.addColorStop(1, paint.bodyShade);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-30, 84);
  ctx.quadraticCurveTo(-46, 30, -38, -34);
  ctx.quadraticCurveTo(-30, -92, -15, -122);
  ctx.quadraticCurveTo(0, -134, 15, -122);
  ctx.quadraticCurveTo(30, -92, 38, -34);
  ctx.quadraticCurveTo(46, 30, 30, 84);
  ctx.quadraticCurveTo(0, 98, -30, 84);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,24,18,0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Cheatline stripe running the length of the body.
  ctx.fillStyle = paint.stripe;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 40, 58);
    ctx.quadraticCurveTo(side * 44, -10, side * 30, -86);
    ctx.lineTo(side * 22, -86);
    ctx.quadraticCurveTo(side * 34, -8, side * 31, 58);
    ctx.closePath();
    ctx.fill();
  }

  // Mail sacks strapped behind the cockpit.
  ctx.fillStyle = '#b98d54';
  ctx.beginPath();
  ctx.ellipse(-17, 46, 17, 21, -0.25, 0, Math.PI * 2);
  ctx.ellipse(17, 46, 17, 21, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,62,28,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-30, 34);
  ctx.lineTo(-5, 58);
  ctx.moveTo(30, 34);
  ctx.lineTo(5, 58);
  ctx.stroke();
  ctx.fillStyle = '#7a5a2e';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('POST', 0, 72);

  // Engine cowling ring at the nose.
  ctx.fillStyle = paint.accent;
  ctx.beginPath();
  ctx.ellipse(0, -118, 27, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = paint.accentShade;
  ctx.beginPath();
  ctx.ellipse(0, -116, 19, 13.5, 0, 0, Math.PI * 2);
  ctx.fill();
  void p;
}

function drawCanopy(ctx, paint, p) {
  // Bubble canopy with a dawn glint and the pilot's silhouette.
  const lean = Math.sin(p.bank) * 5;
  const grad = ctx.createLinearGradient(-24, -88, 24, -30);
  grad.addColorStop(0, '#eaf7ff');
  grad.addColorStop(0.45, paint.canopy);
  grad.addColorStop(1, '#4d7d99');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-25, -26);
  ctx.quadraticCurveTo(-27, -74, -10, -92);
  ctx.quadraticCurveTo(0, -98, 10, -92);
  ctx.quadraticCurveTo(27, -74, 25, -26);
  ctx.quadraticCurveTo(0, -16, -25, -26);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(24,36,52,0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Pilot: cap, goggles strap, scarf fluttering in the slipstream.
  ctx.fillStyle = '#3a2c20';
  ctx.beginPath();
  ctx.ellipse(lean, -58, 10.5, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath();
  ctx.ellipse(lean, -66, 11.5, 7, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c8432b';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lean + 6, -48);
  ctx.quadraticCurveTo(lean + 20, -38 + Math.sin(p.propAngle * 0.4) * 3, lean + 30, -26);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Canopy frame + glint.
  ctx.strokeStyle = 'rgba(24,36,52,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -95);
  ctx.lineTo(0, -22);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(-11, -72, 6, 15, 0.35, 0, Math.PI * 2);
  ctx.fill();
}

function drawPropeller(ctx, paint, p, time) {
  const cx = 0;
  const cy = -122;
  const radius = 70;

  // Translucent blur disc.
  const disc = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
  disc.addColorStop(0, 'rgba(40,36,32,0.05)');
  disc.addColorStop(0.75, 'rgba(40,36,32,0.10)');
  disc.addColorStop(1, 'rgba(40,36,32,0.20)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.ellipse(cx, cy, radius, radius * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,36,32,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Two blades, smeared by speed: draw ghosts behind the true angle.
  const ghosts = p.throttle > 0.25 ? 5 : 2;
  for (let g = ghosts - 1; g >= 0; g--) {
    const angle = p.propAngle - g * 0.16;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.globalAlpha = g === 0 ? 0.92 : 0.16;
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#3d2c1e';
      ctx.beginPath();
      ctx.moveTo(side * 7, -7);
      ctx.quadraticCurveTo(side * radius * 0.72, -13, side * radius, -4);
      ctx.quadraticCurveTo(side * radius, 5, side * radius * 0.66, 9);
      ctx.quadraticCurveTo(side * 30, 9, side * 7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = paint.accent;
      ctx.fillRect(side > 0 ? radius - 17 : -radius, -5.5, 17, 11);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Spinner.
  ctx.fillStyle = paint.accent;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 12, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - 4, cy - 4, 4, 3, -0.5, 0, Math.PI * 2);
  ctx.fill();
  void time;
}

function drawGear(ctx, paint) {
  ctx.strokeStyle = '#4a4238';
  ctx.lineWidth = 6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 24, 52);
    ctx.lineTo(side * 46, 104);
    ctx.stroke();
    // Wheel with a spat fairing.
    ctx.fillStyle = paint.accent;
    ctx.beginPath();
    ctx.ellipse(side * 48, 108, 13, 19, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#24211d';
    ctx.beginPath();
    ctx.ellipse(side * 48, 116, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfc8b8';
    ctx.beginPath();
    ctx.ellipse(side * 48, 116, 4, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawNavLights(ctx, time, p) {
  const blink = (time * 1.4) % 1 < 0.12;
  // Port red, starboard green, tail white strobe.
  const lights = [
    { x: -258, y: -30, color: '#ff4b3e', on: true },
    { x: 258, y: -30, color: '#3eff7a', on: true },
    { x: 0, y: 86, color: '#ffffff', on: blink },
  ];
  for (const light of lights) {
    if (!light.on) continue;
    const glow = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, 22);
    glow.addColorStop(0, light.color);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(light.x, light.y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = light.color;
    ctx.beginPath();
    ctx.arc(light.x, light.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  void p;
}

Object.assign(window.Skyward, { drawPlane });
})();
