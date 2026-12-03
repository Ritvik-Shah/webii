// Star Rally's rules, checked by calling them directly: board scenarios,
// every minigame played by simulated players, then hundreds of whole games.
//
//   node tools/rally-test.mts [games=300]
import * as B from "../src/screen/games/rally/board.ts";
import * as M from "../src/screen/games/rally/minigames.ts";

let fails = 0;
const ok = (name: string, cond: boolean, extra: unknown = "") => {
  console.log(`  ${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + JSON.stringify(extra)}`);
  if (!cond) fails++;
};
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fixed = (v: number) => () => v;
const names = ["Ann", "Bo", "Cy", "Di", "Ed", "Flo", "Gus", "Hal"];
const game = (n = 4, turns = 10) => B.begin(B.newRally(names.slice(0, n), seeded(3), turns));

console.log("\n== the board");
ok("a loop of 30 plus a 6-space shortcut", B.SPACES.length === 36);
ok("one fork", B.SPACES.filter((s) => s.next.length > 1).length === 1);
ok("every space leads somewhere real", B.SPACES.every((s) => s.next.every((n) => n >= 0 && n < B.SPACES.length)));
{
  // Walk from start: every space is reachable.
  const seen = new Set<number>();
  const stack = [0];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...B.SPACES[id].next);
  }
  ok("every space can be reached", seen.size === B.SPACES.length);
}
{
  const counts: Record<string, number> = {};
  for (const sp of B.SPACES) counts[sp.kind] = (counts[sp.kind] ?? 0) + 1;
  ok("blue is the most common space", Object.entries(counts).every(([k, n]) => k === "blue" || n < counts.blue), counts);
}

console.log("\n== a turn");
{
  let s = game(4);
  const seat = B.currentSeat(s);
  const p0 = B.playerOf(s, seat);
  ok("everyone starts with 10 coins at the start", s.players.every((p) => p.coins === 10 && p.at === 0));
  s = B.roll(s, seat, fixed(0.25)); // 1 + floor(0.25*10) = 3
  ok("roll 1-10", s.roll!.total === 3 && s.phase === "moving");
  while (s.phase === "moving") s = B.step(s, seeded(1));
  ok("walked 3 spaces", B.playerOf(s, seat).at === 3);
  ok("space 3 is a ? event: something happened", s.phase === "landed" && !!s.last, s.last);
  s = B.nextPlayer(s, seeded(1));
  ok("then the next player", B.currentSeat(s) !== seat && s.phase === "turn");
  void p0;
}

console.log("\n== the fork, the star, the shop");
{
  let s = game(2);
  const seat = B.currentSeat(s);
  const p = B.playerOf(s, seat);
  p.at = B.FORK_SPACE;
  s = B.roll(s, seat, fixed(0.15)); // 2
  s = B.step(s, seeded(1));
  ok("arriving at the fork asks which way", s.phase === "prompt" && s.pending?.kind === "junction");
  const cut = (s.pending as any).options[1].id;
  s = B.answer(s, seat, String(cut), seeded(1));
  while (s.phase === "moving") s = B.step(s, seeded(1));
  ok("took the shortcut", B.SPACES[B.playerOf(s, seat).at].cut === true);

  let t = game(2);
  const ts = B.currentSeat(t);
  const tp = B.playerOf(t, ts);
  tp.coins = 30;
  tp.at = B.SPACES.find((sp) => sp.next.includes(t.starAt) && !sp.cut)!.id;
  const star = t.starAt;
  t = B.roll(t, ts, fixed(0.25)); // 3: passes the star
  t = B.step(t, seeded(1));
  ok("passing the star with 20 coins offers it", t.pending?.kind === "star");
  t = B.answer(t, ts, "buy", seeded(1));
  ok("bought: 1 star, 10 coins left", B.playerOf(t, ts).stars === 1 && B.playerOf(t, ts).coins === 10);
  ok("and the star moved", t.starAt !== star);
  ok("then they kept walking", t.phase === "moving" && t.stepsLeft === 2);

  let u = game(2);
  const us = B.currentSeat(u);
  B.playerOf(u, us).at = 6; // next is 7: a shop
  B.playerOf(u, us).coins = 20;
  u = B.roll(u, us, fixed(0)); // 1
  u = B.step(u, seeded(1));
  u = u.phase === "prompt" && u.pending?.kind === "junction" ? B.answer(u, us, String((u.pending as any).options[0].id), seeded(1)) : u;
  while (u.phase === "moving") u = B.step(u, seeded(1));
  ok("stopping on a shop opens it", u.pending?.kind === "shop");
  u = B.answer(u, us, "double", seeded(1));
  ok("bought a Double Die for 5", B.playerOf(u, us).items[0] === "double" && B.playerOf(u, us).coins === 15);
}

