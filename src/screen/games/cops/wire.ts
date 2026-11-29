// What goes down the wire to /watch mirrors, kept small because size is lag:
// every byte is relayed by the room to every mirror, many times a second.
//
// Two kinds of snapshot:
//   * "full" -- the whole MatchView, a few times a second: names, cash,
//     items, the feed. Things that change rarely and needn't be smooth.
//   * "frame" -- just what moves, as flat number arrays, every ~33 ms. The
//     mirror interpolates between these, so motion stays smooth while the
//     payload is a few hundred bytes rather than several kilobytes.
import type { MatchView } from "./sim";
import type { PlayerInfo } from "../types";
import type { CopsHudState } from "./CopsTable";

/** The snapshot view the movement frames travel on. */
export const COPS_FRAME_VIEW = "game:cops-frame";

export interface FullSnapshot {
  kind: "full";
  players: PlayerInfo[];
  hud: CopsHudState;
}

export interface FrameSnapshot {
  kind: "frame";
  /** Clock, seconds. */
  c: number;
  /** Per agent, in roster order: x, y, facing, moving, stunned, slowed, protected, disguised, sneakers, dash, sugar, task progress (-1 none). */
  a: number[];
  /** Pedestrians: x, y, flee. */
  p: number[];
  /** Darts: id, x, y, vx, vy, tier. */
  d: number[];
  /** Smoke: id, x, y, life. */
  s: number[];
}

export const AGENT_STRIDE = 12;

const r = (n: number) => Math.round(n * 10) / 10;

export function encodeFrame(v: MatchView): FrameSnapshot {
  const a: number[] = [];
  for (const g of v.agents) {
    a.push(r(g.x), r(g.y), Math.round(g.facing * 100) / 100, g.moving ? 1 : 0, g.stunned, g.slowed, g.protectedFor, g.disguised, g.sneakers, g.dash, g.sugar, g.task ? g.task.progress : -1);
  }
  const p: number[] = [];
  for (const q of v.peds) p.push(r(q.x), r(q.y), q.flee);
  const d: number[] = [];
  for (const q of v.darts) d.push(q.id, r(q.x), r(q.y), Math.round(q.vx), Math.round(q.vy), q.tier);
  const s: number[] = [];
  for (const q of v.smokes) s.push(q.id, q.x, q.y, q.life);
  return { kind: "frame", c: v.clock, a, p, d, s };
}

/** Lay a (possibly interpolated) frame over the latest full view. */
export function applyFrame(base: MatchView, f: FrameSnapshot): MatchView {
  if (f.a.length !== base.agents.length * AGENT_STRIDE) return base;
  return {
    ...base,
    clock: f.c,
    agents: base.agents.map((g, i) => {
      const o = i * AGENT_STRIDE;
      const progress = f.a[o + 11];
      return {
        ...g,
        x: f.a[o],
        y: f.a[o + 1],
        facing: f.a[o + 2],
        moving: f.a[o + 3] > 0.5,
        stunned: f.a[o + 4],
        slowed: f.a[o + 5],
        protectedFor: f.a[o + 6],
        disguised: f.a[o + 7],
        sneakers: f.a[o + 8],
        dash: f.a[o + 9],
        sugar: f.a[o + 10],
        // The job itself (which store, how long) comes with the full view;
        // the frame only moves its progress bar along, or clears it.
        task: progress < 0 ? null : g.task ? { ...g.task, progress } : null,
      };
    }),
    peds:
      f.p.length === base.peds.length * 3
        ? base.peds.map((q, i) => ({ ...q, x: f.p[i * 3], y: f.p[i * 3 + 1], flee: f.p[i * 3 + 2] }))
        : base.peds,
    darts: Array.from({ length: Math.floor(f.d.length / 6) }, (_, i) => ({
      id: f.d[i * 6],
      x: f.d[i * 6 + 1],
      y: f.d[i * 6 + 2],
      vx: f.d[i * 6 + 3],
      vy: f.d[i * 6 + 4],
      tier: f.d[i * 6 + 5],
    })),
    smokes: Array.from({ length: Math.floor(f.s.length / 4) }, (_, i) => ({ id: f.s[i * 4], x: f.s[i * 4 + 1], y: f.s[i * 4 + 2], life: f.s[i * 4 + 3] })),
  };
}
