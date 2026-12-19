// Skyward Post — the renderer. A hand-rolled pseudo-3D projection: the
// camera rides behind and above the Kestrel, terrain is a projected mesh
// coloured by biome, and everything else is billboards and projected
// polygons sorted by depth. Dawn light slides into harbour dusk as the
// route progresses.

window.Skyward = window.Skyward || {};
(() => {
const {
  RUNWAY, clamp, lerp, biomeAt, terrainHeight, treesInCell, duskFactor, drawPlane,
} = window.Skyward;

// --- colour helpers ---------------------------------------------------------

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  return `rgb(${Math.round(lerp(ca[0], cb[0], t))},${Math.round(lerp(ca[1], cb[1], t))},${Math.round(lerp(ca[2], cb[2], t))})`;
}

function shade(rgb, factor) {
  const m = rgb.match(/\d+/g).map(Number);
  return `rgb(${clamp(Math.round(m[0] * factor), 0, 255)},${clamp(Math.round(m[1] * factor), 0, 255)},${clamp(Math.round(m[2] * factor), 0, 255)})`;
}

const BIOME_COLORS = {
  sea: ['#2e6f8e', '#1d4258'],
  beach: ['#e8d5a3', '#c9b183'],
  island: ['#5d9455', '#3f6b4a'],
  rock: ['#8a7a68', '#5d5248'],
  snow: ['#f4f0e8', '#c9c2b4'],
  scrub: ['#7d8f57', '#55663f'],
  fieldGreen: ['#6fae4e', '#4c7a3e'],
  fieldGold: ['#d9b45c', '#b08c3e'],
  fieldPlough: ['#9a6b44', '#73502f'],
  pasture: ['#86bd63', '#5d8f4a'],
  orchard: ['#4e8a4a', '#38663a'],
  river: ['#3f8fb5', '#2a5f7d'],
  riverBank: ['#a8b06a', '#7d874e'],
  canyonWall: ['#b96a42', '#7e4526'],
  town: ['#7a7f72', '#565b52'],
  airfield: ['#6d9a52', '#4c7038'],
  runway: ['#3c4048', '#2c2f36'],
};

// --- camera -----------------------------------------------------------------

function makeCamera(state, w, h) {
  const p = state.plane;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  return {
    x: p.x - fx * 30,
    y: p.y + 10.5,
    z: p.z - fz * 30,
    fx,
    fz,
    rx: fz, // right vector
    rz: -fx,
    focal: h * 1.02,
    cx: w / 2,
    horizon: h * (0.455 + p.pitch * 0.055),
    w,
    h,
  };
}

function projectPoint(cam, x, y, z) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  const depth = dx * cam.fx + dz * cam.fz;
  if (depth < 4) return null;
  const right = dx * cam.rx + dz * cam.rz;
  return {
    x: cam.cx + (right / depth) * cam.focal,
    y: cam.horizon - (dy / depth) * cam.focal,
    depth,
    scale: cam.focal / depth,
  };
}

// --- main entry ---------------------------------------------------------------