console.log("\n== items");
{
  let s = game(3);
  const seat = B.currentSeat(s);
  const p = B.playerOf(s, seat);
  p.items = ["double", "pick", "grabber"];
  s = B.useItem(s, seat, "grabber", seeded(1));
  ok("Coin Grabber asks who to rob", s.pending?.kind === "target");
  const victim = s.players.find((o) => o.seat !== seat)!;
  s = B.answer(s, seat, String(victim.seat), seeded(1));
  ok("robbed 10 coins", B.playerOf(s, seat).coins === 20 && B.playerOf(s, victim.seat).coins === 0);
  ok("and it's still their turn to roll", s.phase === "turn");
  s = B.useItem(s, seat, "pick", seeded(1));
  s = B.answer(s, seat, "7", seeded(1));
  ok("Pick Die: chose a 7", s.roll?.total === 7);
  let d = game(3);
  const ds = B.currentSeat(d);
  B.playerOf(d, ds).items = ["double"];
  d = B.roll(d, ds, seeded(4), { double: true });
  ok("Double Die rolls two dice", d.roll?.dice.length === 2 && B.playerOf(d, ds).items.length === 0);
}

console.log("\n== minigame formats and payouts");
{
  const after = (colours: ("blue" | "red")[], roll = 0) => {
    let s = game(colours.length);
    s.players.forEach((p, i) => (p.landed = colours[i]));
    s.current = s.order.length - 1;
    s.phase = "landed";
    return B.nextPlayer(s, fixed(roll));
  };
  ok("2 blue + 2 red: 2-vs-2", after(["blue", "blue", "red", "red"]).format === "2v2");
  ok("1 blue + 3 red: 1-vs-3", after(["blue", "red", "red", "red"]).format === "1vN");
  ok("all blue: everyone for themselves", after(["blue", "blue", "blue", "blue"]).format === "ffa");
  ok("a clean split is only usually a team game", after(["blue", "blue", "red", "red"], 0.9).format === "ffa" && after(["blue", "red", "red", "red"], 0.9).format === "ffa");
  let s = after(["blue", "blue", "blue", "blue"]);
  const pay = B.payouts(s, [[0], [1, 2], [3]]);
  ok("free-for-all pays 10 / 5 / 5 / 0 (ties share)", pay[0] === 10 && pay[1] === 5 && pay[2] === 5 && pay[3] === 0, pay);
  s = after(["blue", "blue", "red", "red"]);
  const tp = B.payouts(s, s.teams!);
  ok("team win pays the winners 10 each", s.teams![0].every((seat) => tp[seat] === 10) && s.teams![1].every((seat) => tp[seat] === 0));
  s = B.finishMinigame(s, s.teams!, seeded(1));
  ok("then turn 2", s.turn === 2 && s.phase === "turn");
}

