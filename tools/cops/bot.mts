// A Cops & Robbers player that decides from what's on the TV: where everyone
// is, who's in jail, which stores are open. Used two ways -- stepping the
// simulation directly in cops-sim-test.mts, and driving real mock phones in
// tools/mock-phone/cops.mjs, where its "view" is the snapshot the /watch
// mirror receives.
import {
  ARREST_RANGE,
  BUILDINGS,
  BUILDING_BY_ID,
  CHAR_R,
  HEISTS,
  ITEMS,
  WEAPONS,
  WORLD_H,
  WORLD_W,
  ZONE_RADIUS,
  blockedAt,
  type AgentView,
  type MatchView,
} from "../../src/screen/games/cops/sim.ts";

// ---------------------------------------------------------------------------
// Navigation: A* over a coarse grid of walkable cells.
// ---------------------------------------------------------------------------

const CELL = 30;
const COLS = Math.ceil(WORLD_W / CELL);
const ROWS = Math.ceil(WORLD_H / CELL);
type Role = "cop" | "robber";
// Cops and robbers see different maps: robbers hop the fences.
const GRIDS: Record<Role, Uint8Array> = { cop: new Uint8Array(COLS * ROWS), robber: new Uint8Array(COLS * ROWS) };
for (const role of ["cop", "robber"] as Role[]) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      GRIDS[role][r * COLS + c] = blockedAt(c * CELL + CELL / 2, r * CELL + CELL / 2, CHAR_R + 1, role) ? 0 : 1;
    }
  }
}

function cellOf(open: Uint8Array, x: number, y: number): number {
  const c = Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL)));
  const r = Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL)));
  let best = r * COLS + c;
  if (open[best]) return best;
  // Nearest open cell.
  for (let rad = 1; rad < 6; rad++) {
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= ROWS || cc >= COLS) continue;
        if (open[rr * COLS + cc]) return rr * COLS + cc;
      }
    }
  }
  return best;
}

const center = (cell: number) => ({ x: (cell % COLS) * CELL + CELL / 2, y: Math.floor(cell / COLS) * CELL + CELL / 2 });

/** Straight line clear of buildings? */
function clearLine(ax: number, ay: number, bx: number, by: number, role: Role = "robber", pad = 0): boolean {
  const d = Math.hypot(bx - ax, by - ay);
  const steps = Math.ceil(d / 12);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (blockedAt(ax + (bx - ax) * t, ay + (by - ay) * t, CHAR_R + pad, role)) return false;
  }
  return true;
}

function path(role: Role, fromX: number, fromY: number, toX: number, toY: number): { x: number; y: number }[] {
  const open = GRIDS[role];
  const start = cellOf(open, fromX, fromY);
  const goal = cellOf(open, toX, toY);
  const g = new Float32Array(COLS * ROWS).fill(Infinity);
  const came = new Int32Array(COLS * ROWS).fill(-1);
  const heap: [number, number][] = [];
  const push = (f: number, n: number) => {
    heap.push([f, n]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const gc = center(goal);
  g[start] = 0;
  push(0, start);
  while (heap.length) {
    const [, n] = pop();
    if (n === goal) break;
    const c = n % COLS;
    const r = Math.floor(n / COLS);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= ROWS || cc >= COLS) continue;
        const nn = rr * COLS + cc;
        if (!open[nn]) continue;
        if (dr && dc && (!open[r * COLS + cc] || !open[rr * COLS + c])) continue;
        const cost = g[n] + (dr && dc ? 1.414 : 1);
        if (cost >= g[nn]) continue;
        g[nn] = cost;
        came[nn] = n;
        const p = center(nn);
        push(cost + Math.hypot(p.x - gc.x, p.y - gc.y) / CELL, nn);
      }
    }
  }
  const out: { x: number; y: number }[] = [{ x: toX, y: toY }];
  let n = came[goal];
  while (n >= 0 && n !== start) {
    out.push(center(n));
    n = came[n];
  }
  return out.reverse();
}

