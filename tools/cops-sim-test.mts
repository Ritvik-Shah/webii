// Cops & Robbers, checked by stepping the simulation directly: scripted
// scenarios for each rule, then whole rounds played by bots at several
// table sizes, with invariants checked every tick and a balance report.
//
//   node tools/cops-sim-test.mts [matchesPerSize=6] [minutes=15]
import * as S from "../src/screen/games/cops/sim.ts";
import { Bot } from "./cops/bot.mts";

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

const look = (i: number): S.Look => ({ name: `P${i}`, shirt: "#3b82c4", skin: "#f2c9a0", hair: "#3b2a1f" });
const roster = (n: number) => Array.from({ length: n }, (_, i) => ({ player: i + 1, look: look(i + 1) }));
const DT = 1 / 30;

function ready(n: number, cops: number[], minutes = 3) {
  const m = S.newMatch(roster(n), cops, seeded(1), minutes);
  S.startMatch(m);
  for (let i = 0; i < 4 / DT; i++) S.step(m, DT, seeded(2));
  for (const a of m.agents) a.protectedFor = 0;
  return m;
}
const put = (m: S.Match, p: number, x: number, y: number) => Object.assign(S.agentOf(m, p)!, { x, y });
const run = (m: S.Match, seconds: number) => {
  for (let i = 0; i < seconds / DT; i++) S.step(m, DT);
};

console.log("\n== teams");
ok("2-5 players: one cop", [2, 3, 4, 5].every((n) => S.copsFor(n) === 1));
ok("6-9 players: two cops", [6, 7, 8, 9].every((n) => S.copsFor(n) === 2));
ok("10 players: three cops", S.copsFor(10) === 3);
ok("always more robbers than cops (3+ players)", [3, 4, 5, 6, 7, 8, 9, 10].every((n) => n - S.copsFor(n) > S.copsFor(n)));
{
  const m = S.newMatch(roster(6), S.drawTeams([1, 2, 3, 4, 5, 6], seeded(3)), seeded(3));
  const next = S.rematchTeams(m, seeded(4));
  const oldCops = m.agents.filter((a) => a.role === "cop").map((a) => a.player);
  ok("rematch hands the badges to former robbers", next.length === S.copsFor(6) && next.every((p) => !oldCops.includes(p)), { oldCops, next });
}

console.log("\n== countdown and start");
{
  const m = S.newMatch(roster(4), [1], seeded(1), 3);
  ok("starts in setup", m.phase === "setup");
  S.setRoundMinutes(m, 15);
  ok("round length can be set before the start", m.clock === 900);
  S.startMatch(m);
  ok("countdown first", m.phase === "countdown");
  S.setStick(m, 2, 1, 0);
  const x0 = S.agentOf(m, 2)!.x;
  run(m, 1);
  ok("nobody moves during the countdown", S.agentOf(m, 2)!.x === x0);
  run(m, 2.5);
  ok("then play", m.phase === "play");
  ok("robbers start protected", S.agentOf(m, 2)!.protectedFor > 0);
}

console.log("\n== movement and walls");
{
  const m = ready(3, [1]);
  put(m, 2, 960, 330);
  S.setStick(m, 2, 1, 0);
  run(m, 1);
  const a = S.agentOf(m, 2)!;
  ok("a full stick covers about ROBBER_SPEED a second", Math.abs(a.x - 960 - S.ROBBER_SPEED) < 8, a.x);
  put(m, 2, 1200, 370);
  S.setStick(m, 2, 0, 1);
  run(m, 2);
  ok("buildings are solid", S.agentOf(m, 2)!.y < 420 - S.CHAR_R + 1, S.agentOf(m, 2)!.y);
  S.setStick(m, 2, 0.4, 0);
  put(m, 2, 960, 330);
  run(m, 1);
  ok("half a stick walks slower", S.agentOf(m, 2)!.x - 960 < S.ROBBER_SPEED * 0.5, S.agentOf(m, 2)!.x);
  S.setStick(m, 2, 0, 0);
}