console.log("\n== the Final Frenzy and the end");
{
  let s = game(4, 5);
  ok("5 turns: the last 2 are the frenzy", s.frenzyFrom === 4);
  s.turn = 3;
  s.phase = "minigame";
  s.format = "ffa";
  const last = B.standings(s)[3];
  const before = last.coins;
  s = B.finishMinigame(s, [[0, 1, 2, 3]], seeded(1));
  ok("frenzy starts: last place gets a 10-coin boost", B.playerOf(s, last.seat).coins >= before + 10);
  const seat = B.currentSeat(s);
  B.playerOf(s, seat).at = 0;
  s = B.roll(s, seat, fixed(0)); // 1 -> space 1, blue
  while (s.phase === "moving") s = B.step(s, seeded(1));
  ok("blue spaces pay double in the frenzy", /\+6/.test(s.last!.text), s.last);
  s.turn = 5;
  s.phase = "minigame";
  s.format = "ffa";
  s.players[2].stats.events = 9;
  s = B.finishMinigame(s, [[1], [0, 2, 3]], seeded(1));
  ok("after the last turn: game over", s.phase === "over");
  ok("three bonus stars handed out", s.bonus.length === 3 && s.bonus.every((b) => b.winners.length > 0));
  ok("the Explorer Star went to the ? hunter", s.bonus.find((b) => b.id === "event")!.winners.includes(2));
  ok("a winner is named", (s.winner?.length ?? 0) > 0);
}

console.log("\n== every minigame");
for (const id of M.MINIGAME_IDS) {
  const def = M.MINIGAMES[id];
  for (const format of def.formats) {
    const seats = [0, 1, 2, 3];
    const teams = format === "2v2" ? [[0, 1], [2, 3]] : format === "1vN" ? [[0], [1, 2, 3]] : null;
    const r = seeded(id.length * 31 + format.length);
    const s = M.startMinigame(id, format, seats, teams, r);
    // Seat 0 plays well, the rest less so.
    let t = 0;
    while (!s.done && t < 60) {
      for (const seat of seats) {
        const skill = seat === 0 ? 0.9 : 0.45;
        if (r() > skill) continue;
        if (id === "sprint" || id === "tug") M.mgInput(s, seat, "tap", r);
        if (id === "quickdraw" && s.d.stage === "go") M.mgInput(s, seat, "tap", r);
        if (id === "quickdraw" && s.d.stage === "wait" && seat !== 0 && r() < 0.01) M.mgInput(s, seat, "tap", r);
        if (id === "potato" && s.d.holder === seat) M.mgInput(s, seat, "pass", r);
        if (id === "lights" && s.d.stage === "input") {
          const want = s.d.seq[s.d.got[seat]];
          M.mgInput(s, seat, `c${seat === 0 || r() < 0.85 ? want : (want + 1) % 4}`, r);
        }
        if (id === "count" && s.t > s.d.showFor) M.mgInput(s, seat, `n${seat === 0 ? s.d.n : s.d.options[Math.floor(r() * 8)]}`, r);
        if (id === "coins") {
          const near = s.d.drops.filter((d: any) => !d.bomb).sort((a: any, b: any) => Math.hypot(a.x - s.d.pos[seat].x, a.y - s.d.pos[seat].y) - Math.hypot(b.x - s.d.pos[seat].x, b.y - s.d.pos[seat].y))[0];
          if (near) {
            const dx = near.x - s.d.pos[seat].x;
            const dy = near.y - s.d.pos[seat].y;
            const len = Math.hypot(dx, dy) || 1;
            M.mgStick(s, seat, dx / len, dy / len);
          }
        }
      }
      M.mgTick(s, 0.05, r);
      t += 0.05;
    }
    const ranking = M.mgRank(s);
    const all = ranking.flat().sort();
    ok(`${def.name} (${format}): ends, and ranks everyone exactly once`, s.done && JSON.stringify(all) === JSON.stringify(seats), { done: s.done, ranking, t });
    if (format === "ffa" && id !== "potato" && id !== "coins") ok(`${def.name}: the better player comes out on top`, ranking[0].includes(0), ranking);
    if (format !== "ffa") ok(`${def.name} (${format}): two teams, or a draw`, ranking.length <= 2, ranking);
  }
}
{
  const s = M.startMinigame("count", "ffa", [0, 1], null, seeded(9));
  ok("Star Count hides the answer from the TV until it's over", M.mgPublic(s).d.n === null);
  const l = M.startMinigame("lights", "ffa", [0, 1], null, seeded(9));
  l.t = 10;
  M.mgTick(l, 0.05, seeded(1));
  ok("Light Show hides the sequence once it's time to answer", l.d.stage === "input" && M.mgPublic(l).d.seq.every((c: number) => c === -1));
}