function drawScene(ctx, state, w, h) {
  const cam = makeCamera(state, w, h);
  const dusk = duskFactor(state);
  const p = state.plane;

  drawSky(ctx, state, w, h, dusk, cam);

  // Roll the whole world a little against the bank, and shake on impacts.
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-clamp(p.bank, -1.1, 1.1) * 0.34);
  if (state.shake > 0) {
    const s = state.shake * 13;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  ctx.translate(-w / 2, -h / 2);

  drawTerrain(ctx, state, cam, dusk);
  drawRunway(ctx, state, cam, dusk);
  drawBoats(ctx, state, cam);
  drawTown(ctx, state, cam, dusk);
  drawTrees(ctx, state, cam, dusk);
  drawMasts(ctx, state, cam);
  drawPlaneShadow(ctx, state, cam);
  drawRings(ctx, state, cam);
  drawStorms(ctx, state, cam);
  drawBirds(ctx, state, cam);
  drawClouds(ctx, state, cam, dusk);
  drawParticles(ctx, state, cam);

  ctx.restore();

  drawSpeedLines(ctx, state, w, h);
  drawPlane(ctx, state, w, h);
  drawVignette(ctx, state, w, h);

  if (state.flash > 0) {
    ctx.fillStyle = `rgba(${state.flashColor},${(state.flash * 0.32).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (state.invulnerable > 0 && state.mode === 'playing') {
    ctx.strokeStyle = `rgba(255,90,60,${0.25 + 0.2 * Math.sin(state.time * 18)})`;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  }
}

// --- sky ----------------------------------------------------------------------

function drawSky(ctx, state, w, h, dusk, cam) {
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  grad.addColorStop(0, mix('#7fb2dd', '#2c3560', dusk));
  grad.addColorStop(0.38, mix('#c9d9e8', '#5a5a8c', dusk));
  grad.addColorStop(0.66, mix('#f7cf9a', '#c96a5e', dusk));
  grad.addColorStop(0.86, mix('#ffb877', '#e2703a', dusk));
  grad.addColorStop(1, mix('#ff9d5c', '#8c3f3a', dusk));
  ctx.fillStyle = grad;
  ctx.fillRect(-w * 0.2, -h * 0.2, w * 1.4, h * 1.4);

  // Stars fade in as dusk deepens.
  if (dusk > 0.35) {
    ctx.fillStyle = `rgba(255,250,235,${((dusk - 0.35) * 0.9).toFixed(3)})`;
    for (let i = 0; i < 90; i++) {
      const sx = ((i * 173.3) % w + w) % w;
      const sy = ((i * 97.7) % (h * 0.42) + h * 0.42) % (h * 0.42);
      const tw = 0.6 + 0.4 * Math.sin(state.time * 2 + i * 1.7);
      ctx.globalAlpha = tw;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // The sun sits east-north-east; it sinks as the run goes on.
  const sunAzimuth = 0.85 - state.plane.heading;
  const sunX = w / 2 + Math.sin(sunAzimuth) * w * 0.85;
  const sunY = h * (0.4 + dusk * 0.13) - Math.cos(sunAzimuth) * h * 0.05;
  if (Math.cos(sunAzimuth) > -0.25) {
    const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, h * 0.55);
    glow.addColorStop(0, 'rgba(255,214,140,0.85)');
    glow.addColorStop(0.18, 'rgba(255,170,90,0.45)');
    glow.addColorStop(1, 'rgba(255,140,70,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - h * 0.55, sunY - h * 0.55, h * 1.1, h * 1.1);
    ctx.fillStyle = mix('#fff3d0', '#ffb877', dusk);
    ctx.beginPath();
    ctx.arc(sunX, sunY, h * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }

  // Haze band at the horizon.
  const haze = ctx.createLinearGradient(0, cam.horizon - h * 0.1, 0, cam.horizon + h * 0.16);
  haze.addColorStop(0, 'rgba(255,196,140,0)');
  haze.addColorStop(0.55, `rgba(255,196,140,${0.32 - dusk * 0.1})`);
  haze.addColorStop(1, 'rgba(255,196,140,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-w * 0.2, cam.horizon - h * 0.1, w * 1.4, h * 0.26);
}

// --- terrain mesh ---------------------------------------------------------------

const ROW_DEPTHS = [16, 26, 40, 60, 88, 128, 184, 264, 376, 532, 748, 1048, 1460, 2020, 2780, 3800, 5200, 7200];
const COL_LATERALS = [];
for (let i = -14; i <= 14; i++) COL_LATERALS.push(i * 0.135);

const PALETTE_RGB = {};
for (const [name, pair] of Object.entries(BIOME_COLORS)) {
  PALETTE_RGB[name] = [hexRgb(pair[0]), hexRgb(pair[1])];
}

function drawTerrain(ctx, state, cam, dusk) {
  const fogA = hexRgb('#f2c491');
  const fogB = hexRgb('#7a4a52');
  const fog = [
    lerp(fogA[0], fogB[0], dusk),
    lerp(fogA[1], fogB[1], dusk),
    lerp(fogA[2], fogB[2], dusk),
  ];
  const dim = 1 - dusk * 0.34;

  // Project the grid once; quads share corners.
  const grid = ROW_DEPTHS.map((depth) =>
    COL_LATERALS.map((lat) => {
      const wx = cam.x + cam.fx * depth + cam.rx * lat * depth;
      const wz = cam.z + cam.fz * depth + cam.rz * lat * depth;
      const wy = terrainHeight(wx, wz);
      const pt = projectPoint(cam, wx, wy, wz);
      return { wx, wy, wz, sx: pt ? pt.x : cam.cx, sy: pt ? pt.y : cam.horizon };
    }),
  );

  // Far rows first so nearer ground overlaps cleanly.
  for (let r = ROW_DEPTHS.length - 2; r >= 0; r--) {
    const depth = ROW_DEPTHS[r];
    const fogT = clamp((depth - 700) / 5200, 0, 0.88);
    for (let c = 0; c < COL_LATERALS.length - 1; c++) {
      const a = grid[r][c];
      const b = grid[r][c + 1];
      const d = grid[r + 1][c + 1];
      const e = grid[r + 1][c];
      const cx = (a.wx + d.wx) / 2;
      const cz = (a.wz + d.wz) / 2;
      const avgH = (a.wy + b.wy + d.wy + e.wy) / 4;
      const biome = biomeAt(cx, cz, avgH);
      const palette = PALETTE_RGB[biome] ?? PALETTE_RGB.pasture;
      const duskMix = dusk * 0.75;
      let rC = lerp(palette[0][0], palette[1][0], duskMix);
      let gC = lerp(palette[0][1], palette[1][1], duskMix);
      let bC = lerp(palette[0][2], palette[1][2], duskMix);

      // Slope shading: faces tilted toward the dawn catch the light.
      // Water stays uniform so the sea reads as one surface.
      let light;
      if (biome !== 'sea' && biome !== 'river') {
        const slope = clamp((b.wy - a.wy) / Math.max(24, depth * 0.135), -1, 1);
        const heightLight = clamp(avgH / 320, 0, 0.35);
        light = dim * (0.92 + slope * 0.16 + heightLight);
      } else {
        light = 0.96 + dim * 0.08;
        // Sea sparkle: moving glints on the water.
        const glint = Math.sin(cx * 0.05 + cz * 0.11 + state.time * 2.2);
        if (glint > 0.9 && depth < 2600) light *= 1.16;
      }
      rC *= light;
      gC *= light;
      bC *= light;

      if (fogT > 0) {
        rC = lerp(rC, fog[0], fogT);
        gC = lerp(gC, fog[1], fogT);
        bC = lerp(bC, fog[2], fogT);
      }
      const color = `rgb(${clamp(Math.round(rC), 0, 255)},${clamp(Math.round(gC), 0, 255)},${clamp(Math.round(bC), 0, 255)})`;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.lineTo(d.sx, d.sy);
      ctx.lineTo(e.sx, e.sy);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// --- runway ---------------------------------------------------------------------

function drawRunway(ctx, state, cam, dusk) {
  const p = state.plane;
  if (p.z < RUNWAY.thresholdZ - 4200 || p.z > RUNWAY.endZ + 900) return;
  const y = terrainHeight(RUNWAY.x, RUNWAY.thresholdZ) + 0.4;

  const corners = [
    [-RUNWAY.halfWidth, RUNWAY.thresholdZ],
    [RUNWAY.halfWidth, RUNWAY.thresholdZ],
    [RUNWAY.halfWidth, RUNWAY.endZ],
    [-RUNWAY.halfWidth, RUNWAY.endZ],
  ].map(([x, z]) => projectPoint(cam, x, y, z));
  if (corners.some((c) => !c)) return;

  ctx.fillStyle = mix('#434854', '#2e323c', dusk);
  ctx.beginPath();
  corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
  ctx.closePath();
  ctx.fill();

  const quad = (x0, z0, x1, z1, fill) => {
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
      .map(([x, z]) => projectPoint(cam, x, y + 0.3, z));
    if (pts.some((pt) => !pt)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.closePath();
    ctx.fill();
  };

  // Threshold piano keys and touchdown-zone marks.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    quad(i * 8.4 - 2.4, RUNWAY.thresholdZ + 14, i * 8.4 + 2.4, RUNWAY.thresholdZ + 74, 'rgba(245,242,230,0.92)');
  }
  quad(-13, RUNWAY.thresholdZ + 190, -6, RUNWAY.thresholdZ + 300, 'rgba(245,242,230,0.85)');
  quad(6, RUNWAY.thresholdZ + 190, 13, RUNWAY.thresholdZ + 300, 'rgba(245,242,230,0.85)');

  // Centreline dashes.
  for (let z = RUNWAY.thresholdZ + 120; z < RUNWAY.endZ - 60; z += 120) {
    quad(-1.6, z, 1.6, z + 56, 'rgba(245,242,230,0.8)');
  }
  // Edge lines.
  quad(-RUNWAY.halfWidth + 1, RUNWAY.thresholdZ, -RUNWAY.halfWidth + 3.4, RUNWAY.endZ, 'rgba(245,242,230,0.55)');
  quad(RUNWAY.halfWidth - 3.4, RUNWAY.thresholdZ, RUNWAY.halfWidth - 1, RUNWAY.endZ, 'rgba(245,242,230,0.55)');

  // Edge lights, brighter as dusk falls.
  const lightAlpha = 0.35 + dusk * 0.65;
  for (let z = RUNWAY.thresholdZ; z <= RUNWAY.endZ; z += 130) {
    for (const side of [-1, 1]) {
      const pt = projectPoint(cam, side * (RUNWAY.halfWidth + 5), y + 1.2, z);
      if (!pt) continue;
      const r = clamp(2.6 * pt.scale * 0.14, 1.2, 6);
      ctx.fillStyle = `rgba(255,226,160,${lightAlpha})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Approach light gantry with a sequenced flasher running to the threshold.
  for (let i = 0; i < 9; i++) {
    const z = RUNWAY.thresholdZ - 60 - i * 62;
    const pt = projectPoint(cam, 0, y + 2.5, z);
    if (!pt) continue;
    const seq = (Math.floor(state.time * 3.2) + i) % 9 === 0;
    const r = clamp((seq ? 5 : 2.6) * pt.scale * 0.14, 1.4, 9);
    ctx.fillStyle = seq ? 'rgba(255,255,240,0.98)' : `rgba(255,240,200,${0.4 + dusk * 0.5})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
    if (i % 3 === 0) {
      for (const side of [-1, 1]) {
        const bar = projectPoint(cam, side * 11, y + 2.5, z);
        if (!bar) continue;
        ctx.fillStyle = `rgba(255,240,200,${0.35 + dusk * 0.45})`;
        ctx.beginPath();
        ctx.arc(bar.x, bar.y, r * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // PAPI-style glidepath lights beside the touchdown zone.
  const idealY = 26 + Math.max(0, RUNWAY.thresholdZ + 320 - p.z) * 0.052;
  const onSlope = p.y > idealY - 14;
  for (let i = 0; i < 4; i++) {
    const pt = projectPoint(cam, -RUNWAY.halfWidth - 16 - i * 7, y + 2, RUNWAY.thresholdZ + 300);
    if (!pt) continue;
    ctx.fillStyle = i < (onSlope ? 2 : 4) ? 'rgba(255,240,220,0.95)' : 'rgba(255,70,50,0.95)';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, clamp(3 * pt.scale * 0.14, 1.4, 7), 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- scenery ----------------------------------------------------------------------

function drawBoats(ctx, state, cam) {
  for (const boat of state.boats) {
    const bob = Math.sin(state.time * 1.3 + boat.phase) * 0.7;
    const pt = projectPoint(cam, boat.x, bob, boat.z);
    if (!pt || pt.depth > 3200) continue;
    const s = pt.scale;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(s, s);
    ctx.fillStyle = boat.tone > 0.5 ? '#7a4a30' : '#4a5d75';
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(13, 0);
    ctx.lineTo(8, 4.5);
    ctx.lineTo(-8, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3a2c20';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -17);
    ctx.stroke();
    ctx.fillStyle = 'rgba(250,244,226,0.92)';
    ctx.beginPath();
    ctx.moveTo(0.8, -16);
    ctx.lineTo(0.8, -1);
    ctx.lineTo(9.5, -1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawTown(ctx, state, cam, dusk) {
  const p = state.plane;
  if (p.z < 7600) return;
  const visible = [];
  for (const b of state.town) {
    const base = projectPoint(cam, b.x, 5, b.z);
    if (!base || base.depth > 3400) continue;
    visible.push({ b, base });
  }
  visible.sort((a, b2) => b2.base.depth - a.base.depth);

  for (const { b, base } of visible) {
    const s = base.scale;
    const wPx = b.w * s;
    const hPx = b.h * s;
    if (wPx < 1.5) continue;

    if (b.lighthouse) {
      const grad = ctx.createLinearGradient(base.x - wPx / 2, 0, base.x + wPx / 2, 0);
      grad.addColorStop(0, '#c8432b');
      grad.addColorStop(0.5, '#f4efe2');
      grad.addColorStop(1, '#c8432b');
      ctx.fillStyle = grad;
      ctx.fillRect(base.x - wPx / 2, base.y - hPx, wPx, hPx);
      ctx.fillStyle = '#2c2f36';
      ctx.fillRect(base.x - wPx * 0.62, base.y - hPx - 6 * s, wPx * 1.24, 6 * s);
      // Rotating beam.
      const beamA = state.time * 0.7;
      ctx.fillStyle = `rgba(255,240,190,${0.1 + dusk * 0.16})`;
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - hPx - 3 * s);
      ctx.lineTo(base.x + Math.cos(beamA) * 340 * s * 8, base.y - hPx + Math.sin(beamA) * 60 * s);
      ctx.lineTo(base.x + Math.cos(beamA) * 340 * s * 8, base.y - hPx + 26 * s + Math.sin(beamA) * 60 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(base.x, base.y - hPx - 3 * s, Math.max(2, 3.4 * s), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const wall = mix(
      ['#cbb79a', '#b58a6a', '#9aa3ad', '#c9a0a0', '#a8b39a'][Math.floor(b.tone * 5) % 5],
      '#3d4152',
      dusk * 0.62,
    );
    ctx.fillStyle = shade(wall, 0.82);
    ctx.fillRect(base.x - wPx / 2, base.y - hPx, wPx, hPx);
    ctx.fillStyle = wall;
    ctx.fillRect(base.x - wPx / 2, base.y - hPx, wPx * 0.62, hPx);
    // Roof.
    ctx.fillStyle = mix(b.roof > 0.5 ? '#8c4a38' : '#5d6470', '#2c2f3a', dusk * 0.6);
    ctx.beginPath();
    ctx.moveTo(base.x - wPx * 0.56, base.y - hPx);
    ctx.lineTo(base.x, base.y - hPx - b.w * 0.24 * s);
    ctx.lineTo(base.x + wPx * 0.56, base.y - hPx);
    ctx.closePath();
    ctx.fill();

    // Lit windows, more of them as dusk deepens.
    if (base.depth < 1900 && wPx > 9) {
      const cols = Math.max(2, Math.floor(wPx / 13));
      const rows = Math.max(2, Math.floor(hPx / 15));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const seed = (b.litSeed + r * 131 + c * 17) % 100;
          if (seed / 100 > 0.25 + dusk * 0.6) continue;
          ctx.fillStyle = seed % 3 === 0 ? 'rgba(255,214,140,0.95)' : 'rgba(255,190,110,0.85)';
          const wx = base.x - wPx / 2 + 4 + c * ((wPx - 8) / Math.max(1, cols - 1 || 1));
          const wy = base.y - hPx + 6 + r * ((hPx - 12) / Math.max(1, rows - 1 || 1));
          ctx.fillRect(wx, wy, Math.max(2, wPx * 0.07), Math.max(2.5, hPx * 0.06));
        }
      }
    }
  }

  // Harbour cranes and moored masts on the waterfront.
  if (p.z > 8800) {
    ctx.strokeStyle = `rgba(40,44,58,${0.55 + dusk * 0.3})`;
    ctx.lineWidth = 3;
    for (const crane of [{ x: -470, z: 10050 }, { x: -520, z: 10450 }]) {
      const base = projectPoint(cam, crane.x, 5, crane.z);
      if (!base) continue;
      const top = projectPoint(cam, crane.x, 58, crane.z);
      const jib = projectPoint(cam, crane.x + 46, 52, crane.z);
      if (!top || !jib) continue;
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(jib.x, jib.y);
      ctx.stroke();
    }
  }
}

function drawTrees(ctx, state, cam, dusk) {
  const p = state.plane;
  const cell = 180;
  const ix0 = Math.floor(p.x / cell) - 5;
  const iz0 = Math.floor(p.z / cell) - 1;
  const items = [];
  for (let ix = ix0; ix < ix0 + 11; ix++) {
    for (let iz = iz0; iz < iz0 + 9; iz++) {
      for (const tree of treesInCell(ix, iz)) {
        const ground = terrainHeight(tree.x, tree.z);
        if (ground < 2 || ground > 150) continue;
        const biome = biomeAt(tree.x, tree.z);
        if (['sea', 'town', 'runway', 'airfield', 'river', 'beach'].includes(biome)) continue;
        const pt = projectPoint(cam, tree.x, ground, tree.z);
        if (!pt || pt.depth < 50 || pt.depth > 1500) continue;
        items.push({ tree, pt, ground });
      }
    }
  }
  items.sort((a, b) => b.pt.depth - a.pt.depth);
  for (const { tree, pt } of items) {
    const s = pt.scale * tree.scale;
    const hPx = 17 * s;
    if (hPx < 3) continue;
    ctx.fillStyle = '#5d4226';
    ctx.fillRect(pt.x - 1.2 * s, pt.y - 5 * s, 2.4 * s, 5 * s);
    ctx.fillStyle = mix(tree.tone > 0.5 ? '#3f7a3e' : '#2e6338', '#1e3328', dusk * 0.6);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y - hPx);
    ctx.lineTo(pt.x - 6.5 * s, pt.y - 4 * s);
    ctx.lineTo(pt.x + 6.5 * s, pt.y - 4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y - hPx * 1.18);
    ctx.lineTo(pt.x - 4.6 * s, pt.y - hPx * 0.55);
    ctx.lineTo(pt.x + 4.6 * s, pt.y - hPx * 0.55);
    ctx.closePath();
    ctx.fill();
  }
}

function drawMasts(ctx, state, cam) {
  if (!state.course) return;
  for (const mast of state.course.masts) {
    const base = projectPoint(cam, mast.x, mast.groundY, mast.z);
    const top = projectPoint(cam, mast.x, mast.groundY + mast.height, mast.z);
    if (!base || !top || base.depth > 3600) continue;
    const halfW = Math.max(2, 7 * base.scale);
    ctx.strokeStyle = 'rgba(52,48,46,0.9)';
    ctx.lineWidth = Math.max(1.2, 1.6 * base.scale);
    ctx.beginPath();
    ctx.moveTo(base.x - halfW, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + halfW, base.y);
    ctx.stroke();
    // Cross bracing.
    ctx.lineWidth = Math.max(0.8, 0.9 * base.scale);
    for (let i = 1; i <= 4; i++) {
      const t = i / 5;
      const y = lerp(base.y, top.y, t);
      const wAt = halfW * (1 - t);
      ctx.beginPath();
      ctx.moveTo(top.x - wAt, y);
      ctx.lineTo(top.x + wAt, y);
      ctx.stroke();
    }
    // Aerial arms and the red beacon.
    ctx.beginPath();
    ctx.moveTo(top.x - halfW * 1.5, top.y + 4 * base.scale);
    ctx.lineTo(top.x + halfW * 1.5, top.y + 4 * base.scale);
    ctx.stroke();
    const blink = (state.time * 0.9 + mast.blinkPhase) % 1 < 0.55;
    if (blink) {
      const r = clamp(3.2 * base.scale, 1.6, 7);
      const glow = ctx.createRadialGradient(top.x, top.y, 0, top.x, top.y, r * 4);
      glow.addColorStop(0, 'rgba(255,70,50,0.9)');
      glow.addColorStop(1, 'rgba(255,70,50,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(top.x, top.y, r * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff4632';
      ctx.beginPath();
      ctx.arc(top.x, top.y, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPlaneShadow(ctx, state, cam) {
  const p = state.plane;
  const ground = terrainHeight(p.x, p.z);
  if (ground < 0) return;
  const pt = projectPoint(cam, p.x + 14, ground + 0.5, p.z + 8);
  if (!pt) return;
  const altitude = Math.max(0, p.y - ground);
  const alpha = clamp(0.34 - altitude / 700, 0.05, 0.34);
  const rx = clamp(1500 / (altitude + 60), 14, 90) * pt.scale * 0.35;
  ctx.fillStyle = `rgba(20,26,20,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(pt.x, pt.y, rx, rx * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
}

// --- rings ------------------------------------------------------------------------

function drawRings(ctx, state, cam) {
  if (!state.course) return;
  const rings = [...state.course.rings]
    .filter((r) => r.state === 'next' || r.state === 'waiting' || r.flash > 0)
    .map((r) => ({ r, depth: Math.hypot(r.x - cam.x, r.z - cam.z) }))
    .sort((a, b) => b.depth - a.depth);

  for (const { r } of rings) {
    const isNext = r.state === 'next';
    const pulse = isNext ? 1 + Math.sin(state.time * 4.2) * 0.045 : 1;
    const radius = r.radius * pulse;
    // Ring plane faces along the route direction.
    const rightX = r.dirZ;
    const rightZ = -r.dirX;
    const points = [];
    let behind = false;
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const wx = r.x + Math.cos(a) * radius * rightX;
      const wy = r.y + Math.sin(a) * radius;
      const wz = r.z + Math.cos(a) * radius * rightZ;
      const pt = projectPoint(cam, wx, wy, wz);
      if (!pt) {
        behind = true;
        break;
      }
      points.push(pt);
    }
    if (behind) continue;
    const centre = projectPoint(cam, r.x, r.y, r.z);
    if (!centre) continue;

    const color = r.fuel ? '#ffb347' : isNext ? '#7dff9a' : '#ffe9a8';
    const alpha = r.flash > 0 ? r.flash : isNext ? 0.98 : 0.4;

    // Translucent membrane so the target reads at a glance.
    if (isNext || r.flash > 0) {
      ctx.fillStyle = r.fuel
        ? `rgba(255,179,71,${0.13 * alpha})`
        : `rgba(125,255,154,${0.11 * alpha})`;
      ctx.beginPath();
      points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.fill();
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = clamp(7.5 * centre.scale * 0.16, 2, 13);
    ctx.shadowColor = color;
    ctx.shadowBlur = isNext ? 22 : 8;
    ctx.beginPath();
    points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.closePath();
    ctx.stroke();
    // Bright core line.
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,245,0.9)';
    ctx.lineWidth = clamp(2.4 * centre.scale * 0.16, 1, 4);
    ctx.stroke();
    ctx.restore();

    // Orbiting guide lights on the active ring.
    if (isNext) {
      for (let i = 0; i < 6; i++) {
        const a = state.time * 2.4 + (i / 6) * Math.PI * 2;
        const wx = r.x + Math.cos(a) * radius * rightX;
        const wy = r.y + Math.sin(a) * radius;
        const wz = r.z + Math.cos(a) * radius * rightZ;
        const pt = projectPoint(cam, wx, wy, wz);
        if (!pt) continue;
        ctx.fillStyle = '#fffbe8';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, clamp(3.4 * pt.scale * 0.16, 1.6, 6), 0, Math.PI * 2);
        ctx.fill();
      }
      // Label: distance and kind, floating above the ring.
      const dist = Math.round(Math.hypot(state.plane.x - r.x, state.plane.z - r.z));
      ctx.font = '700 15px "Avenir Next", system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = r.fuel ? `⛽ FUEL RING · ${dist} m` : `RING ${r.index + 1} · ${dist} m`;
      const labelY = centre.y - radius * centre.scale - 16;
      ctx.fillStyle = 'rgba(10,16,30,0.55)';
      const tw = ctx.measureText(label).width;
      ctx.beginPath();
      ctx.roundRect(centre.x - tw / 2 - 9, labelY - 15, tw + 18, 24, 12);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillText(label, centre.x, labelY + 2);
    }
  }
}

// --- hazards ------------------------------------------------------------------------

function drawStorms(ctx, state, cam) {
  if (!state.course) return;
  const storms = [...state.course.storms]
    .map((s) => ({ s, depth: Math.hypot(s.x - cam.x, s.z - cam.z) }))
    .sort((a, b) => b.depth - a.depth);
  for (const { s } of storms) {
    const pt = projectPoint(cam, s.x, s.y, s.z);
    if (!pt || pt.depth > 5200) continue;
    const r = s.radius * pt.scale;
    if (r < 6) continue;

    // Rain shaft under the cell.
    const ground = projectPoint(cam, s.x, Math.max(terrainHeight(s.x, s.z), 0), s.z);
    if (ground) {
      const rain = ctx.createLinearGradient(0, pt.y, 0, ground.y);
      rain.addColorStop(0, 'rgba(70,84,110,0.34)');
      rain.addColorStop(1, 'rgba(70,84,110,0.05)');
      ctx.fillStyle = rain;
      ctx.beginPath();
      ctx.moveTo(pt.x - r * 0.72, pt.y + r * 0.2);
      ctx.lineTo(pt.x + r * 0.72, pt.y + r * 0.2);
      ctx.lineTo(ground.x + r * 0.95, ground.y);
      ctx.lineTo(ground.x - r * 0.95, ground.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,210,235,0.35)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 14; i++) {
        const rx = pt.x + (((i * 37 + s.seed * 11) % 100) / 100 - 0.5) * r * 1.3;
        const fall = ((state.time * 320 + i * 53) % Math.max(30, ground.y - pt.y));
        ctx.beginPath();
        ctx.moveTo(rx, pt.y + fall);
        ctx.lineTo(rx - 4, pt.y + fall + 16);
        ctx.stroke();
      }
    }

    // Dark churning puffs.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + s.seed;
      const px = pt.x + Math.cos(a) * r * 0.46;
      const py = pt.y + Math.sin(a) * r * 0.3 - r * 0.14;
      const pr = r * (0.36 + ((i * 29 + s.seed) % 10) / 38);
      const grad = ctx.createRadialGradient(px, py - pr * 0.4, 0, px, py, pr);
      grad.addColorStop(0, 'rgba(96,102,122,0.96)');
      grad.addColorStop(0.7, 'rgba(58,62,80,0.96)');
      grad.addColorStop(1, 'rgba(40,44,60,0.9)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(34,38,54,0.88)';
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y + r * 0.16, r * 0.78, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lightning flicker inside the cell.
    if (s.lightning > 0 && s.lightning < 0.14) {
      ctx.strokeStyle = 'rgba(255,246,200,0.95)';
      ctx.lineWidth = Math.max(1.6, r * 0.02);
      ctx.shadowColor = '#ffe98a';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      let lx = pt.x + r * 0.1;
      let ly = pt.y + r * 0.25;
      ctx.moveTo(lx, ly);
      for (let i = 0; i < 5; i++) {
        lx += (((i * 41 + s.seed) % 30) - 15) / 100 * r;
        ly += r * 0.24;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }
}

function drawBirds(ctx, state, cam) {
  if (!state.course) return;
  for (const flock of state.course.birds) {
    for (let i = 0; i < flock.count; i++) {
      // V formation, scattering outward after a strike.
      const rank = Math.ceil(i / 2);
      const side = i % 2 === 0 ? 1 : -1;
      const scatter = flock.scattered > 0 ? (2.5 - flock.scattered) * 26 : 0;
      const bx = flock.x - flock.dir * rank * 9 + side * rank * 7 + side * scatter;
      const by = flock.y + Math.sin(state.time * 3 + i) * 1.6 + scatter * 0.4;
      const bz = flock.z + side * rank * 8;
      const pt = projectPoint(cam, bx, by, bz);
      if (!pt || pt.depth > 2600 || pt.depth < 12) continue;
      const s = clamp(pt.scale * 2.6, 2.5, 30);
      const flap = Math.sin(state.time * 11 + i * 1.3) * 0.75;
      ctx.strokeStyle = 'rgba(38,36,44,0.92)';
      ctx.lineWidth = Math.max(1.4, s * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pt.x - s, pt.y - flap * s * 0.55);
      ctx.quadraticCurveTo(pt.x - s * 0.4, pt.y + s * 0.18, pt.x, pt.y);
      ctx.quadraticCurveTo(pt.x + s * 0.4, pt.y + s * 0.18, pt.x + s, pt.y - flap * s * 0.55);
      ctx.stroke();
      ctx.lineCap = 'butt';
      // Pale body fleck.
      ctx.fillStyle = 'rgba(240,238,230,0.9)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, s * 0.24, s * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawClouds(ctx, state, cam, dusk) {
  const clouds = state.clouds
    .map((c) => ({ c, depth: Math.hypot(c.x - cam.x, c.z - cam.z) }))
    .filter(({ depth }) => depth > 260 && depth < 6500)
    .sort((a, b) => b.depth - a.depth);
  for (const { c } of clouds) {
    const pt = projectPoint(cam, c.x, c.y, c.z);
    if (!pt) continue;
    const r = c.scale * pt.scale;
    if (r < 8) continue;
    const alpha = clamp(0.95 - pt.depth / 6500, 0.2, 0.78);
    for (let i = 0; i < c.puffs; i++) {
      const off = (i / Math.max(1, c.puffs - 1) - 0.5) * r * 1.5;
      const lift = Math.sin(i * 2.1 + c.seed) * r * 0.14;
      const pr = r * (0.42 - Math.abs(i / c.puffs - 0.5) * 0.3);
      const grad = ctx.createRadialGradient(pt.x + off, pt.y + lift - pr * 0.35, 0, pt.x + off, pt.y + lift, pr);
      grad.addColorStop(0, `rgba(255,240,226,${alpha})`);
      grad.addColorStop(0.65, `rgba(248,205,180,${alpha * 0.85})`);
      grad.addColorStop(1, `rgba(214,160,160,0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(pt.x + off, pt.y + lift, pr, pr * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    void dusk;
  }
}

function drawParticles(ctx, state, cam) {
  const colors = {
    spark: '125,255,154',
    amber: '255,179,71',
    feather: '245,242,230',
    exhaust: '200,200,205',
  };
  for (const particle of state.particles) {
    const pt = projectPoint(cam, particle.x, particle.y, particle.z);
    if (!pt) continue;
    const lifeT = 1 - particle.age / particle.life;
    const r = clamp(particle.size * pt.scale * (particle.kind === 'exhaust' ? 1 + particle.age * 2.2 : 1), 1, 26);
    ctx.fillStyle = `rgba(${colors[particle.kind] ?? '255,255,255'},${(lifeT * (particle.kind === 'exhaust' ? 0.28 : 0.9)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSpeedLines(ctx, state, w, h) {
  const p = state.plane;
  if (state.mode !== 'playing' || p.speed < 78) return;
  const intensity = clamp((p.speed - 78) / 20, 0, 1);
  ctx.strokeStyle = `rgba(255,250,238,${0.16 * intensity})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + state.time * 0.4;
    const r0 = Math.min(w, h) * (0.34 + ((i * 37) % 10) / 60);
    const len = 26 + intensity * 60;
    const x0 = w / 2 + Math.cos(a) * r0;
    const y0 = h / 2 + Math.sin(a) * r0 * 0.8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len * 0.8);
    ctx.stroke();
  }
}

function drawVignette(ctx, state, w, h) {
  const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
  grad.addColorStop(0, 'rgba(10,14,28,0)');
  grad.addColorStop(1, 'rgba(10,14,28,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  void state;
}

Object.assign(window.Skyward, { makeCamera, projectPoint, drawScene });
})();
