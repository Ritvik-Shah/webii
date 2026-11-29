// ---------------------------------------------------------------------------
// Cops & Robbers: the whole game, with no React and no drawing in it.
//
// The host steps this every animation frame and draws what it returns; the
// test tools step it thousands of times with bots. It deliberately imports
// nothing (Node runs it straight from the .ts for the tests), so the map
// lives in here too.
//
// The rules, in short:
//   * Teams: roughly one cop for every three robbers, never fewer than one.
//   * Robbers win by keeping at least one of their crew free until the clock
//     runs out. Cops win the moment every robber is in jail at once.
//   * Robbers hold A at a store's door to rob it (it takes a few seconds,
//     and they must stay at the door), or tap A by a pedestrian to pickpocket.
//     Cash buys gear at Hideout Supply and can be stashed at the Hideout --
//     carried cash weighs you down and is confiscated if you're caught.
//   * Jail isn't forever: a robber serves 45s (plus 10s a wanted star) and
//     walks out. A robber at the jail door can break everyone out sooner.
//   * Cops tap A beside a robber to cuff them and send them to jail. A cop
//     who reaches a robbery or a jailbreak in progress stops it, even if the
//     robber gets away. Every arrest and every stopped crime counts towards
//     a better weapon: Taser (slows), then Net Gun, then Stun Cannon (both
//     hold a robber still for a moment).
//   * Robbers can hop fences that cops must go round, and have a Dash.
//   * The Donut Shop gives a cop a sugar rush.
// ---------------------------------------------------------------------------

export const WORLD_W = 1920;
export const WORLD_H = 1080;
export const CHAR_R = 18;

export type Role = "cop" | "robber";

export type BuildingKind =
  | "gas"
  | "donut"
  | "jewelry"
  | "gear"
  | "police"
  | "bank"
  | "apartments"
  | "mart"
  | "arcade"
  | "electronics"
  | "hideout"
  | "fountain";

export interface Building {
  id: string;
  kind: BuildingKind;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where you stand to use it. */
  door?: { x: number; y: number };
}

export const BUILDINGS: Building[] = [
  { id: "gas", kind: "gas", name: "Gas 'n' Go", x: 90, y: 70, w: 240, h: 150, door: { x: 210, y: 250 } },
  { id: "donut", kind: "donut", name: "Donut Shop", x: 580, y: 70, w: 280, h: 150, door: { x: 720, y: 250 } },
  { id: "jewelry", kind: "jewelry", name: "Jewelers", x: 1060, y: 70, w: 240, h: 150, door: { x: 1180, y: 250 } },
  { id: "gear", kind: "gear", name: "Hideout Supply", x: 1540, y: 70, w: 240, h: 150, door: { x: 1660, y: 250 } },
  { id: "fountain", kind: "fountain", name: "Fountain", x: 175, y: 480, w: 120, h: 110 },
  { id: "police", kind: "police", name: "Police HQ & Jail", x: 570, y: 420, w: 300, h: 220, door: { x: 800, y: 662 } },
  { id: "bank", kind: "bank", name: "Bank", x: 1050, y: 420, w: 300, h: 220, door: { x: 1200, y: 398 } },
  { id: "apartments", kind: "apartments", name: "Apartments", x: 1540, y: 420, w: 170, h: 220 },
  { id: "mart", kind: "mart", name: "Quik Mart", x: 90, y: 820, w: 240, h: 170, door: { x: 210, y: 800 } },
  { id: "arcade", kind: "arcade", name: "Arcade", x: 570, y: 820, w: 300, h: 180 },
  { id: "electronics", kind: "electronics", name: "Electronics", x: 1050, y: 820, w: 300, h: 170, door: { x: 1200, y: 800 } },
  { id: "hideout", kind: "hideout", name: "The Hideout", x: 1540, y: 820, w: 260, h: 180, door: { x: 1670, y: 800 } },
];

/**
 * Chain-link fences. Robbers hop them; cops have to go round. Each fenced
 * lot is still open on one side, so it is a shortcut, never a safe room.
 */
export const FENCES: { x: number; y: number; w: number; h: number }[] = [
  // The park: fenced along both roads, open towards the avenue on its right.
  { x: 40, y: 384, w: 390, h: 8 },
  { x: 40, y: 668, w: 390, h: 8 },
  // The lot behind the apartments: fenced along the top road only.
  { x: 1710, y: 384, w: 170, h: 8 },
  // The narrow alleys either side of the arcade, gated at the road end.
  { x: 530, y: 806, w: 40, h: 8 },
  { x: 870, y: 806, w: 40, h: 8 },
];

export const BUILDING_BY_ID: Record<string, Building> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

/** Roads, for drawing and for the pedestrians to walk along. */
export const ROADS_H = [330, 730];
export const ROADS_V = [480, 960, 1440];
export const ROAD_W = 100;

export interface Heist {
  /** Seconds at the door to pull it off. */
  duration: number;
  payout: number;
  /** Seconds the place stays shut afterwards. */
  cooldown: number;
  /** Big jobs ring every cop's phone. */
  alarm: boolean;
}

export const HEISTS: Record<string, Heist> = {
  gas: { duration: 2.5, payout: 100, cooldown: 30, alarm: false },
  mart: { duration: 2.5, payout: 100, cooldown: 30, alarm: false },
  electronics: { duration: 3.5, payout: 200, cooldown: 40, alarm: false },
  jewelry: { duration: 4.5, payout: 300, cooldown: 45, alarm: true },
  bank: { duration: 7, payout: 600, cooldown: 75, alarm: true },
};

export type ItemKind = "sneakers" | "smoke" | "disguise";

