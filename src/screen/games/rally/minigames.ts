// ---------------------------------------------------------------------------
// Star Rally minigames. Pure, like the board: the host feeds them taps and
// stick moves, ticks them on a timer, and asks for a ranking at the end.
//
// Each one is short (10-25 seconds), explained on a card before it starts,
// and played entirely on the phones -- big buttons, a thumbstick, or a
// choice -- while the TV shows the action.
// ---------------------------------------------------------------------------

export type MgFormat = "ffa" | "2v2" | "1vN";

export interface MgState {
  id: string;
  format: MgFormat;
  /** Everyone playing, by seat. */
  seats: number[];
  /** For team formats: two teams of seats. */
  teams: number[][] | null;
  /** Seconds since it started. */
  t: number;
  done: boolean;
  // Game-specific state. Kept loose on purpose: each game owns its own.
  d: Record<string, any>;
}

export interface MgDef {
  name: string;
  formats: MgFormat[];
  howTo: string;
  controls: string;
  init: (s: MgState, r: Rand) => void;
  input?: (s: MgState, seat: number, id: string, r: Rand) => void;
  stick?: (s: MgState, seat: number, x: number, y: number) => void;
  tick: (s: MgState, dt: number, r: Rand) => void;
  /** Best group first. */
  rank: (s: MgState) => number[][];
  /** What the TV and mirrors may see. Hides anything that would give answers away. */
  view?: (s: MgState) => Record<string, any>;
}

type Rand = () => number;
const between = (r: Rand, lo: number, hi: number) => Math.floor(lo + r() * (hi - lo + 1));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Group seats by score, best first; equal scores share a place. */
function byScore(seats: number[], score: (seat: number) => number, higherIsBetter = true): number[][] {
  const sorted = [...seats].sort((a, b) => (higherIsBetter ? score(b) - score(a) : score(a) - score(b)));
  const groups: number[][] = [];
  for (const seat of sorted) {
    const last = groups[groups.length - 1];
    if (last && score(last[0]) === score(seat)) last.push(seat);
    else groups.push([seat]);
  }
  return groups;
}

/** Teams compare per-person averages, so one against three is fair. */
function teamRank(s: MgState, score: (seat: number) => number): number[][] {
  const [a, b] = s.teams!;
  const avg = (team: number[]) => team.reduce((n, seat) => n + score(seat), 0) / team.length;
  const x = avg(a);
  const y = avg(b);
  if (Math.abs(x - y) < 1e-9) return [[...a, ...b]];
  return x > y ? [a, b] : [b, a];
}

const isTeam = (s: MgState) => s.format !== "ffa" && !!s.teams;

