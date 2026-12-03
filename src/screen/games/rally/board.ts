// ---------------------------------------------------------------------------
// Star Rally: the board game half. Pure rules -- no React, no imports -- so
// the host can step it and the tests can play hundreds of games with it.
//
// How it plays:
//   * Take turns rolling a die (1-10) and walking the board. Where you stop
//     does something: blue +3 coins, red -3, "?" a surprise, shops sell
//     items, lucky spaces give one away.
//   * One space holds the star. Walk past it with 20 coins and you may buy
//     it; then it moves somewhere else.
//   * At one fork you choose: the long safe road, or a short risky cut.
//   * After everyone has moved, there's a minigame. The colours people
//     landed on (blue vs red) can split them into 2-vs-2 or 1-vs-the-rest;
//     otherwise it's everyone for themselves. Minigames are where coins are
//     really won.
//   * The last few turns are the Final Frenzy: blue and red spaces count
//     double and whoever is last gets a comeback boost.
//   * At the end, three bonus stars -- announced from the start, and all
//     earned rather than random -- then most stars wins, coins break ties.
// ---------------------------------------------------------------------------

export type SpaceKind = "start" | "blue" | "red" | "event" | "shop" | "lucky";

export interface Space {
  id: number;
  /** Percent of the board's width/height. */
  x: number;
  y: number;
  kind: SpaceKind;
  next: number[];
  /** Part of the shortcut. */
  cut?: boolean;
}

export const STAR_PRICE = 20;
export const MAX_ITEMS = 3;

export type ItemKind = "double" | "pick" | "grabber" | "warp";
export const ITEMS: Record<ItemKind, { name: string; price: number; blurb: string }> = {
  double: { name: "Double Die", price: 5, blurb: "roll two dice and add them" },
  pick: { name: "Pick Die", price: 8, blurb: "choose your roll, 1 to 10" },
  grabber: { name: "Coin Grabber", price: 6, blurb: "steal up to 10 coins from a rival" },
  warp: { name: "Warp", price: 7, blurb: "swap places with a random rival" },
};
export const ITEM_ORDER: ItemKind[] = ["double", "pick", "grabber", "warp"];

export const BONUS_STARS = [
  { id: "minigame", name: "Minigame Star", blurb: "most coins won in minigames" },
  { id: "rich", name: "Rich Star", blurb: "most coins held at any one time" },
  { id: "event", name: "Explorer Star", blurb: "most ? spaces landed on" },
] as const;

// ---------------------------------------------------------------------------
// The board: a loop round the edge, and a shortcut down the middle.
// ---------------------------------------------------------------------------

const OUTER = 30;
const FORK = 6; // the junction, on the top edge
const REJOIN = 21; // where the shortcut comes back, on the bottom edge

function buildBoard(): Space[] {
  const spaces: Space[] = [];
  // A rounded rectangle, walked clockwise from the top-left corner.
  const left = 8, right = 92, top = 12, bottom = 88;
  const w = right - left, h = bottom - top;
  const perimeter = 2 * (w + h);
  for (let i = 0; i < OUTER; i++) {
    let d = (i / OUTER) * perimeter;
    let x: number, y: number;
    if (d < w) [x, y] = [left + d, top];
    else if ((d -= w) < h) [x, y] = [right, top + d];
    else if ((d -= h) < w) [x, y] = [right - d, bottom];
    else [x, y] = [left, bottom - (d - w)];
    spaces.push({ id: i, x, y, kind: "blue", next: [(i + 1) % OUTER] });
  }
  // The pattern round the loop. Mostly blue, a sprinkle of everything else.
  const pattern: SpaceKind[] = [
    "start", "blue", "blue", "event", "blue", "red", "blue", "shop", "blue", "lucky",
    "blue", "red", "blue", "event", "blue", "blue", "red", "blue", "event", "shop",
    "blue", "blue", "lucky", "blue", "red", "blue", "event", "blue", "red", "blue",
  ];
  pattern.forEach((k, i) => (spaces[i].kind = k));

  // The shortcut: six spaces straight down the middle, and riskier.
  const cutKinds: SpaceKind[] = ["red", "event", "blue", "red", "lucky", "event"];
  const from = spaces[FORK];
  const to = spaces[REJOIN];
  const first = spaces.length;
  cutKinds.forEach((kind, k) => {
    const t = (k + 1) / (cutKinds.length + 1);
    spaces.push({
      id: first + k,
      x: from.x + (to.x - from.x) * t + Math.sin(t * Math.PI) * 6,
      y: from.y + (to.y - from.y) * t,
      kind,
      next: [k === cutKinds.length - 1 ? REJOIN : first + k + 1],
      cut: true,
    });
  });
  spaces[FORK].next = [FORK + 1, first];
  return spaces;
}