export const ITEMS: Record<ItemKind, { name: string; price: number; seconds: number; blurb: string }> = {
  sneakers: { name: "Sneakers", price: 120, seconds: 7, blurb: "run 45% faster" },
  smoke: { name: "Smoke Bomb", price: 150, seconds: 6, blurb: "cops in the cloud crawl and can't cuff" },
  disguise: { name: "Disguise", price: 250, seconds: 9, blurb: "look like a civilian: can't be cuffed" },
};
export const ITEM_ORDER: ItemKind[] = ["sneakers", "smoke", "disguise"];
export const MAX_ITEM = 3;

export interface Weapon {
  name: string;
  range: number;
  speed: number;
  hitRadius: number;
  /** Seconds the hit robber is slowed (Taser) or held still (the rest). */
  stun: number;
  effect: "slow" | "root";
  cooldown: number;
  /** Extra darts either side, for the spread shot. */
  spread: number;
}

/** Index = tier. Tier 0 is cuffs only. */
export const WEAPONS: (Weapon | null)[] = [
  null,
  { name: "Taser", range: 240, speed: 680, hitRadius: 14, stun: 1.6, effect: "slow", cooldown: 5, spread: 0 },
  { name: "Net Gun", range: 280, speed: 620, hitRadius: 24, stun: 0.8, effect: "root", cooldown: 5, spread: 0 },
  { name: "Stun Cannon", range: 320, speed: 720, hitRadius: 20, stun: 1.0, effect: "root", cooldown: 4.5, spread: 1 },
];
/** Crimes stopped needed for each tier. */
export const TIER_AT = [0, 3, 7, 12];
export const TIER_NAME = ["Cuffs", "Taser", "Net Gun", "Stun Cannon"];

export const COP_SPEED = 195;
export const ROBBER_SPEED = 212;
export const ARREST_RANGE = 46;
export const ZONE_RADIUS = 72;
/** A cop this close to a crime in progress stops it. */
export const FOIL_RANGE = 115;
export const PICKPOCKET_RANGE = 44;
export const JAILBREAK_SECONDS = 3.5;
/** Every robber's free move: a short burst of speed. */
export const DASH_SECONDS = 0.9;
export const DASH_BOOST = 1.7;
export const DASH_COOLDOWN = 10;
export const PROTECT_SECONDS = 3;
/** Time served before a robber walks out on their own, plus per wanted star. */
export const SENTENCE_SECONDS = 45;
export const SENTENCE_PER_STAR = 10;
export const SUGAR_SECONDS = 5;
export const SUGAR_COOLDOWN = 30;
export const SMOKE_RADIUS = 130;
export const ROUND_CHOICES = [3, 5, 10, 15];
export const DEFAULT_ROUND_MINUTES = 15;
export const COUNTDOWN_SECONDS = 3;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface Look {
  name: string;
  shirt: string;
  skin: string;
  hair: string;
}

export interface Agent {
  player: number;
  look: Look;
  role: Role;
  x: number;
  y: number;
  facing: number;
  stickX: number;
  stickY: number;
  moving: boolean;
  // Shared timers, seconds remaining.
  stunned: number;
  /** Tasered: moving at half speed. */
  slowed: number;
  protectedFor: number;
  // Robber.
  cash: number;
  stashed: number;
  items: Record<ItemKind, number>;
  jailed: boolean;
  jailSlot: number;
  /** Seconds left to serve. */
  sentence: number;
  sneakers: number;
  disguised: number;
  dash: number;
  dashReady: number;
  heat: number;
  heatClock: number;
  task: null | { kind: "rob" | "break"; site: string; progress: number; duration: number };
  // Cop.
  crimesStopped: number;
  tier: number;
  fireReady: number;
  sugar: number;
  donutReady: number;
  // Tallies for the results screen.
  stats: { loot: number; heists: number; pickpockets: number; rescues: number; jailed: number; arrests: number; foils: number; stuns: number };
}

export interface Pedestrian {
  id: number;
  x: number;
  y: number;
  toX: number;
  toY: number;
  node: number;
  speed: number;
  /** Seconds until they can be pickpocketed again. */
  wary: number;
  flee: number;
  shirt: string;
  skin: string;
}

export interface Dart {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  owner: number;
  tier: number;
}

export interface Smoke {
  id: number;
  x: number;
  y: number;
  life: number;
}

export interface SiteState {
  id: string;
  /** Seconds it stays closed. */
  closed: number;
  /** Seconds an alarm ring stays drawn round it. */
  alarm: number;
}

export interface FeedItem {
  id: number;
  at: number;
  text: string;
  tone: "cop" | "robber" | "info";
}

export type GameEvent =
  | { kind: "arrest"; cop: number; robber: number }
  | { kind: "foil"; cop: number; robber: number; site: string }
  | { kind: "alarm"; robber: number; site: string }
  | { kind: "heist"; robber: number; site: string; amount: number }
  | { kind: "pickpocket"; robber: number; amount: number }
  | { kind: "stash"; robber: number; amount: number }
  | { kind: "rescue"; robber: number; freed: number[] }
  | { kind: "stun"; cop: number; robber: number }
  | { kind: "upgrade"; cop: number; tier: number }
  | { kind: "item"; robber: number; item: ItemKind }
  | { kind: "buy"; robber: number; item: ItemKind }
  | { kind: "sugar"; cop: number }
  | { kind: "fire"; cop: number }
  | { kind: "start" }
  | { kind: "over"; winner: Role };