export const MINIGAMES: Record<string, MgDef> = {
  sprint: {
    name: "Tap Sprint",
    formats: ["ffa", "2v2", "1vN"],
    howTo: "Race to the finish line! Every tap is a step.",
    controls: "Mash the big button.",
    init: (s) => {
      s.d.taps = Object.fromEntries(s.seats.map((seat) => [seat, 0]));
      s.d.goal = 60;
      s.d.time = 12;
    },
    input: (s, seat, id) => {
      if (id === "tap" && !s.done) s.d.taps[seat] += 1;
    },
    tick: (s) => {
      if (s.t >= s.d.time) s.done = true;
      // In teams, the race is per person on average; alone, first to the line.
      if (!isTeam(s) && s.seats.some((seat) => s.d.taps[seat] >= s.d.goal)) s.done = true;
    },
    rank: (s) => (isTeam(s) ? teamRank(s, (seat) => s.d.taps[seat]) : byScore(s.seats, (seat) => Math.min(s.d.taps[seat], s.d.goal))),
  },

  quickdraw: {
    name: "Quick Draw",
    formats: ["ffa"],
    howTo: "Wait for GO!, then tap faster than everyone. Tap too early and you sit the round out. Best of three.",
    controls: "One button. Patience.",
    init: (s, r) => {
      s.d.round = 1;
      s.d.rounds = 3;
      s.d.wins = Object.fromEntries(s.seats.map((seat) => [seat, 0]));
      s.d.stage = "wait";
      s.d.goAt = s.t + 1.5 + r() * 2.5;
      s.d.fouled = [] as number[];
      s.d.roundWinner = null as number | null;
      s.d.until = 0;
    },
    input: (s, seat, id) => {
      if (id !== "tap" || s.done || s.d.fouled.includes(seat)) return;
      if (s.d.stage === "wait") s.d.fouled.push(seat);
      else if (s.d.stage === "go" && s.d.roundWinner === null) {
        s.d.roundWinner = seat;
        s.d.wins[seat] += 1;
        s.d.stage = "gap";
        s.d.until = s.t + 1.6;
      }
    },
    tick: (s, _dt, r) => {
      if (s.d.stage === "wait" && s.t >= s.d.goAt) {
        s.d.stage = "go";
        s.d.until = s.t + 3; // nobody tapped in 3s: no winner this round
      } else if (s.d.stage === "go" && s.t >= s.d.until) {
        s.d.stage = "gap";
        s.d.until = s.t + 1.2;
      } else if (s.d.stage === "gap" && s.t >= s.d.until) {
        if (s.d.round >= s.d.rounds) {
          s.done = true;
          return;
        }
        s.d.round += 1;
        s.d.stage = "wait";
        s.d.goAt = s.t + 1.5 + r() * 2.5;
        s.d.fouled = [];
        s.d.roundWinner = null;
      }
    },
    rank: (s) => byScore(s.seats, (seat) => s.d.wins[seat]),
  },

  lights: {
    name: "Light Show",
    formats: ["ffa"],
    howTo: "Watch the colours flash on the TV, then tap them back in the same order. One mistake and you're out. It gets longer each round.",
    controls: "Four coloured buttons.",
    init: (s, r) => {
      s.d.seq = [between(r, 0, 3), between(r, 0, 3), between(r, 0, 3)];
      s.d.level = 3;
      s.d.out = {} as Record<number, number>; // seat -> level they reached
      s.d.got = Object.fromEntries(s.seats.map((seat) => [seat, 0]));
      s.d.stage = "show";
      s.d.until = s.t + 0.7 * 3 + 0.6;
    },
    input: (s, seat, id) => {
      if (s.d.stage !== "input" || seat in s.d.out || !id.startsWith("c")) return;
      if (s.d.got[seat] >= s.d.seq.length) return;
      const colour = Number(id.slice(1));
      if (s.d.seq[s.d.got[seat]] === colour) s.d.got[seat] += 1;
      else s.d.out[seat] = s.d.level - 1;
    },
    tick: (s, _dt, r) => {
      const alive = s.seats.filter((seat) => !(seat in s.d.out));
      if (s.d.stage === "show" && s.t >= s.d.until) {
        s.d.stage = "input";
        s.d.until = s.t + 2.5 + s.d.seq.length * 0.9;
      } else if (s.d.stage === "input") {
        const allIn = alive.every((seat) => s.d.got[seat] >= s.d.seq.length);
        if (allIn || s.t >= s.d.until) {
          for (const seat of alive) if (s.d.got[seat] < s.d.seq.length) s.d.out[seat] = s.d.level - 1;
          const still = s.seats.filter((seat) => !(seat in s.d.out));
          if (still.length <= 1 || s.d.level >= 9) {
            for (const seat of still) s.d.out[seat] = s.d.level + (still.length === 1 ? 1 : 0);
            s.done = true;
            return;
          }
          s.d.level += 1;
          s.d.seq.push(between(r, 0, 3));
          for (const seat of still) s.d.got[seat] = 0;
          s.d.stage = "show";
          s.d.until = s.t + 0.7 * s.d.seq.length + 0.6;
        }
      }
    },
    rank: (s) => byScore(s.seats, (seat) => s.d.out[seat] ?? s.d.level),
    // The sequence is only shown while it's being shown.
    view: (s) => ({ ...s.d, seq: s.d.stage === "show" ? s.d.seq : s.d.seq.map(() => -1), showStart: s.d.until - (0.7 * s.d.seq.length + 0.6) }),
  },

  potato: {
    name: "Hot Potato",
    formats: ["ffa"],
    howTo: "A bomb is ticking. If you're holding it, pass it on — fast! Whoever holds it when it goes off is out. Last one standing wins.",
    controls: "Tap Pass when the bomb is yours.",
    init: (s, r) => {
      s.d.alive = [...s.seats];
      s.d.outOrder = [] as number[];
      s.d.holder = s.seats[Math.floor(r() * s.seats.length)];
      s.d.boomAt = s.t + 4 + r() * 5;
      s.d.canPass = 0;
      s.d.boom = null as number | null;
    },
    input: (s, seat, id, r) => {
      if (id !== "pass" || s.done || s.d.holder !== seat || s.t < s.d.canPass) return;
      const others = s.d.alive.filter((x: number) => x !== seat);
      if (!others.length) return;
      s.d.holder = others[Math.floor(r() * others.length)];
      s.d.canPass = s.t + 0.35;
    },
    tick: (s, _dt, r) => {
      if (s.t < s.d.boomAt) return;
      const out = s.d.holder;
      s.d.alive = s.d.alive.filter((x: number) => x !== out);
      s.d.outOrder.push(out);
      s.d.boom = out;
      if (s.d.alive.length <= 1) {
        s.done = true;
        return;
      }
      s.d.holder = s.d.alive[Math.floor(r() * s.d.alive.length)];
      s.d.boomAt = s.t + 3 + r() * 4;
      s.d.canPass = s.t + 0.8;
    },
    rank: (s) => {
      const score = (seat: number) => (s.d.alive.includes(seat) ? 100 : s.d.outOrder.indexOf(seat));
      return byScore(s.seats, score);
    },
  },

  tug: {
    name: "Tug of War",
    formats: ["2v2", "1vN"],
    howTo: "Pull the rope to your side! Mash as fast as you can — a lone player pulls as hard as the whole other team.",
    controls: "Mash the big button.",
    init: (s) => {
      s.d.rope = 0; // -100 = team 0 wins, +100 = team 1 wins
      s.d.time = 12;
      s.d.taps = Object.fromEntries(s.seats.map((seat) => [seat, 0]));
    },
    input: (s, seat, id) => {
      if (id !== "tap" || s.done || !s.teams) return;
      s.d.taps[seat] += 1;
      const side = s.teams[0].includes(seat) ? 0 : 1;
      const size = s.teams[side].length;
      s.d.rope = clamp(s.d.rope + (side === 0 ? -1 : 1) * (3 / size), -100, 100);
    },
    tick: (s) => {
      if (Math.abs(s.d.rope) >= 100 || s.t >= s.d.time) s.done = true;
    },
    rank: (s) => {
      const [a, b] = s.teams!;
      if (Math.abs(s.d.rope) < 0.001) return [[...a, ...b]];
      return s.d.rope < 0 ? [a, b] : [b, a];
    },
  },

  coins: {
    name: "Coin Shower",
    formats: ["ffa", "2v2", "1vN"],
    howTo: "Coins are falling! Run around and grab as many as you can. Dodge the bombs — they knock you dizzy.",
    controls: "Steer with the thumbstick.",
    init: (s) => {
      s.d.time = 15;
      s.d.pos = Object.fromEntries(s.seats.map((seat, i) => [seat, { x: 15 + (70 * (i + 0.5)) / s.seats.length, y: 50 }]));
      s.d.stick = Object.fromEntries(s.seats.map((seat) => [seat, { x: 0, y: 0 }]));
      s.d.dizzy = Object.fromEntries(s.seats.map((seat) => [seat, 0]));
      s.d.score = Object.fromEntries(s.seats.map((seat) => [seat, 0]));
      s.d.drops = [] as { id: number; x: number; y: number; bomb: boolean; land: number }[];
      s.d.nextId = 1;
      s.d.spawn = 0;
    },
    stick: (s, seat, x, y) => {
      if (s.d.stick[seat]) s.d.stick[seat] = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
    },
    tick: (s, dt, r) => {
      if (s.t >= s.d.time) {
        s.done = true;
        return;
      }
      for (const seat of s.seats) {
        s.d.dizzy[seat] = Math.max(0, s.d.dizzy[seat] - dt);
        if (s.d.dizzy[seat] > 0) continue;
        const p = s.d.pos[seat];
        const k = s.d.stick[seat];
        p.x = clamp(p.x + k.x * 45 * dt, 3, 97);
        p.y = clamp(p.y + k.y * 45 * dt, 5, 95);
      }
      // Drops fall from the sky and land after a short warning shadow.
      s.d.spawn -= dt;
      while (s.d.spawn <= 0) {
        s.d.spawn += 0.22;
        s.d.drops.push({ id: s.d.nextId++, x: between(r, 5, 95), y: between(r, 8, 92), bomb: r() < 0.16, land: s.t + 0.9 });
      }
      const live: typeof s.d.drops = [];
      for (const d of s.d.drops) {
        if (s.t < d.land) {
          live.push(d);
          continue;
        }
        if (s.t > d.land + 2.2) continue; // coins vanish if nobody grabs them
        let taken = false;
        for (const seat of s.seats) {
          const p = s.d.pos[seat];
          if (Math.hypot(p.x - d.x, (p.y - d.y) * 0.6) > 6) continue;
          if (d.bomb) {
            s.d.dizzy[seat] = 1.2;
            s.d.score[seat] = Math.max(0, s.d.score[seat] - 2);
          } else s.d.score[seat] += 1;
          taken = true;
          break;
        }
        if (!taken) live.push(d);
      }
      s.d.drops = live;
    },
    rank: (s) => (isTeam(s) ? teamRank(s, (seat) => s.d.score[seat]) : byScore(s.seats, (seat) => s.d.score[seat])),
  },

  count: {
    name: "Star Count",
    formats: ["ffa"],
    howTo: "Stars will flash on the TV for a few seconds. How many were there? Closest guess wins.",
    controls: "Pick a number on your phone.",
    init: (s, r) => {
      const n = between(r, 14, 32);
      s.d.n = n;
      s.d.stars = Array.from({ length: n }, () => ({ x: between(r, 5, 95), y: between(r, 8, 92), size: between(r, 70, 130) / 100 }));
      s.d.showFor = 4.5;
      s.d.answerFor = 9;
      const spread = new Set<number>([n]);
      while (spread.size < 8) spread.add(clamp(n + between(r, -7, 7), 5, 45));
      s.d.options = [...spread].sort((a, b) => a - b);
      s.d.answers = {} as Record<number, number>;
    },
    input: (s, seat, id) => {
      if (!id.startsWith("n") || s.t < s.d.showFor || seat in s.d.answers) return;
      s.d.answers[seat] = Number(id.slice(1));
    },
    tick: (s) => {
      const everyone = s.seats.every((seat) => seat in s.d.answers);
      if (s.t >= s.d.showFor + s.d.answerFor || (everyone && s.t >= s.d.showFor)) s.done = true;
    },
    rank: (s) => byScore(s.seats, (seat) => (seat in s.d.answers ? Math.abs(s.d.answers[seat] - s.d.n) : 999), false),
    // The real count stays secret until it's over, and the stars vanish after the flash.
    view: (s) => ({
      ...s.d,
      n: s.done ? s.d.n : null,
      stars: s.t < s.d.showFor ? s.d.stars : [],
      answers: s.done ? s.d.answers : Object.fromEntries(Object.keys(s.d.answers).map((k) => [k, true])),
    }),
  },
};