/** Walking distance from (x, y) to every cell, for this role's map. */
function field(role: Role, x: number, y: number): Float32Array {
  const open = GRIDS[role];
  const out = new Float32Array(COLS * ROWS).fill(1e9);
  const start = cellOf(open, x, y);
  out[start] = 0;
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const n = queue[qi];
    const c = n % COLS;
    const r = Math.floor(n / COLS);
    const next = [r > 0 ? n - COLS : -1, r < ROWS - 1 ? n + COLS : -1, c > 0 ? n - 1 : -1, c < COLS - 1 ? n + 1 : -1];
    for (const nn of next) {
      if (nn < 0 || !open[nn] || out[nn] <= out[n] + CELL) continue;
      out[nn] = out[n] + CELL;
      queue.push(nn);
    }
  }
  return out;
}

/** Stick direction that heads for (x, y) around the buildings. */
function steer(me: AgentView, x: number, y: number): { x: number; y: number } {
  const d = Math.hypot(x - me.x, y - me.y);
  if (d < 6) return { x: 0, y: 0 };
  let tx = x;
  let ty = y;
  if (!clearLine(me.x, me.y, x, y, me.role, 3)) {
    const p = path(me.role, me.x, me.y, x, y);
    // Aim for the furthest waypoint we can see.
    let pick = p[0];
    for (let i = 0; i < Math.min(p.length, 8); i++) {
      if (clearLine(me.x, me.y, p[i].x, p[i].y, me.role, 3)) pick = p[i];
      else break;
    }
    tx = pick.x;
    ty = pick.y;
  }
  const dd = Math.hypot(tx - me.x, ty - me.y) || 1;
  const k = d < 30 ? Math.max(0.35, d / 30) : 1;
  return { x: ((tx - me.x) / dd) * k, y: ((ty - me.y) / dd) * k };
}

// ---------------------------------------------------------------------------
// Minds
// ---------------------------------------------------------------------------

export interface BotOutput {
  stick: { x: number; y: number };
  /** Button ids to press this tick (act, fire, use:x, buy:x). */
  press: string[];
  goal: string;
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Remembers a little between ticks: where it was going and for how long. */
export class Bot {
  player: number;
  rand: () => number;
  plan: { goal: string; x: number; y: number; until: number } | null = null;
  lastPress = 0;
  escape: { x: number; y: number } | null = null;
  /** Lower = sloppier: misses chances, reacts late. 0..1 */
  skill: number;

  constructor(player: number, rand: () => number = Math.random, skill = 0.8) {
    this.player = player;
    this.rand = rand;
    this.skill = skill;
  }

  think(v: MatchView, now: number): BotOutput {
    const me = v.agents.find((a) => a.player === this.player);
    if (!me || v.phase !== "play") return { stick: { x: 0, y: 0 }, press: [], goal: "idle" };
    return me.role === "cop" ? this.cop(v, me, now) : this.robber(v, me, now);
  }

  private cop(v: MatchView, me: AgentView, now: number): BotOutput {
    const press: string[] = [];
    const targets = v.agents.filter((a) => a.role === "robber" && !a.jailed && a.protectedFor <= 0 && a.disguised <= 0);
    // Crimes in progress first: they ring.
    const busy = targets.filter((a) => a.task);
    const pool = busy.length && this.rand() < 0.9 ? busy : targets;
    // Spread out a little: cops chase different robbers when they can.
    const otherCops = v.agents.filter((a) => a.role === "cop" && a.player !== me.player);
    let target: AgentView | null = null;
    let best = Infinity;
    for (const t of pool) {
      let d = dist(me, t);
      for (const c of otherCops) if (dist(c, t) < d * 0.7) d *= 1.6;
      if (t.task) d *= 0.6;
      if (d < best) {
        best = d;
        target = t;
      }
    }
    // Nobody to chase: guard the jail if anyone's in it, else patrol the bank.
    if (!target) {
      const jailed = v.agents.some((a) => a.jailed);
      const spot = jailed ? { x: 800, y: 720 } : { x: 1200, y: 360 };
      return { stick: steer(me, spot.x, spot.y), press, goal: "patrol" };
    }
    const d = dist(me, target);
    if (d < ARREST_RANGE - 4) press.push("act");
    const weapon = WEAPONS[me.tier];
    if (weapon && d < weapon.range * 0.9 && d > ARREST_RANGE && this.rand() < this.skill && clearLine(me.x, me.y, target.x, target.y, "robber")) {
      press.push("fire");
    }
    // Donut when passing by, and not mid-chase on someone close.
    const donut = BUILDING_BY_ID.donut.door!;
    if (me.sugar <= 0 && dist(me, donut) < ZONE_RADIUS - 10) press.push("act");
    // Lead the target a bit.
    const lead = target.moving ? 0.25 : 0;
    const tx = target.x + Math.cos(target.facing) * 210 * lead;
    const ty = target.y + Math.sin(target.facing) * 210 * lead;
    const stick = steer(me, d < 120 ? target.x : tx, d < 120 ? target.y : ty);
    return { stick, press, goal: `chase ${target.name}` };
  }