export const SPACES: Space[] = buildBoard();
export const FORK_SPACE = FORK;
/** Blue spaces the star may sit on: not too near the start. */
export const STAR_SPOTS = SPACES.filter((s) => s.kind === "blue" && (s.id > 3 || s.cut)).map((s) => s.id);

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface Player {
  seat: number;
  name: string;
  coins: number;
  stars: number;
  items: ItemKind[];
  at: number;
  /** Colour of the space they landed on this turn: picks the minigame teams. */
  landed: "blue" | "red" | "other";
  stats: { minigameCoins: number; peakCoins: number; events: number; starsBought: number; reds: number; blues: number };
}

export type Pending =
  | { kind: "junction"; seat: number; options: { id: number; label: string }[] }
  | { kind: "star"; seat: number }
  | { kind: "shop"; seat: number }
  | { kind: "pick"; seat: number }
  | { kind: "target"; seat: number; item: "grabber" };

export type Format = "ffa" | "2v2" | "1vN";

export interface Bonus {
  id: string;
  name: string;
  blurb: string;
  winners: number[];
}

export interface RallyState {
  phase: "setup" | "turn" | "moving" | "prompt" | "landed" | "minigame" | "over";
  turn: number;
  turns: number;
  /** Seats, in the order they move each turn. */
  order: number[];
  /** Index into `order` of whose go it is. */
  current: number;
  players: Player[];
  starAt: number;
  roll: { dice: number[]; total: number } | null;
  stepsLeft: number;
  /** The space a choice at a fork sent them towards. */
  heading: number | null;
  pending: Pending | null;
  /** The space they just landed on and what happened, for the TV. */
  last: { seat: number; text: string; tone: "good" | "bad" | "info" | "star" } | null;
  log: { id: number; text: string; tone: "good" | "bad" | "info" | "star" }[];
  nextId: number;
  /** Doubled spaces for the last few turns. */
  frenzyFrom: number;
  format: Format | null;
  teams: number[][] | null;
  bonus: Bonus[];
  winner: number[] | null;
}

type Rand = () => number;

const between = (r: Rand, lo: number, hi: number) => Math.floor(lo + r() * (hi - lo + 1));
const pick = <T,>(r: Rand, xs: T[]): T => xs[Math.floor(r() * xs.length)];

export const playerOf = (s: RallyState, seat: number) => s.players.find((p) => p.seat === seat)!;
export const currentSeat = (s: RallyState) => s.order[s.current];
export const inFrenzy = (s: RallyState) => s.turn >= s.frenzyFrom;

function say(s: RallyState, text: string, tone: RallyState["log"][number]["tone"] = "info") {
  s.log.unshift({ id: s.nextId++, text, tone });
  if (s.log.length > 30) s.log.length = 30;
}

function gain(p: Player, n: number) {
  p.coins = Math.max(0, p.coins + n);
  p.stats.peakCoins = Math.max(p.stats.peakCoins, p.coins);
}