console.log("\n== robbing a store");
{
  const m = ready(3, [1]);
  put(m, 1, 1800, 1040); // cop far away
  const gas = S.BUILDING_BY_ID.gas.door!;
  put(m, 2, gas.x, gas.y);
  ok("the phone offers Rob at the door", S.contextAction(m, S.agentOf(m, 2)!).label === "Rob $100");
  S.press(m, 2, "act");
  ok("robbery underway", S.agentOf(m, 2)!.task?.kind === "rob");
  run(m, S.HEISTS.gas.duration + 0.2);
  const r = S.agentOf(m, 2)!;
  ok("paid out", r.cash === 100 && r.task === null, r.cash);
  ok("the store shuts for a while", S.siteOf(m, "gas")!.closed > 20);
  S.press(m, 2, "act");
  ok("...and can't be robbed again yet", S.agentOf(m, 2)!.task === null);
  ok("heat goes up", r.heat === 1);

  // Walking off the job cancels it.
  const mart = S.BUILDING_BY_ID.mart.door!;
  put(m, 3, mart.x, mart.y);
  S.press(m, 3, "act");
  S.setStick(m, 3, 1, 0);
  run(m, 2);
  S.setStick(m, 3, 0, 0);
  ok("walking away from the door abandons the robbery", S.agentOf(m, 3)!.task === null && S.agentOf(m, 3)!.cash === 0);
}

console.log("\n== a cop stopping a robbery without catching anyone");
{
  const m = ready(3, [1]);
  const bank = S.BUILDING_BY_ID.bank.door!;
  put(m, 2, bank.x, bank.y);
  put(m, 1, bank.x + 400, bank.y - 40);
  S.press(m, 2, "act");
  ok("the bank alarm rings", m.events.some((e) => e.kind === "alarm" && e.site === "bank"));
  run(m, 1);
  put(m, 1, bank.x + 100, bank.y - 30);
  run(m, 0.1);
  const cop = S.agentOf(m, 1)!;
  const robber = S.agentOf(m, 2)!;
  ok("robbery stopped", robber.task === null && robber.cash === 0);
  ok("the robber is still free", !robber.jailed);
  ok("the cop gets the credit", cop.crimesStopped === 1 && cop.stats.foils === 1, cop);
}

console.log("\n== arrests, the jail, and confiscation");
{
  const m = ready(4, [1]);
  const r = S.agentOf(m, 2)!;
  r.cash = 300;
  r.stashed = 200;
  put(m, 2, 960, 330);
  put(m, 1, 960 + S.ARREST_RANGE + 20, 330);
  S.press(m, 1, "act");
  ok("can't cuff from too far", !r.jailed);
  put(m, 1, 960 + 30, 330);
  ok("the phone names who you'd cuff", S.contextAction(m, S.agentOf(m, 1)!).label === "Cuff P2");
  S.press(m, 1, "act");
  ok("cuffed and jailed", r.jailed);
  ok("carried cash is seized, stashed cash isn't", r.cash === 0 && r.stashed === 200);
  ok("jailed robber can't move", (() => { S.setStick(m, 2, 1, 0); const x = r.x; run(m, 1); return r.x === x; })());
  ok("an arrest counts as a crime stopped", S.agentOf(m, 1)!.crimesStopped === 1);

  ok("serving a sentence", r.sentence > S.SENTENCE_SECONDS - 2 && r.sentence <= S.SENTENCE_SECONDS, r.sentence);

  // Protection and disguise.
  const r3 = S.agentOf(m, 3)!;
  put(m, 3, 960, 730);
  put(m, 1, 980, 730);
  r3.protectedFor = 2;
  S.press(m, 1, "act");
  ok("freshly freed robbers can't be cuffed", !r3.jailed);
  r3.protectedFor = 0;
  r3.items.disguise = 1;
  S.press(m, 3, "use:disguise");
  S.press(m, 1, "act");
  ok("disguised robbers can't be cuffed", !r3.jailed && r3.disguised > 0);

  // Jailbreak.
  const door = S.BUILDING_BY_ID.police.door!;
  const r4 = S.agentOf(m, 4)!;
  put(m, 1, 1800, 1040);
  put(m, 4, door.x, door.y);
  ok("the phone offers to free them", S.contextAction(m, r4).label === "Free 1");
  S.press(m, 4, "act");
  run(m, S.JAILBREAK_SECONDS + 0.2);
  ok("jailbreak frees the prisoner", !r.jailed && r4.stats.rescues === 1);
  ok("...who comes out protected", r.protectedFor > 0);
}

console.log("\n== cops win when everyone is locked up at once");
{
  const m = ready(3, [1]);
  const cop = S.agentOf(m, 1)!;
  for (const p of [2, 3]) {
    const r = S.agentOf(m, p)!;
    put(m, p, 960, 730);
    Object.assign(cop, { x: 980, y: 730 });
    S.press(m, 1, "act");
    ok(`P${p} jailed`, r.jailed);
  }
  ok("cops win", m.phase === "over" && m.winner === "cop");
}