// ---------------------------------------------------------------------------

const GAMES = Number(process.argv[2] ?? 300);
console.log(`\n== ${GAMES} whole games`);
let broken = "";
let stars = 0;
let totalTurns = 0;
const wins: Record<string, number> = {};
for (let g = 0; g < GAMES && !broken; g++) {
  const r = seeded(500 + g);
  const n = 2 + (g % 7);
  let s = B.begin(B.newRally(names.slice(0, n), r, B.TURN_CHOICES[g % 3]));
  let lastMg: string | null = null;
  let steps = 0;
  while (s.phase !== "over" && steps < 20000) {
    steps++;
    const seat = B.currentSeat(s);
    const p = B.playerOf(s, seat);
    if (s.phase === "turn") {
      if (p.items.length && r() < 0.4) {
        const item = p.items[0];
        s = item === "double" ? B.roll(s, seat, r, { double: true }) : B.useItem(s, seat, item, r);
      }
      if (s.phase === "turn") s = B.roll(s, seat, r);
    } else if (s.phase === "moving") s = B.step(s, r);
    else if (s.phase === "prompt") {
      const q = s.pending!;
      const ans =
        q.kind === "junction" ? String(q.options[Math.floor(r() * 2)].id) : q.kind === "star" ? "buy" : q.kind === "shop" ? B.ITEM_ORDER[Math.floor(r() * 4)] : q.kind === "pick" ? String(1 + Math.floor(r() * 10)) : String(s.players.find((o) => o.seat !== seat)!.seat);
      s = B.answer(s, q.seat, ans, r);
    } else if (s.phase === "landed") s = B.nextPlayer(s, r);
    else if (s.phase === "minigame") {
      const id = M.chooseMinigame(s.format!, r, lastMg);
      lastMg = id;
      const mg = M.startMinigame(id, s.format!, s.players.map((x) => x.seat), s.teams, r);
      while (!mg.done) {
        for (const x of mg.seats) if (r() < 0.5) M.mgInput(mg, x, id === "potato" ? "pass" : id === "lights" ? `c${Math.floor(r() * 4)}` : id === "count" ? `n${mg.d.options[0]}` : "tap", r);
        M.mgTick(mg, 0.1, r);
      }
      s = B.finishMinigame(s, M.mgRank(mg), r);
    }
    for (const x of s.players) {
      if (x.coins < 0 || !Number.isFinite(x.coins)) broken ||= `bad coins ${x.coins}`;
      if (x.items.length > B.MAX_ITEMS) broken ||= "too many items";
      if (x.at < 0 || x.at >= B.SPACES.length) broken ||= "off the board";
    }
    if (!B.STAR_SPOTS.includes(s.starAt)) broken ||= "star on a bad space";
  }
  if (s.phase !== "over") broken ||= `game ${g} never ended`;
  stars += s.players.reduce((a, p) => a + p.stats.starsBought, 0);
  totalTurns += s.turns;
  for (const seat of s.winner ?? []) wins[seat] = (wins[seat] ?? 0) + 1;
}
ok(`${GAMES} games played to the end, invariants holding`, !broken, broken);
console.log(`  stars bought per 10 turns: ${((stars / totalTurns) * 10).toFixed(1)}`);
ok("stars actually get bought (about one every couple of turns)", stars / totalTurns > 0.2, stars / totalTurns);

console.log(`\n${fails === 0 ? "All Star Rally rules checks passed." : `${fails} FAILURES`}`);
process.exit(fails === 0 ? 0 : 1);
