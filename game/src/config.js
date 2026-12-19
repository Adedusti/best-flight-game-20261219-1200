// Skyward Post — shared tuning: difficulties, paint schemes, route legs and
// the flight-model constants every other module reads. Keeping the numbers
// here means the engine, renderer and HUD can never disagree about them.
// Classic scripts (not ES modules) so the game also opens straight from
// disk; each file publishes its API on the shared Skyward namespace.

window.Skyward = window.Skyward || {};
(() => {

const WORLD = {
  // The route runs north (+Z). X is east, Y is altitude in metres.
  startX: -60,
  startY: 165,
  startZ: -250,
  startHeading: 0, // radians, 0 = north, clockwise seen from above
  cruiseSpeed: 62, // m/s, about 120 kt
  boostSpeed: 90,
  brakeSpeed: 40,
  stallSpeed: 33,
  maxSpeed: 98,
  minSpeed: 30,
  ceiling: 520, // soft ceiling in metres
  maxBank: 1.05, // radians of roll
  maxClimb: 15, // m/s vertical at full pitch input
  maxSink: -17,
  turnRate: 0.62, // rad/s of heading change at full bank
};

const DIFFICULTIES = {
  easy: {
    id: 'easy',
    name: 'Easy Breeze',
    ringRadius: 58,
    movingRings: 0, // metres of ring sway amplitude
    stormCount: 3,
    birdFlocks: 3,
    mastCount: 3,
    wind: 1.6, // m/s of gust strength
    fuelDrain: 0.26, // per second at cruise
    fuelRingBonus: 22,
    hullDamageScale: 0.7,
    parTime: 300, // seconds for a top time bonus
    scoreScale: 1,
  },
  normal: {
    id: 'normal',
    name: 'Mail Run',
    ringRadius: 46,
    movingRings: 6,
    stormCount: 5,
    birdFlocks: 5,
    mastCount: 5,
    wind: 3.2,
    fuelDrain: 0.34,
    fuelRingBonus: 18,
    hullDamageScale: 1,
    parTime: 255,
    scoreScale: 1.25,
  },
  hard: {
    id: 'hard',
    name: 'Storm Post',
    ringRadius: 36,
    movingRings: 13,
    stormCount: 8,
    birdFlocks: 7,
    mastCount: 7,
    wind: 5.4,
    fuelDrain: 0.43,
    fuelRingBonus: 15,
    hullDamageScale: 1.35,
    parTime: 225,
    scoreScale: 1.6,
  },
};

const PLANE_COLORS = {
  cream: {
    id: 'cream',
    name: 'Cream',
    body: '#f2e7cf',
    bodyShade: '#d9c9a4',
    accent: '#c8432b',
    accentShade: '#9c3120',
    canopy: '#9fd4e8',
    stripe: '#c8432b',
  },
  teal: {
    id: 'teal',
    name: 'Teal',
    body: '#2e8f86',
    bodyShade: '#1f6a63',
    accent: '#f4d35e',
    accentShade: '#d9ae2e',
    canopy: '#cdeffb',
    stripe: '#f4d35e',
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    body: '#e2703a',
    bodyShade: '#b95224',
    accent: '#5b2a86',
    accentShade: '#40205f',
    canopy: '#ffe3ae',
    stripe: '#5b2a86',
  },
  navy: {
    id: 'navy',
    name: 'Navy',
    body: '#2b3a67',
    bodyShade: '#1d2949',
    accent: '#e8e4d8',
    accentShade: '#bfb9a6',
    canopy: '#a8d8f0',
    stripe: '#e8b64c',
  },
};

// The three legs of Route 7. Ring anchor points live in world.js; this is
// the human-facing description plus the light each leg is flown in.
const LEGS = [
  {
    id: 'coast',
    name: 'Leg 1 · The Coast',
    short: 'Coast',
    brief: 'Follow the shoreline north over the fishing boats.',
    dusk: 0, // 0 = full dawn, 1 = harbour dusk
  },
  {
    id: 'canyon',
    name: 'Leg 2 · The Canyon',
    short: 'Canyon',
    brief: 'Thread the river gorge between the red walls.',
    dusk: 0.45,
  },
  {
    id: 'harbour',
    name: 'Leg 3 · Harbour Dusk',
    short: 'Harbour',
    brief: 'Over the rooftops and the harbour lights, then land.',
    dusk: 1,
  },
];

const RUNWAY = {
  x: 0, // centreline
  thresholdZ: 11050, // south end, where the approach lights begin
  endZ: 12350, // north end
  halfWidth: 34,
  heading: 0, // land heading north
  // Touchdown quality gates.
  maxTouchdownKnots: 102,
  maxDescent: -7.5, // m/s, steeper than this is a crash
  maxHeadingError: 0.38, // radians off the centreline heading
};

const SCORING = {
  ringBase: 100,
  centreBonus: 60, // scaled by how close to the ring centre you pass
  fuelRingBase: 60,
  comboWindow: 14, // seconds to keep a combo alive
  comboStep: 0.25, // extra multiplier per chained ring
  comboCap: 2.5,
  missedPenalty: 40,
  landingBonus: 500,
  smoothLandingBonus: 250,
  hullBonusPerPoint: 4,
  fuelBonusPerPoint: 3,
};

const DAMAGE = {
  storm: 16,
  bird: 8,
  mast: 24,
  scrape: 10,
  invulnerableSeconds: 1.4,
};

// Unit helpers, used by the HUD readouts and the landing checks.
const msToKnots = (ms) => ms * 1.94384;
const metresToFeet = (m) => m * 3.28084;
const radToDeg = (rad) => (rad * 180) / Math.PI;

function headingDeg(headingRad) {
  let deg = radToDeg(headingRad) % 360;
  if (deg < 0) deg += 360;
  return deg;
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return `${m}:${String(rest).padStart(2, '0')}`;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Shortest signed angle from a to b, in (-PI, PI].
function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

Object.assign(window.Skyward, {
  WORLD, DIFFICULTIES, PLANE_COLORS, LEGS, RUNWAY, SCORING, DAMAGE,
  msToKnots, metresToFeet, radToDeg, headingDeg, formatTime,
  clamp, lerp, smoothstep, angleDelta,
});
})();