console.log("\n== robbers win on time");
{
  const m = ready(3, [1], 3);
  put(m, 1, 60, 60);
  run(m, 3 * 60 + 1);
  ok("time out with a robber free: robbers win", m.phase === "over" && m.winner === "robber");
}

console.log("\n== weapons and upgrades");
{
  const m = ready(3, [1]);
  const cop = S.agentOf(m, 1)!;
  ok("cops start with cuffs only", cop.tier === 0);
  S.press(m, 1, "fire");
  ok("no gun at tier 0", m.darts.length === 0);
  cop.crimesStopped = 2;
  put(m, 2, 960, 730);
  put(m, 1, 980, 730);
  S.press(m, 1, "act");
  ok("third crime stopped: Taser", cop.tier === 1 && m.events.some((e) => e.kind === "upgrade"));
  // Rescue them for the dart test.
  const r = S.agentOf(m, 3)!;
  put(m, 3, 960 + 200, 730);
  put(m, 1, 960, 730);
  cop.facing = 0;
  S.press(m, 1, "fire");
  ok("taser fires a dart", m.darts.length === 1);
  run(m, 0.5);
  ok("the taser slows", r.slowed > 0 && S.speedOf(m, r) < S.ROBBER_SPEED * 0.6);
  S.press(m, 1, "fire");
  ok("cooldown between shots", m.darts.length === 0);
  cop.crimesStopped = 11;
  S.agentOf(m, 3)!.protectedFor = 0;
  run(m, 2);
  // Crime number 7 via a foil.
  const gas = S.BUILDING_BY_ID.gas.door!;
  put(m, 3, gas.x, gas.y);
  S.setStick(m, 3, 0, 0);
  put(m, 1, gas.x + 300, gas.y + 80);
  S.press(m, 3, "act");
  put(m, 1, gas.x + 60, gas.y + 40);
  run(m, 0.1);
  ok("twelve crimes: Stun Cannon", cop.tier === 3, cop.tier);
  run(m, 5);
  put(m, 1, 960, 330);
  put(m, 3, 960, 330 - 1000);
  cop.fireReady = 0;
  S.press(m, 1, "fire");
  ok("the Stun Cannon fires a spread of three", m.darts.length === 3);
  put(m, 3, 960 + 150, 330);
  r.slowed = 0;
  run(m, 0.4);
  ok("...and holds a robber still", r.stunned > 0);
  S.setStick(m, 3, -1, 0);
  const x = r.x;
  run(m, 0.3);
  S.setStick(m, 3, 0, 0);
  ok("stunned robbers can't move", r.x === x);
}

console.log("\n== shops, items, donuts, pickpockets");
{
  const m = ready(3, [1]);
  const r = S.agentOf(m, 2)!;
  put(m, 1, 60, 1040);
  r.cash = 500;
  S.press(m, 2, "buy:sneakers");
  ok("can't shop away from the store", r.items.sneakers === 0);
  const shop = S.BUILDING_BY_ID.gear.door!;
  put(m, 2, shop.x, shop.y);
  S.press(m, 2, "buy:sneakers");
  S.press(m, 2, "buy:smoke");
  ok("bought sneakers and a smoke bomb", r.items.sneakers === 1 && r.items.smoke === 1 && r.cash === 500 - 120 - 150);
  S.press(m, 2, "buy:disguise");
  ok("can't buy what you can't afford", r.items.disguise === 0 && r.cash === 230);
  put(m, 2, 960, 330);
  S.press(m, 2, "use:sneakers");
  S.setStick(m, 2, 1, 0);
  run(m, 1);
  S.setStick(m, 2, 0, 0);
  ok("sneakers are faster", r.x - 960 > S.ROBBER_SPEED * 1.3 * (1 - 230 / 4000), r.x);
  ok("carrying cash slows you down", S.speedOf(m, { ...r, cash: 1200, sneakers: 0 }) < S.ROBBER_SPEED * 0.9);

  S.press(m, 2, "use:smoke");
  ok("smoke bomb lands", m.smokes.length === 1);
  const cop = S.agentOf(m, 1)!;
  Object.assign(cop, { x: r.x + 20, y: r.y });
  S.press(m, 1, "act");
  ok("cops in smoke can't cuff", !r.jailed);
  ok("...and crawl", S.speedOf(m, cop) < S.COP_SPEED * 0.5);

  const donut = S.BUILDING_BY_ID.donut.door!;
  put(m, 1, donut.x, donut.y);
  S.press(m, 1, "act");
  ok("donut: sugar rush", cop.sugar > 0 && S.speedOf(m, cop) > S.COP_SPEED * 1.2);
  cop.sugar = 0;
  S.press(m, 1, "act");
  ok("one donut at a time", cop.sugar === 0);

  const ped = m.peds[0];
  ped.wary = 0;
  put(m, 3, ped.x, ped.y);
  const before = S.agentOf(m, 3)!.cash;
  S.press(m, 3, "act");
  ok("pickpocket", S.agentOf(m, 3)!.cash > before && ped.wary > 0);

  const hide = S.BUILDING_BY_ID.hideout.door!;
  put(m, 2, hide.x, hide.y);
  const carrying = r.cash;
  S.press(m, 2, "act");
  ok("stash at the hideout", r.cash === 0 && r.stashed === carrying);
}