/** Pay out up to `n`, never into debt; returns what was actually paid. */
function take(p: Player, n: number) {
  const paid = Math.min(p.coins, n);
  p.coins -= paid;
  return paid;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export const TURN_CHOICES = [5, 10, 15];

export function frenzyTurns(turns: number) {
  return Math.min(5, Math.max(2, Math.floor(turns / 3)));
}

export function newRally(names: string[], r: Rand, turns = 10): RallyState {
  const order = names.map((_, i) => i).sort(() => r() - 0.5);
  return {
    phase: "setup",
    turn: 1,
    turns,
    order,
    current: 0,
    players: names.map((name, seat) => ({
      seat,
      name,
      coins: 10,
      stars: 0,
      items: [],
      at: 0,
      landed: "other",
      stats: { minigameCoins: 0, peakCoins: 10, events: 0, starsBought: 0, reds: 0, blues: 0 },
    })),
    starAt: pick(r, STAR_SPOTS.filter((id) => id > 8 && !SPACES[id].cut)),
    roll: null,
    stepsLeft: 0,
    heading: null,
    pending: null,
    last: null,
    log: [],
    nextId: 1,
    frenzyFrom: turns - frenzyTurns(turns) + 1,
    format: null,
    teams: null,
    bonus: [],
    winner: null,
  };
}

export function setTurns(s: RallyState, turns: number): RallyState {
  if (s.phase !== "setup") return s;
  return { ...s, turns, frenzyFrom: turns - frenzyTurns(turns) + 1 };
}

export function begin(state: RallyState): RallyState {
  if (state.phase !== "setup") return state;
  const s = structuredClone(state);
  s.phase = "turn";
  say(s, `${s.players.length} players, ${s.turns} turns. Get to the star!`, "info");
  return s;
}

// ---------------------------------------------------------------------------
// A turn
// ---------------------------------------------------------------------------

/** Use an item before rolling. Grabber and Pick need a follow-up answer. */
export function useItem(state: RallyState, seat: number, item: ItemKind, r: Rand): RallyState {
  if (state.phase !== "turn" || currentSeat(state) !== seat) return state;
  const s = structuredClone(state);
  const p = playerOf(s, seat);
  const at = p.items.indexOf(item);
  if (at < 0) return state;
  if (item === "double") return state; // spent as part of the roll -- see roll()
  p.items.splice(at, 1);
  if (item === "pick") {
    s.pending = { kind: "pick", seat };
    s.phase = "prompt";
  } else if (item === "grabber") {
    s.pending = { kind: "target", seat, item: "grabber" };
    s.phase = "prompt";
  } else if (item === "warp") {
    const rival = pick(r, s.players.filter((o) => o.seat !== seat));
    [p.at, rival.at] = [rival.at, p.at];
    say(s, `${p.name} warped and swapped places with ${rival.name}!`, "info");
  }
  return s;
}

export function roll(state: RallyState, seat: number, r: Rand, opts: { double?: boolean; fixed?: number } = {}): RallyState {
  if ((state.phase !== "turn" && !(state.phase === "prompt" && state.pending?.kind === "pick")) || currentSeat(state) !== seat) return state;
  const s = structuredClone(state);
  const p = playerOf(s, seat);
  let dice: number[];
  if (opts.fixed !== undefined) dice = [Math.max(1, Math.min(10, Math.round(opts.fixed)))];
  else if (opts.double && p.items.includes("double")) {
    p.items.splice(p.items.indexOf("double"), 1);
    dice = [between(r, 1, 10), between(r, 1, 10)];
  } else dice = [between(r, 1, 10)];
  const total = dice.reduce((a, b) => a + b, 0);
  s.roll = { dice, total };
  s.stepsLeft = total;
  s.pending = null;
  s.phase = "moving";
  s.heading = null;
  return s;
}

/** Move the current player one space. The host calls this on a timer. */
export function step(state: RallyState, r: Rand): RallyState {
  if (state.phase !== "moving") return state;
  const s = structuredClone(state);
  const p = playerOf(s, currentSeat(s));
  const here = SPACES[p.at];
  // A fork needs a decision first.
  if (here.next.length > 1 && s.heading === null) {
    s.pending = {
      kind: "junction",
      seat: p.seat,
      options: [
        { id: here.next[0], label: "Stay on the main road (longer, safer)" },
        { id: here.next[1], label: "Take the shortcut (shorter, riskier)" },
      ],
    };
    s.phase = "prompt";
    return s;
  }
  p.at = s.heading ?? here.next[0];
  s.heading = null;
  s.stepsLeft -= 1;
  // Passing (or stopping on) the star: a chance to buy it.
  if (p.at === s.starAt && p.coins >= STAR_PRICE) {
    s.pending = { kind: "star", seat: p.seat };
    s.phase = "prompt";
    return s;
  }
  if (p.at === s.starAt) say(s, `${p.name} passed the star but couldn't afford it.`, "bad");
  if (s.stepsLeft <= 0) return land(s, r);
  return s;
}

function moveStar(s: RallyState, r: Rand) {
  const options = STAR_SPOTS.filter((id) => id !== s.starAt && !s.players.some((p) => p.at === id));
  s.starAt = pick(r, options.length ? options : STAR_SPOTS);
}

const EVENTS: { text: string; run: (s: RallyState, p: Player, r: Rand) => string; tone: "good" | "bad" | "info" }[] = [
  {
    text: "Coin geyser",
    tone: "good",
    run: (_s, p, r) => {
      const n = between(r, 5, 12);
      gain(p, n);
      return `A coin geyser! ${p.name} catches ${n} coins.`;
    },
  },
  {
    text: "The star moves",
    tone: "info",
    run: (s, p, r) => {
      moveStar(s, r);
      return `${p.name} rang the bell: the star flies to a new spot!`;
    },
  },
  {
    text: "Swap spots",
    tone: "info",
    run: (s, p, r) => {
      const rival = pick(r, s.players.filter((o) => o.seat !== p.seat));
      [p.at, rival.at] = [rival.at, p.at];
      return `${p.name} swaps places with ${rival.name}!`;
    },
  },
  {
    text: "Party tax",
    tone: "good",
    run: (s, p) => {
      let got = 0;
      for (const o of s.players) if (o.seat !== p.seat) got += take(o, 3);
      gain(p, got);
      return `Party tax! Everyone pays ${p.name} 3 coins (${got} in all).`;
    },
  },
  {
    text: "Generous mood",
    tone: "bad",
    run: (s, p) => {
      for (const o of s.players) if (o.seat !== p.seat) gain(o, take(p, 2));
      return `${p.name} feels generous and gives everyone 2 coins.`;
    },
  },
  {
    text: "Wind gust",
    tone: "info",
    run: (s, p) => {
      // Blown to just before the star.
      const before = SPACES.find((sp) => sp.next.includes(s.starAt) && !sp.cut) ?? SPACES[s.starAt];
      p.at = before.id;
      return `A gust of wind blows ${p.name} right next to the star!`;
    },
  },
  {
    text: "Pothole",
    tone: "bad",
    run: (_s, p, r) => {
      const n = take(p, between(r, 3, 8));
      return `${p.name} trips in a pothole and drops ${n} coins.`;
    },
  },
];

function land(s: RallyState, r: Rand): RallyState {
  const p = playerOf(s, currentSeat(s));
  const space = SPACES[p.at];
  const double = inFrenzy(s) ? 2 : 1;
  let text = "";
  let tone: "good" | "bad" | "info" | "star" = "info";
  p.landed = space.kind === "blue" ? "blue" : space.kind === "red" ? "red" : "other";
  switch (space.kind) {
    case "start":
    case "blue":
      gain(p, 3 * double);
      p.stats.blues += 1;
      text = `${p.name} landed on blue: +${3 * double} coins.`;
      tone = "good";
      p.landed = "blue";
      break;
    case "red": {
      const lost = take(p, 3 * double);
      p.stats.reds += 1;
      text = `${p.name} landed on red: -${lost} coins.`;
      tone = "bad";
      break;
    }
    case "event": {
      const ev = pick(r, EVENTS);
      p.stats.events += 1;
      text = ev.run(s, p, r);
      tone = ev.tone;
      break;
    }
    case "lucky":
      if (p.items.length < MAX_ITEMS && r() < 0.6) {
        const item = pick(r, ITEM_ORDER);
        p.items.push(item);
        text = `Lucky space! ${p.name} gets a free ${ITEMS[item].name}.`;
      } else {
        gain(p, 8);
        text = `Lucky space! ${p.name} finds 8 coins.`;
      }
      tone = "good";
      break;
    case "shop":
      if (p.items.length < MAX_ITEMS && ITEM_ORDER.some((k) => ITEMS[k].price <= p.coins)) {
        s.pending = { kind: "shop", seat: p.seat };
        s.phase = "prompt";
        s.last = { seat: p.seat, text: `${p.name} stops at the shop.`, tone: "info" };
        return s;
      }
      text = `${p.name} stops at the shop, but can't buy anything.`;
      break;
  }
  s.last = { seat: p.seat, text, tone };
  say(s, text, tone);
  s.phase = "landed";
  return s;
}

/** Answer whatever the current player was asked. */
export function answer(state: RallyState, seat: number, id: string, r: Rand): RallyState {
  const q = state.pending;
  if (state.phase !== "prompt" || !q || q.seat !== seat) return state;
  let s = structuredClone(state);
  const p = playerOf(s, seat);
  switch (q.kind) {
    case "junction": {
      const to = Number(id);
      if (!q.options.some((o) => o.id === to)) return state;
      s.heading = to;
      s.pending = null;
      s.phase = "moving";
      return s;
    }
    case "star": {
      s.pending = null;
      if (id === "buy" && p.coins >= STAR_PRICE) {
        p.coins -= STAR_PRICE;
        p.stars += 1;
        p.stats.starsBought += 1;
        say(s, `⭐ ${p.name} bought a star!`, "star");
        s.last = { seat, text: `⭐ ${p.name} bought a star!`, tone: "star" };
        moveStar(s, r);
      } else say(s, `${p.name} walked past the star.`, "info");
      s.phase = "moving";
      if (s.stepsLeft <= 0) s = land(s, r);
      return s;
    }
    case "shop": {
      s.pending = null;
      const item = id as ItemKind;
      if (ITEMS[item] && p.coins >= ITEMS[item].price && p.items.length < MAX_ITEMS) {
        p.coins -= ITEMS[item].price;
        p.items.push(item);
        s.last = { seat, text: `${p.name} bought a ${ITEMS[item].name}.`, tone: "info" };
      } else s.last = { seat, text: `${p.name} left the shop empty-handed.`, tone: "info" };
      say(s, s.last.text, "info");
      s.phase = "landed";
      return s;
    }
    case "pick":
      return roll(s, seat, r, { fixed: Number(id) });
    case "target": {
      const victim = s.players.find((o) => o.seat === Number(id) && o.seat !== seat);
      if (!victim) return state;
      const n = take(victim, 10);
      gain(p, n);
      say(s, `${p.name} used the Coin Grabber on ${victim.name}: ${n} coins!`, "good");
      s.last = { seat, text: `${p.name} grabbed ${n} coins from ${victim.name}!`, tone: "good" };
      s.pending = null;
      s.phase = "turn";
      return s;
    }
  }
  return state;
}

/** After a landing has been shown: next player, or minigame time. */
export function nextPlayer(state: RallyState, r: Rand): RallyState {
  if (state.phase !== "landed") return state;
  const s = structuredClone(state);
  s.roll = null;
  s.current += 1;
  if (s.current < s.order.length) {
    s.phase = "turn";
    return s;
  }
  // Everyone has moved: pick the minigame format from the colours.
  const blues = s.players.filter((p) => p.landed === "blue").map((p) => p.seat);
  const reds = s.players.filter((p) => p.landed !== "blue").map((p) => p.seat);
  const n = s.players.length;
  // A clean split *usually* makes a team game -- not always, or with four
  // players nearly every round would be a team game and the
  // everyone-for-themselves games would hardly ever come up.
  if (n === 4 && blues.length === 2 && r() < 0.6) {
    s.format = "2v2";
    s.teams = [blues, reds];
  } else if (n >= 3 && (blues.length === 1 || reds.length === 1) && r() < 0.6) {
    s.format = "1vN";
    s.teams = blues.length === 1 ? [blues, reds] : [reds, blues];
  } else {
    s.format = "ffa";
    s.teams = null;
  }
  s.phase = "minigame";
  return s;
}

/** Coins for each seat, from a ranking (best group first). */
export function payouts(s: RallyState, ranking: number[][]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const p of s.players) out[p.seat] = 0;
  if (s.format === "ffa") {
    const prizes = [10, 5, 2];
    let place = 0;
    for (const group of ranking) {
      const prize = prizes[place] ?? 0;
      for (const seat of group) out[seat] = prize;
      place += group.length;
    }
  } else if (ranking.length > 1) {
    for (const seat of ranking[0]) out[seat] = 10;
  } else {
    for (const seat of ranking[0] ?? []) out[seat] = 3; // a draw: a little for everyone
  }
  return out;
}