export const MINIGAME_IDS = Object.keys(MINIGAMES);

/** Pick a game that suits the format, avoiding a repeat of the last one. */
export function chooseMinigame(format: MgFormat, r: Rand, last: string | null): string {
  const fits = MINIGAME_IDS.filter((id) => MINIGAMES[id].formats.includes(format));
  const fresh = fits.filter((id) => id !== last);
  const pool = fresh.length ? fresh : fits;
  return pool[Math.floor(r() * pool.length)];
}

export function startMinigame(id: string, format: MgFormat, seats: number[], teams: number[][] | null, r: Rand): MgState {
  const s: MgState = { id, format, seats: [...seats], teams: teams ? teams.map((t) => [...t]) : null, t: 0, done: false, d: {} };
  MINIGAMES[id].init(s, r);
  return s;
}

export function mgInput(s: MgState, seat: number, id: string, r: Rand) {
  if (!s.done && s.seats.includes(seat)) MINIGAMES[s.id].input?.(s, seat, id, r);
}

export function mgStick(s: MgState, seat: number, x: number, y: number) {
  if (!s.done && s.seats.includes(seat)) MINIGAMES[s.id].stick?.(s, seat, x, y);
}

export function mgTick(s: MgState, dt: number, r: Rand) {
  if (s.done) return;
  s.t += dt;
  MINIGAMES[s.id].tick(s, dt, r);
}

export function mgRank(s: MgState): number[][] {
  return MINIGAMES[s.id].rank(s);
}

/** Safe for the TV: answers hidden until they've been revealed. */
export function mgPublic(s: MgState): MgState {
  const def = MINIGAMES[s.id];
  return { ...s, d: def.view ? def.view(s) : s.d };
}