export interface Match {
  phase: "setup" | "countdown" | "play" | "over";
  roundMinutes: number;
  /** Seconds left in the round. */
  clock: number;
  countdown: number;
  elapsed: number;
  agents: Agent[];
  peds: Pedestrian[];
  darts: Dart[];
  smokes: Smoke[];
  sites: SiteState[];
  feed: FeedItem[];
  winner: Role | null;
  nextId: number;
  /** Drained by whoever steps the match. */
  events: GameEvent[];
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

function circleHitsRect(x: number, y: number, r: number, b: { x: number; y: number; w: number; h: number }): boolean {
  const cx = Math.max(b.x, Math.min(x, b.x + b.w));
  const cy = Math.max(b.y, Math.min(y, b.y + b.h));
  return (x - cx) ** 2 + (y - cy) ** 2 < r * r;
}

export function blockedAt(x: number, y: number, r = CHAR_R, role: Role = "robber"): boolean {
  if (x < r || y < r || x > WORLD_W - r || y > WORLD_H - r) return true;
  for (const b of BUILDINGS) if (circleHitsRect(x, y, r, b)) return true;
  if (role === "cop") for (const f of FENCES) if (circleHitsRect(x, y, r, f)) return true;
  return false;
}

function pointInBuilding(x: number, y: number): boolean {
  for (const b of BUILDINGS) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
  return false;
}

/**
 * Slide along walls rather than sticking to them, and round corners: a
 * thumb pushing straight into the corner of a building should ease the
 * character past it, not pin them there.
 */
function moveBy(a: { x: number; y: number; role: Role }, dx: number, dy: number) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6));
  const sx = dx / steps;
  const sy = dy / steps;
  const free = (x: number, y: number) => !blockedAt(x, y, CHAR_R, a.role);
  for (let i = 0; i < steps; i++) {
    const bx = a.x;
    const by = a.y;
    if (free(a.x + sx, a.y)) a.x += sx;
    if (free(a.x, a.y + sy)) a.y += sy;
    if (a.x !== bx || a.y !== by) continue;
    // Fully stuck: try the same push turned a little either way.
    const len = Math.hypot(sx, sy);
    const ang = Math.atan2(sy, sx);
    for (const turn of [0.6, -0.6, 1.2, -1.2]) {
      const nx = a.x + Math.cos(ang + turn) * len;
      const ny = a.y + Math.sin(ang + turn) * len;
      if (free(nx, ny)) {
        a.x = nx;
        a.y = ny;
        break;
      }
    }
  }
}

// Pedestrians walk a little graph laid along the road centre lines.
const PED_NODES: { x: number; y: number }[] = [];
const PED_EDGES: number[][] = [];
(() => {
  const xs = [60, ...ROADS_V, WORLD_W - 60];
  const ys = [60, ...ROADS_H, WORLD_H - 60];
  const index = new Map<string, number>();
  const add = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (!index.has(key)) {
      index.set(key, PED_NODES.length);
      PED_NODES.push({ x, y });
      PED_EDGES.push([]);
    }
    return index.get(key)!;
  };
  const link = (a: number, b: number) => {
    PED_EDGES[a].push(b);
    PED_EDGES[b].push(a);
  };
  for (const y of ROADS_H) for (let i = 0; i < xs.length - 1; i++) link(add(xs[i], y), add(xs[i + 1], y));
  for (const x of ROADS_V) for (let i = 0; i < ys.length - 1; i++) link(add(x, ys[i]), add(x, ys[i + 1]));
})();

// ---------------------------------------------------------------------------
// Setting up
// ---------------------------------------------------------------------------

/** Roughly one cop per three robbers: 2-5 players get 1 cop, 6-9 get 2, 10 get 3. */
export function copsFor(players: number): number {
  return Math.max(1, Math.floor((players + 2) / 4));
}

export function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Pick who's a cop. Returns the set of cop player numbers. */
export function drawTeams(players: number[], random: () => number): number[] {
  return shuffled(players, random).slice(0, copsFor(players.length));
}

const PED_SHIRTS = ["#d9a441", "#7a9a3b", "#9a5ab0", "#4aa3a0", "#c46a3b", "#6b7a8f", "#b0476a", "#3f7f5a"];
const PED_SKINS = ["#f2c9a0", "#e8a978", "#c98a5b", "#a56b3e", "#8a5a3a", "#f7d9b6"];

function makeAgent(player: number, look: Look, role: Role): Agent {
  return {
    player,
    look,
    role,
    x: 0,
    y: 0,
    facing: -Math.PI / 2,
    stickX: 0,
    stickY: 0,
    moving: false,
    stunned: 0,
    slowed: 0,
    protectedFor: 0,
    cash: 0,
    stashed: 0,
    items: { sneakers: 0, smoke: 0, disguise: 0 },
    jailed: false,
    jailSlot: -1,
    sentence: 0,
    sneakers: 0,
    disguised: 0,
    dash: 0,
    dashReady: 0,
    heat: 0,
    heatClock: 0,
    task: null,
    crimesStopped: 0,
    tier: 0,
    fireReady: 0,
    sugar: 0,
    donutReady: 0,
    stats: { loot: 0, heists: 0, pickpockets: 0, rescues: 0, jailed: 0, arrests: 0, foils: 0, stuns: 0 },
  };
}