  private robber(v: MatchView, me: AgentView, now: number): BotOutput {
    const press: string[] = [];
    if (me.jailed) return { stick: { x: 0, y: 0 }, press, goal: "in jail" };
    const cops = v.agents.filter((a) => a.role === "cop");
    let nearest: AgentView | null = null;
    for (const c of cops) if (!nearest || dist(me, c) < dist(me, nearest)) nearest = c;
    const threat = nearest ? dist(me, nearest) : Infinity;

    // Gear when it counts.
    if (nearest && threat < 110 && me.dashReady <= 0 && this.rand() < this.skill) press.push("dash");
    if (nearest && threat < 150 && me.disguised <= 0) {
      if (me.items.smoke > 0 && threat < 110) press.push("use:smoke");
      else if (me.items.sneakers > 0 && me.sneakers <= 0) press.push("use:sneakers");
      else if (me.items.disguise > 0 && threat < 90) press.push("use:disguise");
    }

    // Mid-job: hold on unless a cop is about to land on us.
    if (me.task) {
      const closing = nearest && threat < 320 && (nearest.moving || threat < 200);
      if (closing && threat < 140 + 200 * this.skill) {
        this.plan = null;
        return { stick: this.fleeFrom(me, nearest!, cops), press, goal: "abort & run" };
      }
      return { stick: { x: 0, y: 0 }, press, goal: `working ${me.task.site}` };
    }

    const danger = 200 + 100 * this.skill;
    if (nearest && threat < danger && me.disguised <= 0 && me.protectedFor <= 0) {
      this.plan = null;
      return { stick: this.fleeFrom(me, nearest, cops), press, goal: "flee" };
    }

    // Pickpocket anyone we bump into.
    if (v.peds.some((p) => dist(p, me) < 40) && this.rand() < 0.5) press.push("act");

    // Keep a plan for a while rather than dithering.
    if (!this.plan || now > this.plan.until || this.reached(me)) this.plan = this.choose(v, me, now, cops);
    const plan = this.plan;
    const at = Math.hypot(plan.x - me.x, plan.y - me.y);
    if (at < ZONE_RADIUS - 18) {
      if (plan.goal.startsWith("buy:")) {
        press.push(plan.goal);
        this.plan = null;
      } else if (plan.goal === "rob" || plan.goal === "free" || plan.goal === "stash") {
        press.push("act");
        if (plan.goal === "stash") this.plan = null;
      }
      return { stick: { x: 0, y: 0 }, press, goal: plan.goal };
    }
    return { stick: steer(me, plan.x, plan.y), press, goal: plan.goal };
  }

  private reached(me: AgentView): boolean {
    return !!this.plan && this.plan.goal === "wander" && Math.hypot(this.plan.x - me.x, this.plan.y - me.y) < 30;
  }