/** Pay the minigame out and start the next turn (or end the game). */
export function finishMinigame(state: RallyState, ranking: number[][], r: Rand): RallyState {
  if (state.phase !== "minigame") return state;
  const s = structuredClone(state);
  const pay = payouts(s, ranking);
  for (const p of s.players) {
    gain(p, pay[p.seat]);
    p.stats.minigameCoins += pay[p.seat];
    p.landed = "other";
  }
  const winners = ranking[0]?.map((seat) => playerOf(s, seat).name) ?? [];
  say(s, `Minigame: ${winners.join(" & ")} ${winners.length > 1 ? "win" : "wins"}!`, "good");
  s.format = null;
  s.teams = null;
  s.current = 0;
  s.turn += 1;
  if (s.turn > s.turns) return finish(s);
  if (s.turn === s.frenzyFrom) {
    // The Final Frenzy starts: a hand up for whoever is last.
    const last = standings(s)[s.players.length - 1];
    gain(last, 10);
    say(s, `🔥 FINAL FRENZY! Blue and red spaces count double. ${last.name} gets a 10-coin comeback boost.`, "star");
    s.last = { seat: last.seat, text: `🔥 Final Frenzy! Spaces count double. ${last.name} gets a comeback boost of 10 coins.`, tone: "star" };
  }
  void r;
  s.phase = "turn";
  return s;
}

/** Best first: most stars, then most coins. */
export function standings(s: RallyState): Player[] {
  return [...s.players].sort((a, b) => b.stars - a.stars || b.coins - a.coins || a.seat - b.seat);
}

function finish(s: RallyState): RallyState {
  s.turn = s.turns;
  s.bonus = BONUS_STARS.map((b) => {
    const score = (p: Player) => (b.id === "minigame" ? p.stats.minigameCoins : b.id === "rich" ? p.stats.peakCoins : p.stats.events);
    const best = Math.max(...s.players.map(score));
    const winners = best > 0 ? s.players.filter((p) => score(p) === best).map((p) => p.seat) : [];
    for (const seat of winners) playerOf(s, seat).stars += 1;
    return { id: b.id, name: b.name, blurb: b.blurb, winners };
  });
  const top = standings(s)[0];
  s.winner = s.players.filter((p) => p.stars === top.stars && p.coins === top.coins).map((p) => p.seat);
  s.phase = "over";
  say(s, `🏆 ${s.winner.map((seat) => playerOf(s, seat).name).join(" & ")} ${s.winner.length > 1 ? "share" : "wins"} the rally!`, "star");
  return s;
}