// ---------------------------------------------------------------------------
// Whole rounds, bots on both sides.
// ---------------------------------------------------------------------------

const PER_SIZE = Number(process.argv[2] ?? 6);
const MINUTES = Number(process.argv[3] ?? 15);
console.log(`\n== bot rounds: ${PER_SIZE} per table size, ${MINUTES}-minute rounds`);
const summary: string[] = [];
let totalCopWins = 0;
let totalRounds = 0;
for (const n of [2, 3, 4, 6, 8, 10]) {
  let copWins = 0;
  let heists = 0;
  let arrests = 0;
  let foils = 0;
  let rescues = 0;
  let maxTier = 0;
  let durations = 0;
  let broken = "";
  for (let g = 0; g < PER_SIZE; g++) {
    const rand = seeded(1000 * n + g);
    const m = S.newMatch(roster(n), S.drawTeams(roster(n).map((r) => r.player), rand), rand, MINUTES);
    S.startMatch(m);
    const bots = m.agents.map((a) => new Bot(a.player, seeded(n * 77 + a.player + g * 13), 0.6 + rand() * 0.4));
    let t = 0;
    let think = 0;
    while (m.phase !== "over" && t < MINUTES * 60 + 10) {
      think -= DT;
      if (think <= 0 && m.phase === "play") {
        think = 0.15;
        const v = S.viewOf(m);
        for (const b of bots) {
          const out = b.think(v, t * 1000);
          S.setStick(m, b.player, out.stick.x, out.stick.y);
          for (const id of out.press) S.press(m, b.player, id);
        }
      }
      S.step(m, DT, rand);
      m.events.length = 0;
      t += DT;
      // Invariants.
      for (const a of m.agents) {
        if (!a.jailed && S.blockedAt(a.x, a.y, S.CHAR_R - 1)) broken ||= `${a.look.name} inside a wall at ${a.x},${a.y}`;
        if (a.cash < 0 || a.stashed < 0) broken ||= "negative cash";
        if (Object.values(a.items).some((k) => k < 0 || k > S.MAX_ITEM)) broken ||= "item count out of range";
        if (a.jailed && a.role !== "robber") broken ||= "a cop in jail";
      }
      const slots = S.jailedRobbers(m).map((r) => r.jailSlot);
      if (new Set(slots).size !== slots.length) broken ||= "two prisoners in one cell";
      if (m.phase === "play" && S.freeRobbers(m).length === 0) broken ||= "everyone jailed but the game went on";
    }
    if (m.phase !== "over") broken ||= "round never ended";
    if (m.winner === "cop") copWins++;
    durations += m.elapsed;
    for (const a of m.agents) {
      heists += a.stats.heists;
      arrests += a.stats.arrests;
      foils += a.stats.foils;
      rescues += a.stats.rescues;
      maxTier = Math.max(maxTier, a.tier);
    }
  }
  ok(`${n} players: every round valid and finished`, !broken, broken);
  totalCopWins += copWins;
  totalRounds += PER_SIZE;
  const per = (x: number) => (x / PER_SIZE).toFixed(1);
  summary.push(
    `  ${String(n).padStart(2)}p (${S.copsFor(n)}c/${n - S.copsFor(n)}r): cops won ${copWins}/${PER_SIZE}` +
      ` · avg ${(durations / PER_SIZE / 60).toFixed(1)} min · per round: ${per(heists)} heists, ${per(arrests)} arrests, ${per(foils)} foils, ${per(rescues)} freed · best weapon ${S.TIER_NAME[maxTier]}`,
  );
}
console.log(summary.join("\n"));
const rate = totalCopWins / totalRounds;
ok(`neither side runs away with it (cops won ${Math.round(rate * 100)}%)`, rate > 0.15 && rate < 0.85, rate);

console.log(`\n${fails === 0 ? "All Cops & Robbers sim checks passed." : `${fails} FAILURES`}`);
process.exit(fails === 0 ? 0 : 1);