  private choose(v: MatchView, me: AgentView, now: number, cops: AgentView[]) {
    const copNear = (p: { x: number; y: number }, r: number) => cops.some((c) => dist(c, p) < r);
    const keep = (goal: string, p: { x: number; y: number }, secs = 12) => ({ goal, x: p.x, y: p.y, until: now + secs * 1000 });

    // Rescue the crew if the jail isn't guarded.
    const jailedCount = v.agents.filter((a) => a.jailed).length;
    const jailDoor = BUILDING_BY_ID.police.door!;
    if (jailedCount > 0 && !copNear(jailDoor, 260) && this.rand() < 0.85) return keep("free", jailDoor);

    // Bank the cash when carrying a lot.
    const hideout = BUILDING_BY_ID.hideout.door!;
    if (me.cash >= 250) return keep("stash", hideout);

    // Shopping.
    const shop = BUILDING_BY_ID.gear.door!;
    const wants = (["smoke", "sneakers", "disguise"] as const).find((k) => me.items[k] === 0 && me.cash >= ITEMS[k].price + 40);
    if (wants && !copNear(shop, 250)) return keep(`buy:${wants}`, shop);

    // A job: the best open store, discounted by distance and cops nearby.
    let bestJob: { id: string; score: number } | null = null;
    for (const b of BUILDINGS) {
      const heist = HEISTS[b.id];
      if (!heist || site(v, b.id).closed > 0) continue;
      const door = b.door!;
      if (v.agents.some((a) => a.task && a.task.site === b.id)) continue;
      let score = heist.payout / (300 + dist(me, door)) / heist.duration;
      if (copNear(door, 380)) score *= 0.15;
      score *= 0.7 + this.rand() * 0.6;
      if (!bestJob || score > bestJob.score) bestJob = { id: b.id, score };
    }
    if (bestJob && this.rand() < 0.85) return keep("rob", BUILDING_BY_ID[bestJob.id].door!, 15);

    // Otherwise drift somewhere away from the cops.
    for (let tries = 0; tries < 20; tries++) {
      const p = { x: 60 + this.rand() * (WORLD_W - 120), y: 60 + this.rand() * (WORLD_H - 120) };
      if (blockedAt(p.x, p.y) || copNear(p, 400)) continue;
      return keep("wander", p, 8);
    }
    return keep("wander", { x: 960, y: 330 }, 5);
  }

  /** Run for an open spot the cop isn't between us and -- never a corner. */
  private fleeFrom(me: AgentView, cop: AgentView, cops: AgentView[] = [cop]): { x: number; y: number } {
    // Where the cops can actually get to, fences and all -- that's what
    // makes hopping into the park worth it.
    const fields = cops.map((c) => field("cop", c.x, c.y));
    const mine = field("robber", me.x, me.y);
    let best: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    for (const p of ESCAPES) {
      const cell = cellOf(GRIDS.robber, p.x, p.y);
      // Stick with the current escape unless another is clearly better.
      const sticky = this.escape && this.escape.x === p.x && this.escape.y === p.y ? 90 : 0;
      const dMe = mine[cell];
      if (dMe < 80 || dMe > 1e8) continue;
      // How much sooner we'd get there than the closest cop.
      let margin = Infinity;
      for (const f of fields) margin = Math.min(margin, Math.min(f[cell], 3000) * 0.95 - dMe);
      const edge = Math.min(p.x, p.y, WORLD_W - p.x, WORLD_H - p.y);
      const score = margin + 0.25 * Math.min(dMe, 500) - Math.max(0, 160 - edge) * 1.5 + sticky;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    this.escape = best;
    if (!best) {
      const d = Math.hypot(me.x - cop.x, me.y - cop.y) || 1;
      return { x: (me.x - cop.x) / d, y: (me.y - cop.y) / d };
    }
    return steer(me, best.x, best.y);
  }
}

/** Places worth running to: every road crossing and the open lots. */
const ESCAPES: { x: number; y: number }[] = [];
for (const x of [160, 330, 480, 720, 960, 1200, 1440, 1790]) {
  for (const y of [250, 330, 450, 540, 620, 730, 800, 1030]) if (!blockedAt(x, y, CHAR_R + 4)) ESCAPES.push({ x, y });
}
ESCAPES.push({ x: 550, y: 900 }, { x: 890, y: 900 });

function site(v: MatchView, id: string) {
  return v.sites.find((s) => s.id === id)!;
}