export function newMatch(roster: { player: number; look: Look }[], cops: number[], random: () => number, roundMinutes = DEFAULT_ROUND_MINUTES): Match {
  const m: Match = {
    phase: "setup",
    roundMinutes,
    clock: roundMinutes * 60,
    countdown: COUNTDOWN_SECONDS,
    elapsed: 0,
    agents: roster.map((r) => makeAgent(r.player, r.look, cops.includes(r.player) ? "cop" : "robber")),
    peds: [],
    darts: [],
    smokes: [],
    sites: BUILDINGS.filter((b) => b.door).map((b) => ({ id: b.id, closed: 0, alarm: 0 })),
    feed: [],
    winner: null,
    nextId: 1,
    events: [],
  };
  for (let i = 0; i < 12; i++) {
    const node = Math.floor(random() * PED_NODES.length);
    const start = PED_NODES[node];
    m.peds.push({
      id: m.nextId++,
      x: start.x,
      y: start.y,
      toX: start.x,
      toY: start.y,
      node,
      speed: 45 + random() * 25,
      wary: 0,
      flee: 0,
      shirt: PED_SHIRTS[i % PED_SHIRTS.length],
      skin: PED_SKINS[Math.floor(random() * PED_SKINS.length)],
    });
  }
  placeEveryone(m);
  return m;
}

/** Cops line up outside HQ, robbers outside the Hideout. */
function placeEveryone(m: Match) {
  const cops = m.agents.filter((a) => a.role === "cop");
  const robbers = m.agents.filter((a) => a.role === "robber");
  cops.forEach((a, i) => {
    a.x = 610 + (i % 4) * 46;
    a.y = 712 + Math.floor(i / 4) * 40;
    a.facing = Math.PI / 2;
  });
  // Robbers scatter from a few hideaways, so no single cop can scoop them up.
  const spots = [
    { x: 1600, y: 740 },
    { x: 100, y: 440 },
    { x: 1780, y: 520 },
    { x: 240, y: 1035 },
  ];
  robbers.forEach((a, i) => {
    const spot = spots[i % spots.length];
    const k = Math.floor(i / spots.length);
    a.x = spot.x + k * 44;
    a.y = spot.y;
    a.facing = -Math.PI / 2;
  });
}

/** Swap teams around: on a rematch the cops become robbers where possible. */
export function rematchTeams(m: Match, random: () => number): number[] {
  const players = m.agents.map((a) => a.player);
  const want = copsFor(players.length);
  const exRobbers = shuffled(m.agents.filter((a) => a.role === "robber").map((a) => a.player), random);
  const exCops = shuffled(m.agents.filter((a) => a.role === "cop").map((a) => a.player), random);
  return [...exRobbers, ...exCops].slice(0, want);
}

export function setTeams(m: Match, cops: number[]) {
  if (m.phase !== "setup") return;
  for (const a of m.agents) a.role = cops.includes(a.player) ? "cop" : "robber";
  placeEveryone(m);
}

export function setRoundMinutes(m: Match, minutes: number) {
  if (m.phase !== "setup") return;
  m.roundMinutes = minutes;
  m.clock = minutes * 60;
}

