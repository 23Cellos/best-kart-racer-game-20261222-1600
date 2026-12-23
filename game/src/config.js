// Every tuning number, colour and racer in one place for Pumpkin Hollow GP.
// The world is a fixed 2400x1700 logical area; the renderer scales and follows
// the camera, so no rule below depends on the screen size.
export const WORLD = { w: 2400, h: 1700 };
export const STEP = 1 / 60;
export const MAX_FRAME = 0.05;
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const TITLE_FONT = '"Trebuchet MS", system-ui, -apple-system, sans-serif';

// Closed-loop centreline control points, in racer order starting on the
// start/finish straight heading east. Catmull-Rom through these makes the
// hairpins, the top S-bend and the bottom-left swing.
export const TRACK_POINTS = [
  [620, 1390], [1180, 1450], [1700, 1390], [1990, 1180],
  [2070, 840], [1900, 540], [2030, 320], [1580, 215],
  [1180, 310], [830, 210], [470, 320], [295, 650],
  [385, 990], [255, 1190],
];

// Dirt shortcut across the south infield: from the left hairpin exit to the
// start straight. Shortcut points run from sample A to sample B (see track.js).
export const SHORTCUT_POINTS = [
  [430, 1060], [620, 1140], [860, 1225], [1100, 1305], [1300, 1375], [1450, 1415],
];
export const SHORTCUT_A = [400, 1010];
export const SHORTCUT_B = [1450, 1415];

export const TRACK = {
  asphaltHalf: 100,     // drivable asphalt half-width (px)
  shoulderHalf: 138,    // gravel shoulder out to here
  wallHalf: 245,        // hedge/fence wall beyond here
  sampleSpacing: 7,     // target px between centreline samples
};

export const KART = {
  radius: 24,
  topSpeed: 430,        // px/s on asphalt
  engine: 430,          // px/s^2 at low speed
  brake: 620,
  reverseTop: 150,
  turnRate: 3.1,        // rad/s at full lock, scaled by speed
  gripRoad: 10,         // lateral velocity killed per second (exponential)
  gripDrift: 2.0,
  gripGrass: 4.5,
  driftMinSpeed: 170,
  driftChargeTime: 1.05,
  driftBoostMin: 0.3,
};

export const SURFACES = {
  asphalt: { topFactor: 1.0, grip: KART.gripRoad, drag: 0.25 },
  shoulder: { topFactor: 0.82, grip: 7, drag: 0.7 },
  grass: { topFactor: 0.52, grip: 4.5, drag: 1.6 },
  dirt: { topFactor: 0.66, grip: 6, drag: 1.0 },       // shortcut lane
  puddle: { topFactor: 0.62, grip: 1.4, drag: 0.8 },   // ectoplasm, slippery
};

export const RACE = {
  racers: 8,
  lapsDefault: 3,
  countdownTime: 3.2,
  respawnBoxTime: 6,
  spinTime: 0.9,
  invulnerableTime: 1.6,
  shieldTime: 9,
};

// Player first (index 0). skill scales AI top speed; lane is the racing-line
// lateral offset in px; hat picks the driver drawing in render.js.
export const RACER_DEFS = [
  { name: 'You · Pippa Pumpkin', short: 'YOU', color: '#ff8c1a', dark: '#b85c06', accent: '#ffe1b0', hat: 'pumpkin', skill: 1, lane: 0, isPlayer: true },
  { name: 'Violet Vex', short: 'VEX', color: '#9b59d0', dark: '#5e2b8a', accent: '#e7c9ff', hat: 'witch', skill: 1.02, lane: -38, aiDelay: 0.4 },
  { name: 'Bram Bones', short: 'BRAM', color: '#e8e4d8', dark: '#8a8474', accent: '#37474f', hat: 'skull', skill: 1.0, lane: 30, aiDelay: 0.9 },
  { name: 'Spectra', short: 'SPEC', color: '#5fd4e6', dark: '#24798c', accent: '#e0fbff', hat: 'ghost', skill: 1.03, lane: 12, aiDelay: 0.2 },
  { name: 'Captain Gourd', short: 'CAPT', color: '#e63946', dark: '#8f1622', accent: '#ffd9dc', hat: 'captain', skill: 0.985, lane: -18, aiDelay: 1.4 },
  { name: 'Luna Moth', short: 'LUNA', color: '#7fe0a8', dark: '#2e7d52', accent: '#eafff1', hat: 'moth', skill: 1.01, lane: 44, aiDelay: 0.7 },
  { name: 'Mr. Grimm', short: 'GRIM', color: '#3f7a4e', dark: '#1d4028', accent: '#cfe8d4', hat: 'hood', skill: 0.97, lane: -48, aiDelay: 1.9 },
  { name: 'Goldie Ghoul', short: 'GOLD', color: '#f2c94c', dark: '#9a7410', accent: '#fff3cf', hat: 'crown', skill: 0.995, lane: 22, aiDelay: 1.1, shortcut: true },
];

export const ITEM = { BOOST: 'boost', BOMB: 'bomb', SHIELD: 'shield' };
export const ITEM_NAMES = { boost: 'Moonberry Boost', bomb: 'Pumpkin Bomb', shield: 'Ghost Shield' };

export const PALETTE = {
  grass: '#2e4a3a',
  grassDark: '#243b2e',
  asphalt: '#3c4356',
  asphaltEdge: '#e8e0c8',
  shoulder: '#8a7f66',
  dirt: '#8a6a48',
  nightSky: '#17142b',
  panel: 'rgba(16,14,32,0.88)',
  panelEdge: '#ffb35c',
  text: '#fff6e8',
  muted: '#cbb9a0',
  cream: '#f5ead2',
  ecto: '#57e389',
  moonberry: '#b388ff',
  ghost: '#aef3ff',
};

export const BEST_LAP_KEY = 'pumpkin-hollow.bestLapMs';
