// Skyward Post — the world: terrain height and biome along Route 7, the
// ring course, obstacles, town, clouds and trees. Everything is generated
// from a fixed seed so the coast, canyon and harbour are the same place on
// every flight, and the renderer and physics share one height function.

window.Skyward = window.Skyward || {};
(() => {
const { DIFFICULTIES, RUNWAY, clamp, lerp, smoothstep } = window.Skyward;

// Deterministic RNG (mulberry32) so scenery never reshuffles mid-flight.
function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Small value-noise from integer lattice points, for hills and ridges.
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x, z, scale) {
  const gx = x / scale;
  const gz = z / scale;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

// --- geography ------------------------------------------------------------

// The shoreline wanders; west of it is open sea.
function coastX(z) {
  return -420 + Math.sin(z * 0.00055) * 170 + Math.sin(z * 0.0017 + 1.3) * 60;
}

// An island off the coast on the first leg.
const ISLAND = { x: -780, z: 1750, radius: 330 };

// The river the canyon leg follows, then crosses on the way home.
function riverX(z) {
  return 520 + Math.sin(z * 0.0011) * 170 + Math.sin(z * 0.00037 + 0.8) * 90;
}

// Centreline of the canyon gorge.
function canyonX(z) {
  return 520 + Math.sin(z * 0.00095 + 0.4) * 185;
}

const CANYON = { z0: 4500, z1: 8300, plateau: 168, floor: 26, halfWidth: 190 };
const TOWN = { z0: 9450, z1: 11050, x0: -620, x1: 620 };

function mountainHeight(x, z) {
  // A ridge wall far east, rising behind the fields and the canyon.
  const t = smoothstep(680, 1650, x);
  if (t <= 0) return 0;
  const ridge = valueNoise(x, z, 520) * 0.65 + valueNoise(x, z, 210) * 0.35;
  return t * t * (150 + ridge * 330);
}

function canyonHeight(x, z) {
  const inZ = smoothstep(CANYON.z0 - 500, CANYON.z0 + 350, z) *
    (1 - smoothstep(CANYON.z1 - 350, CANYON.z1 + 550, z));
  if (inZ <= 0) return null;
  const dist = Math.abs(x - canyonX(z));
  const wall = smoothstep(CANYON.halfWidth, CANYON.halfWidth + 260, dist);
  const rim = CANYON.plateau + valueNoise(x, z, 300) * 46;
  const floor = CANYON.floor + valueNoise(x, z, 160) * 7;
  return lerp(floor, rim, wall) * inZ;
}

function terrainHeight(x, z) {
  const coast = coastX(z);
  let h;

  if (x < coast) {
    h = -3; // sea floor, drawn as water
    const dIsland = Math.hypot(x - ISLAND.x, z - ISLAND.z);
    if (dIsland < ISLAND.radius) {
      const t = 1 - dIsland / ISLAND.radius;
      h = Math.max(h, -2 + t * t * 74 + valueNoise(x, z, 140) * 10 * t);
    }
  } else {
    // Coastal plain: gentle fields rising eastward.
    const inland = smoothstep(coast, coast + 900, x);
    h = 4 + inland * 22 + valueNoise(x, z, 420) * 13 + valueNoise(x, z, 130) * 4;
    h += mountainHeight(x, z);

    // River bed carved through the plain.
    const dRiver = Math.abs(x - riverX(z));
    if (dRiver < 90 && z < CANYON.z0 + 200) {
      h = lerp(1.5, h, smoothstep(26, 90, dRiver));
    }
  }

  const canyon = canyonHeight(x, z);
  if (canyon !== null && x > coast) {
    // Blend the plateau in so the gorge walls meet the plain cleanly.
    const inZ = smoothstep(CANYON.z0 - 500, CANYON.z0 + 350, z) *
      (1 - smoothstep(CANYON.z1 - 350, CANYON.z1 + 550, z));
    h = lerp(h, Math.max(canyon, 8), clamp(inZ, 0, 1));
  }

  // Harbour town and airfield sit on a flat apron by the water.
  const townFlat = smoothstep(TOWN.z0 - 700, TOWN.z0 + 150, z) *
    (1 - smoothstep(RUNWAY.endZ + 500, RUNWAY.endZ + 1600, z));
  if (townFlat > 0 && x > coast - 60) {
    h = lerp(h, 5, townFlat * 0.96);
  }

  // The runway strip itself is dead flat.
  if (Math.abs(x - RUNWAY.x) < 120 && z > RUNWAY.thresholdZ - 500 && z < RUNWAY.endZ + 400) {
    h = lerp(h, 4, 0.97);
  }

  return h;
}

// What the ground is made of at a point; the renderer turns this into colour.
function biomeAt(x, z, knownHeight) {
  const coast = coastX(z);
  const h = knownHeight !== undefined ? knownHeight : terrainHeight(x, z);

  if (h <= 0.5) return 'sea';
  if (x < coast + 46 && h < 9) return 'beach';

  const dIsland = Math.hypot(x - ISLAND.x, z - ISLAND.z);
  if (dIsland < ISLAND.radius && h > 2) return h > 44 ? 'rock' : 'island';

  if (Math.abs(x - RUNWAY.x) < RUNWAY.halfWidth + 6 &&
      z > RUNWAY.thresholdZ - 30 && z < RUNWAY.endZ + 30) {
    return 'runway';
  }
  if (Math.abs(x - RUNWAY.x) < 110 && z > RUNWAY.thresholdZ - 420 && z < RUNWAY.endZ + 260) {
    return 'airfield';
  }

  if (z > TOWN.z0 && z < TOWN.z1 + 120 && x > TOWN.x0 && x < TOWN.x1) {
    return 'town';
  }

  const inCanyon = z > CANYON.z0 - 250 && z < CANYON.z1 + 250;
  if (inCanyon && h > 60) return 'canyonWall';
  if (inCanyon && Math.abs(x - canyonX(z)) < 60) return 'river';

  const dRiver = Math.abs(x - riverX(z));
  if (dRiver < 34 && z < CANYON.z0 + 300) return 'river';
  if (dRiver < 70 && z < CANYON.z0 + 300) return 'riverBank';

  if (h > 235) return 'snow';
  if (h > 130) return 'rock';
  if (h > 74) return 'scrub';

  // Patchwork fields: a checker of crops, pasture and ploughed earth.
  const fieldX = Math.floor((x + 1400) / 165);
  const fieldZ = Math.floor((z + 600) / 185);
  const pick = hash2(fieldX, fieldZ);
  if (pick < 0.34) return 'fieldGreen';
  if (pick < 0.58) return 'fieldGold';
  if (pick < 0.78) return 'fieldPlough';
  if (pick < 0.9) return 'pasture';
  return 'orchard';
}

// --- the course -----------------------------------------------------------

// Ring anchors per leg, hand-placed along the geography above so the route
// reads as a journey: shoreline, gorge, rooftops. y is altitude in metres.
const RING_ANCHORS = [
  // Leg 1 — the coast, weaving between shore and fields.
  { leg: 0, x: -170, y: 165, z: 650 },
  { leg: 0, x: -330, y: 185, z: 1250 },
  { leg: 0, x: -120, y: 150, z: 1900, fuel: true },
  { leg: 0, x: 90, y: 195, z: 2550 },
  { leg: 0, x: 260, y: 175, z: 3200 },
  { leg: 0, x: 410, y: 205, z: 3850 },
  // Leg 2 — the canyon, following the gorge centreline.
  { leg: 1, x: 585, y: 190, z: 4500 },
  { leg: 1, x: 640, y: 165, z: 5150 },
  { leg: 1, x: 430, y: 205, z: 5800, fuel: true },
  { leg: 1, x: 380, y: 160, z: 6450 },
  { leg: 1, x: 560, y: 195, z: 7100 },
  { leg: 1, x: 470, y: 175, z: 7750 },
  // Leg 3 — harbour dusk, descending over the town to the strip.
  { leg: 2, x: 300, y: 190, z: 8400 },
  { leg: 2, x: 120, y: 170, z: 9000, fuel: true },
  { leg: 2, x: -40, y: 150, z: 9600 },
  { leg: 2, x: 30, y: 128, z: 10150 },
  { leg: 2, x: 0, y: 105, z: 10600 },
  { leg: 2, x: 0, y: 82, z: 10900 },
];

function buildCourse(difficultyId) {
  const diff = DIFFICULTIES[difficultyId] ?? DIFFICULTIES.normal;
  const rng = makeRng(20261219);

  const rings = RING_ANCHORS.map((anchor, i) => {
    const prev = RING_ANCHORS[Math.max(0, i - 1)];
    const next = RING_ANCHORS[Math.min(RING_ANCHORS.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    return {
      index: i,
      leg: anchor.leg,
      baseX: anchor.x,
      baseY: anchor.y,
      x: anchor.x,
      y: anchor.y,
      z: anchor.z,
      radius: diff.ringRadius,
      fuel: Boolean(anchor.fuel),
      dirX: dx / len,
      dirZ: dz / len,
      swayPhase: rng() * Math.PI * 2,
      swayAmp: diff.movingRings,
      state: 'waiting', // waiting | next | passed | missed
      flash: 0,
    };
  });
  if (rings.length > 0) rings[0].state = 'next';

  return {
    rings,
    storms: buildStorms(diff, rng),
    birds: buildBirds(diff, rng),
    masts: buildMasts(diff, rng),
  };
}

// Storm cells drift near — but never exactly on — the ring line.
function buildStorms(diff, rng) {
  const spots = [
    { x: -430, y: 210, z: 1550 },
    { x: 430, y: 235, z: 3050 },
    { x: 760, y: 215, z: 5450 },
    { x: 210, y: 200, z: 6800 },
    { x: -260, y: 195, z: 9300 },
    { x: 330, y: 180, z: 9900 },
    { x: -60, y: 240, z: 3500 },
    { x: 690, y: 235, z: 7450 },
  ];
  return spots.slice(0, diff.stormCount).map((s, i) => ({
    kind: 'storm',
    x: s.x + (rng() - 0.5) * 60,
    y: s.y,
    z: s.z,
    radius: 78 + rng() * 26,
    driftPhase: rng() * Math.PI * 2,
    driftAmp: 26 + rng() * 30,
    baseX: s.x,
    seed: i * 17 + 3,
    lightning: rng() * 4,
  }));
}

// Bird flocks cross the route at ring altitude.
function buildBirds(diff, rng) {
  const spots = [
    { x: -520, y: 175, z: 1050, dir: 1 },
    { x: 420, y: 185, z: 2350, dir: -1 },
    { x: 120, y: 215, z: 3550, dir: 1 },
    { x: 820, y: 185, z: 6100, dir: -1 },
    { x: 60, y: 175, z: 7300, dir: 1 },
    { x: -420, y: 165, z: 8750, dir: 1 },
    { x: 480, y: 150, z: 10250, dir: -1 },
  ];
  return spots.slice(0, diff.birdFlocks).map((s) => ({
    kind: 'birds',
    x: s.x,
    y: s.y,
    z: s.z,
    homeX: s.x,
    dir: s.dir,
    speed: 13 + rng() * 6,
    radius: 30,
    count: 7 + Math.floor(rng() * 5),
    phase: rng() * Math.PI * 2,
    scattered: 0,
  }));
}

// Radio masts stand on headlands, rims and rooftops near the line.
function buildMasts(diff, rng) {
  const spots = [
    { x: -300, z: 900 },
    { x: 190, z: 2750 },
    { x: 250, z: 4100 },
    { x: 810, z: 5900 },
    { x: 180, z: 6600 },
    { x: -190, z: 9850 },
    { x: 260, z: 10400 },
  ];
  return spots.slice(0, diff.mastCount).map((s) => {
    const ground = Math.max(terrainHeight(s.x, s.z), 4);
    return {
      kind: 'mast',
      x: s.x + (rng() - 0.5) * 30,
      z: s.z,
      groundY: ground,
      height: 78 + rng() * 34,
      radius: 15,
      blinkPhase: rng() * Math.PI * 2,
    };
  });
}

// --- scenery sets ---------------------------------------------------------

// Harbour town buildings on a loose street grid, avoiding the strip.
function buildTown() {
  const rng = makeRng(7101);
  const buildings = [];
  for (let z = TOWN.z0 + 60; z < TOWN.z1 - 40; z += 92) {
    for (let x = TOWN.x0 + 40; x < TOWN.x1 - 20; x += 86) {
      if (Math.abs(x) < 130) continue; // keep the approach clear
      if (rng() < 0.22) continue; // gaps for streets and yards
      const jx = x + (rng() - 0.5) * 34;
      const jz = z + (rng() - 0.5) * 34;
      const harbourSide = jx < -260;
      buildings.push({
        x: jx,
        z: jz,
        w: 34 + rng() * 30,
        d: 34 + rng() * 30,
        h: harbourSide ? 16 + rng() * 22 : 13 + rng() * 34,
        tone: rng(),
        roof: rng(),
        litSeed: Math.floor(rng() * 100000),
      });
    }
  }
  // The lighthouse on the harbour point, west of the town.
  buildings.push({
    x: -560, z: 10150, w: 22, d: 22, h: 74, tone: 0.9, roof: 0.1,
    litSeed: 4242, lighthouse: true,
  });
  return buildings;
}

// Puffy dawn clouds scattered along the whole route.
function buildClouds() {
  const rng = makeRng(90210);
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: -1500 + rng() * 3200,
      y: 285 + rng() * 190,
      z: -600 + rng() * 13800,
      scale: 90 + rng() * 190,
      puffs: 4 + Math.floor(rng() * 4),
      seed: Math.floor(rng() * 100000),
      drift: 1.5 + rng() * 2.5,
    });
  }
  return clouds;
}

// Trees are placed by hash so the renderer can ask for any patch of ground
// without storing a forest.
function treesInCell(ix, iz) {
  const rng = makeRng(ix * 73856093 ^ iz * 19349663);
  const trees = [];
  const count = Math.floor(rng() * 4);
  for (let i = 0; i < count; i++) {
    trees.push({
      x: ix * 180 + rng() * 180,
      z: iz * 180 + rng() * 180,
      scale: 0.8 + rng() * 0.9,
      tone: rng(),
    });
  }
  return trees;
}

// Fishing boats bobbing off the coast on leg 1.
function buildBoats() {
  const rng = makeRng(5150);
  const boats = [];
  for (let i = 0; i < 14; i++) {
    const z = 300 + rng() * 3600;
    boats.push({
      x: coastX(z) - 130 - rng() * 420,
      z,
      heading: rng() * Math.PI * 2,
      tone: rng(),
      phase: rng() * Math.PI * 2,
    });
  }
  return boats;
}

Object.assign(window.Skyward, {
  makeRng, valueNoise, coastX, ISLAND, riverX, canyonX, CANYON, TOWN,
  terrainHeight, biomeAt, buildCourse, buildTown, buildClouds,
  treesInCell, buildBoats,
});
})();