export function startMatch(m: Match) {
  if (m.phase !== "setup") return;
  if (!m.agents.some((a) => a.role === "cop") || !m.agents.some((a) => a.role === "robber")) return;
  m.phase = "countdown";
  m.countdown = COUNTDOWN_SECONDS;
  m.clock = m.roundMinutes * 60;
  placeEveryone(m);
  for (const a of m.agents) if (a.role === "robber") a.protectedFor = PROTECT_SECONDS;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const agentOf = (m: Match, player: number) => m.agents.find((a) => a.player === player);
export const siteOf = (m: Match, id: string) => m.sites.find((s) => s.id === id);
export const freeRobbers = (m: Match) => m.agents.filter((a) => a.role === "robber" && !a.jailed);
export const jailedRobbers = (m: Match) => m.agents.filter((a) => a.role === "robber" && a.jailed);

export function speedOf(m: Match, a: Agent): number {
  if (a.role === "cop") {
    let s = COP_SPEED;
    if (a.sugar > 0) s *= 1.25;
    if (inSmoke(m, a.x, a.y)) s *= 0.45;
    return s;
  }
  let s = ROBBER_SPEED * (1 - Math.min(0.15, a.cash / 4000));
  if (a.sneakers > 0) s *= 1.45;
  if (a.dash > 0) s *= DASH_BOOST;
  if (a.slowed > 0) s *= 0.5;
  return s;
}

export function inSmoke(m: Match, x: number, y: number): boolean {
  return m.smokes.some((s) => dist(s.x, s.y, x, y) < SMOKE_RADIUS);
}

/** Can a cop lay a hand (or a dart) on this robber right now? */
export function catchable(a: Agent): boolean {
  return a.role === "robber" && !a.jailed && a.protectedFor <= 0 && a.disguised <= 0;
}

export function doorNear(a: Agent, kinds?: BuildingKind[]): Building | null {
  let best: Building | null = null;
  let bestD = ZONE_RADIUS;
  for (const b of BUILDINGS) {
    if (!b.door || (kinds && !kinds.includes(b.kind))) continue;
    const d = dist(a.x, a.y, b.door.x, b.door.y);
    if (d <= bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

function nearestCatchable(m: Match, cop: Agent, range: number): Agent | null {
  let best: Agent | null = null;
  let bestD = range;
  for (const r of m.agents) {
    if (!catchable(r)) continue;
    const d = dist(cop.x, cop.y, r.x, r.y);
    if (d <= bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

function nearestPed(m: Match, a: Agent): Pedestrian | null {
  let best: Pedestrian | null = null;
  let bestD = PICKPOCKET_RANGE;
  for (const p of m.peds) {
    if (p.wary > 0) continue;
    const d = dist(a.x, a.y, p.x, p.y);
    if (d <= bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/** What A does for this player right now -- the phone labels its button with this. */
export function contextAction(m: Match, a: Agent): { label: string; enabled: boolean; hint: string } {
  if (m.phase !== "play") return { label: "—", enabled: false, hint: "" };
  if (a.role === "cop") {
    if (a.stunned > 0) return { label: "Cuff", enabled: false, hint: "" };
    const target = nearestCatchable(m, a, ARREST_RANGE);
    if (inSmoke(m, a.x, a.y)) return { label: "Cuff", enabled: false, hint: "You're in the smoke: can't see to cuff anyone." };
    if (target) return { label: `Cuff ${target.look.name}`, enabled: true, hint: `${target.look.name} is right here: cuff them!` };
    const door = doorNear(a, ["donut"]);
    if (door) {
      if (a.donutReady > 0) return { label: "Donut", enabled: false, hint: `Still full. Another donut in ${Math.ceil(a.donutReady)}s.` };
      return { label: "Donut", enabled: true, hint: "Grab a donut for a sugar rush." };
    }
    return { label: "Cuff", enabled: false, hint: "" };
  }
  // Robber.
  if (a.jailed) return { label: "—", enabled: false, hint: "" };
  if (a.stunned > 0) return { label: "Stunned", enabled: false, hint: "Stunned! Shake it off..." };
  if (a.task) {
    return { label: a.task.kind === "rob" ? "Robbing…" : "Freeing…", enabled: false, hint: "Hold still at the door until the bar fills. Move to bail out." };
  }
  const door = doorNear(a);
  if (door) {
    const heist = HEISTS[door.id];
    const site = siteOf(m, door.id);
    if (heist && site) {
      if (site.closed > 0) return { label: "Closed", enabled: false, hint: `${door.name} is shut for ${Math.ceil(site.closed)}s.` };
      return { label: `Rob $${heist.payout}`, enabled: true, hint: `Rob the ${door.name}: ${heist.duration}s at the door${heist.alarm ? ", and the alarm will ring" : ""}.` };
    }
    if (door.kind === "police") {
      const inside = jailedRobbers(m).length;
      if (inside > 0) return { label: `Free ${inside}`, enabled: true, hint: `Break ${inside} out of jail: ${JAILBREAK_SECONDS}s at the door.` };
      return { label: "Jail", enabled: false, hint: "The jail is empty. Keep it that way." };
    }
    if (door.kind === "hideout") {
      if (a.cash > 0) return { label: `Stash $${a.cash}`, enabled: true, hint: "Stash your cash: safe from the cops, and lighter to run with." };
      return { label: "Stash", enabled: false, hint: `The Hideout. $${a.stashed} stashed.` };
    }
    if (door.kind === "gear") return { label: "Shop", enabled: false, hint: "Hideout Supply: buy gear below." };
    if (door.kind === "donut") return { label: "Donuts", enabled: false, hint: "Cops only. Don't hang around here." };
  }
  if (nearestPed(m, a)) return { label: "Pickpocket", enabled: true, hint: "Lift a wallet." };
  return { label: "Rob", enabled: false, hint: "" };
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

export function setStick(m: Match, player: number, x: number, y: number) {
  const a = agentOf(m, player);
  if (!a) return;
  const len = Math.hypot(x, y);
  const k = len > 1 ? 1 / len : 1;
  a.stickX = Number.isFinite(x) ? x * k : 0;
  a.stickY = Number.isFinite(y) ? y * k : 0;
}

function say(m: Match, text: string, tone: FeedItem["tone"]) {
  m.feed.unshift({ id: m.nextId++, at: m.elapsed, text, tone });
  if (m.feed.length > 6) m.feed.length = 6;
}

/**
 * Crimes a cop needs to stop to reach this weapon. A big crew commits far
 * more crimes, so the bar rises with it -- otherwise a ten-player game
 * hands every cop the Stun Cannon in the first few minutes.
 */
export function tierThreshold(m: Match, tier: number): number {
  const crew = m.agents.filter((a) => a.role === "robber").length;
  const cops = Math.max(1, m.agents.filter((a) => a.role === "cop").length);
  return Math.round(TIER_AT[tier] * Math.max(1, crew / cops / 3));
}

function credit(m: Match, cop: Agent, amount: number) {
  const before = cop.tier;
  cop.crimesStopped += amount;
  while (cop.tier < TIER_AT.length - 1 && cop.crimesStopped >= tierThreshold(m, cop.tier + 1)) cop.tier += 1;
  if (cop.tier > before) {
    m.events.push({ kind: "upgrade", cop: cop.player, tier: cop.tier });
    say(m, `${cop.look.name} upgraded to the ${TIER_NAME[cop.tier]}!`, "cop");
  }
}

function jail(m: Match, cop: Agent, robber: Agent) {
  const used = new Set(jailedRobbers(m).map((r) => r.jailSlot));
  let slot = 0;
  while (used.has(slot)) slot++;
  const bonus = robber.heat >= 3 ? 1 : 0;
  robber.sentence = SENTENCE_SECONDS + SENTENCE_PER_STAR * robber.heat;
  robber.jailed = true;
  robber.jailSlot = slot;
  robber.task = null;
  robber.stunned = 0;
  robber.sneakers = 0;
  robber.stickX = 0;
  robber.stickY = 0;
  const seized = robber.cash;
  robber.cash = 0;
  robber.heat = 0;
  robber.stats.jailed += 1;
  const cell = jailCell(slot);
  robber.x = cell.x;
  robber.y = cell.y;
  cop.stats.arrests += 1;
  m.events.push({ kind: "arrest", cop: cop.player, robber: robber.player });
  say(m, `${cop.look.name} cuffed ${robber.look.name}${seized > 0 ? ` and seized $${seized}` : ""}!`, "cop");
  credit(m, cop, 1 + bonus);
  if (freeRobbers(m).length === 0) finish(m, "cop");
}

/** Out of the cell, onto the street outside the jail door. */
function release(f: Agent, i: number) {
  const door = BUILDING_BY_ID.police.door!;
  f.jailed = false;
  f.jailSlot = -1;
  f.sentence = 0;
  f.protectedFor = PROTECT_SECONDS;
  f.x = door.x - 40 + (i % 4) * 28;
  f.y = door.y + 30 + Math.floor(i / 4) * 26;
}

/** Where the nth prisoner stands, inside the cell block on the HQ's right. */
export function jailCell(slot: number): { x: number; y: number } {
  const col = slot % 4;
  const row = Math.floor(slot / 4);
  return { x: 744 + col * 34, y: 470 + row * 44 };
}

function fire(m: Match, cop: Agent) {
  const weapon = WEAPONS[cop.tier];
  if (!weapon || cop.fireReady > 0 || cop.stunned > 0 || inSmoke(m, cop.x, cop.y)) return;
  // A little aim assist: phones are not precise. Snap to the closest robber
  // roughly where you're facing.
  let angle = cop.facing;
  let best = Infinity;
  for (const r of m.agents) {
    if (!catchable(r)) continue;
    const d = dist(cop.x, cop.y, r.x, r.y);
    if (d > weapon.range * 1.05) continue;
    const toward = Math.atan2(r.y - cop.y, r.x - cop.x);
    const off = Math.abs(Math.atan2(Math.sin(toward - cop.facing), Math.cos(toward - cop.facing)));
    if (off < 0.6 && d + off * 200 < best) {
      best = d + off * 200;
      angle = toward;
    }
  }
  cop.fireReady = weapon.cooldown;
  for (let i = -weapon.spread; i <= weapon.spread; i++) {
    const a = angle + i * 0.2;
    m.darts.push({
      id: m.nextId++,
      x: cop.x + Math.cos(a) * (CHAR_R + 6),
      y: cop.y + Math.sin(a) * (CHAR_R + 6),
      vx: Math.cos(a) * weapon.speed,
      vy: Math.sin(a) * weapon.speed,
      life: weapon.range / weapon.speed,
      owner: cop.player,
      tier: cop.tier,
    });
  }
  m.events.push({ kind: "fire", cop: cop.player });
}

function useItem(m: Match, a: Agent, item: ItemKind) {
  if (a.role !== "robber" || a.jailed || a.stunned > 0 || a.items[item] <= 0) return;
  a.items[item] -= 1;
  if (item === "sneakers") a.sneakers = ITEMS.sneakers.seconds;
  if (item === "smoke") m.smokes.push({ id: m.nextId++, x: a.x, y: a.y, life: ITEMS.smoke.seconds });
  if (item === "disguise") {
    a.disguised = ITEMS.disguise.seconds;
    a.task = null;
  }
  m.events.push({ kind: "item", robber: a.player, item });
  if (item === "smoke") say(m, `${a.look.name} threw a smoke bomb!`, "robber");
}

function buy(m: Match, a: Agent, item: ItemKind) {
  if (a.role !== "robber" || a.jailed || !doorNear(a, ["gear"])) return;
  const price = ITEMS[item].price;
  if (a.cash < price || a.items[item] >= MAX_ITEM) return;
  a.cash -= price;
  a.items[item] += 1;
  m.events.push({ kind: "buy", robber: a.player, item });
}

/** Everything a phone button can do. Ids: act, fire, dash, use:<item>, buy:<item>. */
export function press(m: Match, player: number, id: string) {
  const a = agentOf(m, player);
  if (!a || m.phase !== "play") return;
  if (id === "fire" && a.role === "cop") return fire(m, a);
  if (id === "dash") {
    if (a.role !== "robber" || a.jailed || a.stunned > 0 || a.dashReady > 0) return;
    a.dash = DASH_SECONDS;
    a.dashReady = DASH_COOLDOWN;
    a.task = null;
    return;
  }
  if (id.startsWith("use:")) return useItem(m, a, id.slice(4) as ItemKind);
  if (id.startsWith("buy:")) return buy(m, a, id.slice(4) as ItemKind);
  if (id !== "act") return;
  if (!contextAction(m, a).enabled) return;

  if (a.role === "cop") {
    const target = nearestCatchable(m, a, ARREST_RANGE);
    if (target) return jail(m, a, target);
    if (doorNear(a, ["donut"]) && a.donutReady <= 0) {
      a.sugar = SUGAR_SECONDS;
      a.donutReady = SUGAR_COOLDOWN;
      m.events.push({ kind: "sugar", cop: a.player });
    }
    return;
  }

  const door = doorNear(a);
  if (door && HEISTS[door.id]) {
    const heist = HEISTS[door.id];
    a.disguised = 0;
    a.task = { kind: "rob", site: door.id, progress: 0, duration: heist.duration };
    if (heist.alarm) {
      siteOf(m, door.id)!.alarm = heist.duration + 2;
      m.events.push({ kind: "alarm", robber: a.player, site: door.id });
      say(m, `ALARM! ${a.look.name} is robbing the ${door.name}!`, "robber");
    }
    return;
  }
  if (door?.kind === "police") {
    a.disguised = 0;
    a.task = { kind: "break", site: door.id, progress: 0, duration: JAILBREAK_SECONDS };
    siteOf(m, door.id)!.alarm = JAILBREAK_SECONDS + 1;
    m.events.push({ kind: "alarm", robber: a.player, site: door.id });
    say(m, `JAILBREAK! ${a.look.name} is at the jail door!`, "robber");
    return;
  }
  if (door?.kind === "hideout" && a.cash > 0) {
    const amount = a.cash;
    a.stashed += amount;
    a.cash = 0;
    m.events.push({ kind: "stash", robber: a.player, amount });
    return;
  }
  const ped = nearestPed(m, a);
  if (ped) {
    const amount = 30 + Math.floor(((ped.id * 7919 + Math.floor(m.elapsed * 10)) % 31));
    a.cash += amount;
    a.stats.loot += amount;
    a.stats.pickpockets += 1;
    ped.wary = 30;
    ped.flee = 2.5;
    m.events.push({ kind: "pickpocket", robber: a.player, amount });
  }
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

function finish(m: Match, winner: Role) {
  if (m.phase === "over") return;
  m.phase = "over";
  m.winner = winner;
  for (const a of m.agents) {
    a.stickX = 0;
    a.stickY = 0;
    a.task = null;
  }
  m.events.push({ kind: "over", winner });
  say(m, winner === "cop" ? "Every robber is behind bars. The cops win!" : "Time's up! The robbers got away with it!", winner === "cop" ? "cop" : "robber");
}

function stepPeds(m: Match, dt: number, random: () => number) {
  for (const p of m.peds) {
    p.wary = Math.max(0, p.wary - dt);
    p.flee = Math.max(0, p.flee - dt);
    const speed = p.flee > 0 ? 150 : p.speed;
    const d = dist(p.x, p.y, p.toX, p.toY);
    if (d < 4) {
      const options = PED_EDGES[p.node];
      p.node = options[Math.floor(random() * options.length)];
      const n = PED_NODES[p.node];
      // Walk a little to one side of the centre line, like a sidewalk.
      const lane = (random() - 0.5) * 50;
      p.toX = n.x + (ROADS_V.includes(n.x) ? lane : 0);
      p.toY = n.y + (ROADS_H.includes(n.y) ? lane : 0);
      continue;
    }
    const step = Math.min(d, speed * dt);
    p.x += ((p.toX - p.x) / d) * step;
    p.y += ((p.toY - p.y) / d) * step;
  }
}

export function step(m: Match, dt: number, random: () => number = Math.random) {
  if (m.phase === "setup" || m.phase === "over") {
    stepPeds(m, dt, random);
    return;
  }
  if (m.phase === "countdown") {
    m.countdown -= dt;
    stepPeds(m, dt, random);
    if (m.countdown <= 0) {
      m.phase = "play";
      m.events.push({ kind: "start" });
      say(m, "Go! Robbers: stay free. Cops: lock them all up.", "info");
    }
    return;
  }

  m.elapsed += dt;
  m.clock -= dt;
  stepPeds(m, dt, random);

  for (const s of m.sites) {
    s.closed = Math.max(0, s.closed - dt);
    s.alarm = Math.max(0, s.alarm - dt);
  }
  for (const s of m.smokes) s.life -= dt;
  m.smokes = m.smokes.filter((s) => s.life > 0);

  // --- movement ---
  for (const a of m.agents) {
    a.stunned = Math.max(0, a.stunned - dt);
    a.slowed = Math.max(0, a.slowed - dt);
    a.protectedFor = Math.max(0, a.protectedFor - dt);
    a.sneakers = Math.max(0, a.sneakers - dt);
    a.disguised = Math.max(0, a.disguised - dt);
    a.dash = Math.max(0, a.dash - dt);
    a.dashReady = Math.max(0, a.dashReady - dt);
    a.sugar = Math.max(0, a.sugar - dt);
    a.donutReady = Math.max(0, a.donutReady - dt);
    a.fireReady = Math.max(0, a.fireReady - dt);
    if (a.role === "robber" && a.heat > 0) {
      a.heatClock += dt;
      if (a.heatClock >= 45) {
        a.heatClock = 0;
        a.heat -= 1;
      }
    }
    a.moving = false;
    if (a.jailed || a.stunned > 0) continue;
    const mag = Math.hypot(a.stickX, a.stickY);
    if (mag < 0.15) continue;
    // A job needs you at the door: pushing the stick properly walks off it.
    if (a.task && mag > 0.5) a.task = null;
    const speed = speedOf(m, a) * Math.min(1, mag);
    moveBy(a, (a.stickX / mag) * speed * dt, (a.stickY / mag) * speed * dt);
    a.facing = Math.atan2(a.stickY, a.stickX);
    a.moving = true;
  }

  // --- time served ---
  for (const r of m.agents) {
    if (!r.jailed) continue;
    r.sentence = Math.max(0, r.sentence - dt);
    if (r.sentence > 0) continue;
    release(r, 0);
    say(m, `${r.look.name} served their time and walked out.`, "info");
  }

  // --- darts ---
  for (const d of m.darts) {
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.life -= dt;
    if (pointInBuilding(d.x, d.y) || inSmoke(m, d.x, d.y) || d.x < 0 || d.y < 0 || d.x > WORLD_W || d.y > WORLD_H) {
      d.life = 0;
      continue;
    }
    const weapon = WEAPONS[d.tier]!;
    for (const r of m.agents) {
      if (!catchable(r) || r.stunned > 0) continue;
      if (dist(d.x, d.y, r.x, r.y) > CHAR_R + weapon.hitRadius) continue;
      d.life = 0;
      if (weapon.effect === "root") r.stunned = weapon.stun;
      else r.slowed = weapon.stun;
      r.task = null;
      const cop = agentOf(m, d.owner);
      if (cop) cop.stats.stuns += 1;
      m.events.push({ kind: "stun", cop: d.owner, robber: r.player });
      break;
    }
  }
  m.darts = m.darts.filter((d) => d.life > 0);

  // --- crimes in progress ---
  const cops = m.agents.filter((a) => a.role === "cop");
  for (const r of m.agents) {
    if (r.role !== "robber" || !r.task) continue;
    const b = BUILDING_BY_ID[r.task.site];
    const door = b.door!;
    if (dist(r.x, r.y, door.x, door.y) > ZONE_RADIUS + 10) {
      r.task = null; // walked off the job
      continue;
    }
    // A cop arriving stops it -- whether or not they catch anyone.
    let foiler: Agent | null = null;
    let best = FOIL_RANGE;
    for (const c of cops) {
      if (c.stunned > 0) continue;
      const d = Math.min(dist(c.x, c.y, r.x, r.y), dist(c.x, c.y, door.x, door.y));
      if (d < best) {
        best = d;
        foiler = c;
      }
    }
    if (foiler) {
      const site = siteOf(m, b.id)!;
      if (r.task.kind === "rob") site.closed = Math.max(site.closed, 8);
      site.alarm = 0;
      foiler.stats.foils += 1;
      m.events.push({ kind: "foil", cop: foiler.player, robber: r.player, site: b.id });
      say(m, `${foiler.look.name} stopped ${r.task.kind === "rob" ? `a robbery at the ${b.name}` : "a jailbreak"}!`, "cop");
      r.task = null;
      credit(m, foiler, 1);
      continue;
    }
    r.task.progress += dt;
    if (r.task.progress < r.task.duration) continue;

    if (r.task.kind === "rob") {
      const heist = HEISTS[b.id];
      r.cash += heist.payout;
      r.stats.loot += heist.payout;
      r.stats.heists += 1;
      r.heat = Math.min(5, r.heat + (b.id === "bank" ? 2 : 1));
      r.heatClock = 0;
      const site = siteOf(m, b.id)!;
      site.closed = heist.cooldown;
      site.alarm = 0;
      m.events.push({ kind: "heist", robber: r.player, site: b.id, amount: heist.payout });
      say(m, `${r.look.name} robbed the ${b.name} for $${heist.payout}!`, "robber");
    } else {
      const freed = jailedRobbers(m);
      freed.forEach((f, i) => release(f, i));
      r.stats.rescues += freed.length;
      siteOf(m, b.id)!.alarm = 0;
      m.events.push({ kind: "rescue", robber: r.player, freed: freed.map((f) => f.player) });
      say(m, `${r.look.name} broke ${freed.map((f) => f.look.name).join(", ")} out of jail!`, "robber");
    }
    r.task = null;
  }

  if (m.clock <= 0) {
    m.clock = 0;
    finish(m, "robber");
  }
}

// ---------------------------------------------------------------------------
// What the TV, the mirrors and the bots see
// ---------------------------------------------------------------------------

export interface AgentView {
  player: number;
  name: string;
  shirt: string;
  skin: string;
  hair: string;
  role: Role;
  x: number;
  y: number;
  facing: number;
  moving: boolean;
  jailed: boolean;
  sentence: number;
  stunned: number;
  slowed: number;
  protectedFor: number;
  disguised: number;
  sneakers: number;
  dash: number;
  dashReady: number;
  sugar: number;
  cash: number;
  stashed: number;
  heat: number;
  tier: number;
  crimesStopped: number;
  items: Record<ItemKind, number>;
  task: Agent["task"];
  stats: Agent["stats"];
}

export interface MatchView {
  phase: Match["phase"];
  roundMinutes: number;
  clock: number;
  countdown: number;
  winner: Role | null;
  agents: AgentView[];
  peds: { id: number; x: number; y: number; shirt: string; skin: string; flee: number }[];
  darts: { id: number; x: number; y: number; vx: number; vy: number; tier: number }[];
  smokes: { id: number; x: number; y: number; life: number }[];
  sites: SiteState[];
  feed: FeedItem[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function viewOf(m: Match): MatchView {
  return {
    phase: m.phase,
    roundMinutes: m.roundMinutes,
    clock: r1(m.clock),
    countdown: r1(m.countdown),
    winner: m.winner,
    agents: m.agents.map((a) => ({
      player: a.player,
      name: a.look.name,
      shirt: a.look.shirt,
      skin: a.look.skin,
      hair: a.look.hair,
      role: a.role,
      x: r1(a.x),
      y: r1(a.y),
      facing: Math.round(a.facing * 100) / 100,
      moving: a.moving,
      jailed: a.jailed,
      sentence: r1(a.sentence),
      stunned: r1(a.stunned),
      slowed: r1(a.slowed),
      protectedFor: r1(a.protectedFor),
      disguised: r1(a.disguised),
      sneakers: r1(a.sneakers),
      dash: r1(a.dash),
      dashReady: r1(a.dashReady),
      sugar: r1(a.sugar),
      cash: a.cash,
      stashed: a.stashed,
      heat: a.heat,
      tier: a.tier,
      crimesStopped: a.crimesStopped,
      items: { ...a.items },
      task: a.task ? { ...a.task, progress: r1(a.task.progress) } : null,
      stats: { ...a.stats },
    })),
    peds: m.peds.map((p) => ({ id: p.id, x: r1(p.x), y: r1(p.y), shirt: p.shirt, skin: p.skin, flee: r1(p.flee) })),
    darts: m.darts.map((d) => ({ id: d.id, x: r1(d.x), y: r1(d.y), vx: d.vx, vy: d.vy, tier: d.tier })),
    smokes: m.smokes.map((s) => ({ id: s.id, x: s.x, y: s.y, life: r1(s.life) })),
    sites: m.sites.map((s) => ({ ...s, closed: r1(s.closed), alarm: r1(s.alarm) })),
    feed: m.feed,
  };
}

/** Robbers' combined haul, stashed and carried. */
export function crewLoot(v: { agents: { role: Role; cash: number; stashed: number }[] }): number {
  return v.agents.filter((a) => a.role === "robber").reduce((n, a) => n + a.cash + a.stashed, 0);
}
