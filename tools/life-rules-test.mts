// Lifetimes' rules, checked by calling them directly: scripted scenarios for
// each interaction, then hundreds of whole multiplayer lives played by
// random players, with invariants checked after every action.
//
//   node tools/life-rules-test.mts [games=300]
import * as L from "../src/screen/games/life/rules.ts";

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
const always = () => 0; // every roll succeeds (r() < chance)
const never = () => 0.999; // every roll fails

const game = (n = 3, age = 18) => L.begin(L.newLife(["Ann", "Bo", "Cy", "Di", "Ed", "Flo"].slice(0, n), seeded(1), age));
const answer = (s: L.LifeState, seat: number, yes = true, r = seeded(9)) => {
  const q = s.requests.find((x) => x.to === seat);
  if (!q) throw new Error(`no request for ${seat}`);
  return L.act(s, seat, `req:${q.id}:${yes ? "yes" : "no"}`, r);
};
const readyAll = (s: L.LifeState, r = seeded(5)) => {
  for (const p of s.people) if (p.alive && s.phase === "play") s = L.act(s, p.seat, "ready", r);
  return s;
};
const calm = (s: L.LifeState) => {
  // Quiet years for the scripted scenarios: no random events or crime sweeps.
  for (const p of s.people) p.events = [];
  return s;
};

console.log("\n== turns");
{
  let s = game(5);
  ok("starts in 2026, everyone 18", s.year === 2026 && s.people.every((p) => p.age === 18));
  ok("needs a majority (3 of 5)", L.needed(s) === 3);
  s = L.act(s, 0, "ready", seeded(1));
  s = L.act(s, 1, "ready", seeded(1));
  ok("two of five ready: still 2026", s.year === 2026 && L.readyCount(s) === 2);
  s = L.act(s, 1, "unready", seeded(1));
  ok("can take it back", L.readyCount(s) === 1);
  s = L.act(s, 1, "ready", seeded(1));
  s = L.act(s, 2, "ready", seeded(1));
  ok("three of five: the year turns", s.year === 2027 && s.people.every((p) => p.age === 19 || !p.alive));
  ok("ready resets and energy refills", L.readyCount(s) === 0 && s.people.every((p) => p.energy === L.ENERGY_PER_YEAR));
}

console.log("\n== doing things");
{
  let s = game(2);
  const fit = s.people[0].stats.fitness;
  for (let i = 0; i < L.ENERGY_PER_YEAR; i++) s = L.act(s, 0, "do:gym", seeded(i));
  ok("the gym builds fitness", s.people[0].stats.fitness > fit);
  ok("energy runs out", s.people[0].energy === 0);
  const before = s;
  s = L.act(s, 0, "do:meditate", seeded(1));
  ok("nothing more this year once it's spent", s === before);
  let t = game(2);
  t.people[0].money = 100;
  const t2 = L.act(t, 0, "do:vacation", seeded(1));
  ok("can't afford a vacation on $100", t2 === t);
  const debt = game(2);
  debt.people[0].money = -5000;
  ok("in debt you can still do the free things", L.activityOk(debt.people[0], "gym") === null && L.activityOk(debt.people[0], "walk") === null);
  ok("...alone or together", L.interactions(debt, 0, 1).find((i) => i.id === "join:gym")?.why === null);
  t = game(2);
  for (let i = 0; i < 20; i++) {
    t.people[0].energy = 4;
    t.people[0].money = 1000;
    t = L.act(t, 0, "do:martial", seeded(i));
  }
  ok("martial arts earns belts", t.people[0].belt >= 5, t.people[0].belt);
}

console.log("\n== friends, dates, marriage");
{
  let s = calm(game(3));
  s = L.act(s, 0, "p:1:befriend", seeded(1));
  ok("asking to be friends sends a request", s.requests.length === 1 && s.requests[0].to === 1);
  s = answer(s, 1);
  ok("accepted: friends", L.relLabel(s.people[0].rel[1]) === "Acquaintance" || L.relLabel(s.people[0].rel[1]) === "Friend", s.people[0].rel[1]);
  ok("...on both sides", s.people[0].rel[1].score === s.people[1].rel[0].score);
  s = L.act(s, 0, "p:1:join:gym", seeded(1));
  const e0 = s.people[0].energy;
  s = answer(s, 1);
  ok("working out together costs both of them a turn", s.people[0].energy === e0 - 1 && s.people[1].energy === L.ENERGY_PER_YEAR - 1);
  s = L.act(s, 0, "p:1:askout", seeded(1));
  s = answer(s, 1);
  ok("asked out and said yes: dating", s.people[0].rel[1].status === "dating" && s.people[1].rel[0].status === "dating");
  s = L.act(s, 2, "p:1:askout", seeded(1));
  ok("can't ask out someone who's taken", !s.requests.some((q) => q.from === 2 && q.kind === "askout"));
  s.people[0].money = 50000;
  s = L.act(s, 0, "p:1:propose", seeded(1));
  s = answer(s, 1);
  ok("engaged", s.people[0].rel[1].status === "engaged" && s.people[0].money === 47000);
  s = L.act(s, 0, "p:1:marry", seeded(1));
  s = answer(s, 1);
  ok("married", s.people[1].rel[0].status === "married");
  s.people[1].money = 0;
  s = L.act(s, 0, "p:1:breakup", seeded(1));
  ok("divorce splits the money", s.people[0].money === s.people[1].money && s.people[0].rel[1].status === "ex", [s.people[0].money, s.people[1].money]);
  let d = calm(game(2));
  d = L.act(d, 0, "p:1:askout", seeded(1));
  d = answer(d, 1, false);
  ok("turned down: no date, and it stings", d.people[0].rel[1].status === "none" && d.people[0].rel[1].score < 0);
}

console.log("\n== gambling, gifts, trades, fights");
{
  let s = calm(game(2));
  s.people[0].money = 5000;
  s.people[1].money = 5000;
  s = L.act(s, 0, "p:1:gamble", seeded(1));
  s = answer(s, 1);
  ok("a coin flip moves exactly $1,000", s.people[0].money + s.people[1].money === 10000 && Math.abs(s.people[0].money - s.people[1].money) === 2000);
  s = L.act(s, 0, "p:1:gift:1000", seeded(1));
  ok("gifts move money", s.people[0].money + s.people[1].money === 10000);
  s.people[0].money = 2000;
  s = L.act(s, 0, "buy:guitar", seeded(1));
  const guitar = s.people[0].items[0];
  s = L.act(s, 0, `p:1:trade:${guitar.id}:300`, seeded(1));
  s = answer(s, 1);
  ok("sold a guitar to a friend", s.people[1].items.some((i) => i.id === guitar.id) && !s.people[0].items.length);
  s.people[0].events = [];
  s.people[1].events = [];
  s = L.act(s, 0, "p:1:fight", seeded(3));
  ok("a fight hurts the friendship", s.people[0].rel[1].score < 0);
  ok("the victim may press charges", s.people[1].events[0]?.id === "charges:0");
  s = L.act(s, 1, "event:0", seeded(1));
  ok("pressing charges gets the attacker arrested", s.people[0].legal?.charge === "assault");
}

console.log("\n== crime, bail, lawyers, judges, prison");
{
  let s = calm(game(4));
  s = L.act(s, 0, "crime:burglary", always);
  ok("caught in the act: held for trial", s.people[0].legal?.charge === "burglary" && L.locked(s.people[0]));
  ok("can't go to the gym from a cell... but can work out inside", L.activityOk(s.people[0], "walk") !== null && L.activityOk(s.people[0], "gym") === null);
  s.people[1].money = 20000;
  s = L.act(s, 1, "p:0:bail", seeded(1));
  ok("a friend posts bail", s.people[0].legal?.bailed === true && s.people[1].money === 12000 && !L.locked(s.people[0]));

  // A lawyer on the case.
  s.people[2].degrees.push("bachelor", "law");
  s.people[2].age = 30;
  s.people[2].job = { id: "lawyer", level: 2, performance: 50, years: 3 };
  s = L.act(s, 2, "p:0:defend", seeded(1));
  s = answer(s, 0);
  ok("the lawyer takes the case", s.people[0].legal?.defender === 2);
  s.people[3].degrees.push("bachelor", "law");
  s.people[3].age = 30;
  s.people[3].job = { id: "lawyer", level: 0, performance: 50, years: 1 };
  s = L.act(s, 3, "p:0:prosecute", seeded(1));
  ok("another lawyer prosecutes", s.people[0].legal?.prosecutor === 3);
  // Trial at the year's end -- with a good defender, rolls of 0.5 acquit.
  s = calm(s);
  s = readyAll(s, () => 0.5);
  ok("trial happens when the year turns", s.people[0].legal === null);
  ok("...and a strong defence won it", !s.people[0].prison, s.people[0].prison);

  // A judge decides.
  let j = calm(game(3));
  j.people[2].degrees.push("bachelor", "law");
  j.people[2].age = 40;
  j.people[2].job = { id: "lawyer", level: 3, performance: 50, years: 10 };
  j = L.act(j, 0, "crime:bankjob", always);
  ok("a judge gets the case on their phone", j.people[2].events.some((e) => e.id === "trial:0"));
  j = L.act(j, 2, "event:0", () => 0.9);
  ok("the judge says guilty: straight to prison", !!j.people[0].prison && j.people[0].prison.yearsLeft >= 4);
  ok("a record follows you", j.people[0].record.includes("bankjob"));
  ok("a record bars some jobs", L.jobOk({ ...j.people[0], prison: null, age: 30, degrees: ["highschool", "police"] }, "police") === "Criminal record");

  // Breaking out together.
  j = L.act(j, 1, "crime:shoplift", always);
  j = L.act(j, 1, "p:0:escape", seeded(1));
  j = answer(j, 0, true, always);
  ok("two inmates break out together", !j.people[0].prison && !j.people[1].legal && j.people[0].wanted >= 3);

  // Police.
  let c = calm(game(3));
  c.people[1].degrees.push("police");
  c.people[1].job = { id: "police", level: 1, performance: 50, years: 2 };
  c = L.act(c, 1, "p:0:arrest", seeded(1));
  ok("police can't arrest someone who isn't wanted", !c.people[0].legal);
  c = L.act(c, 0, "crime:pickpocket", never);
  ok("got away with it: wanted", c.people[0].wanted === 1 && c.people[0].money > 0);
  c = L.act(c, 1, "p:0:arrest", always);
  ok("the officer tracks them down", c.people[0].legal?.charge === "pickpocket");
}

console.log("\n== work and school");
{
  let s = calm(game(2));
  s.people[0].stats.smarts = 80;
  s = L.act(s, 0, "school:enroll:university", seeded(1));
  ok("enrolled at university", s.people[0].school?.kind === "university");
  for (let y = 0; y < 4; y++) {
    s.people[0].energy = 4;
    s = L.act(s, 0, "school:study", seeded(y));
    s = calm(readyAll(s));
  }
  ok("four years later: a degree", s.people[0].degrees.includes("bachelor"), s.people[0].degrees);
  s.people[0].age = 22;
  s = L.act(s, 0, "job:apply:engineer", always);
  ok("hired as a junior developer", s.people[0].job?.id === "engineer");
  const money = s.people[0].money;
  for (let y = 0; y < 3; y++) {
    for (let k = 0; k < 4; k++) s = L.act(s, 0, "job:work", seeded(k + y));
    s = calm(readyAll(s, () => 0.3));
  }
  ok("hard work gets promoted", (s.people[0].job?.level ?? 0) >= 1, s.people[0].job);
  ok("paid every year", s.people[0].money > money);
}

console.log("\n== born today");
{
  let s = L.begin(L.newLife(["Ann", "Bo"], seeded(2), 0));
  ok("babies start at 0 with no money", s.people.every((p) => p.age === 0 && p.money === 0));
  ok("babies can play but can't commit crimes", L.activityOk(s.people[0], "play") === null && L.crimeOk(s.people[0], "shoplift") !== null);
  for (let y = 0; y < 18; y++) s = calm(readyAll(s));
  ok("school from 5, graduated by 18", s.people.every((p) => !p.alive || p.degrees.includes("highschool")), s.people.map((p) => [p.age, p.degrees, p.school]));
}

console.log("\n== the end");
{
  let s = game(3);
  let years = 0;
  while (s.phase === "play" && years < 150) {
    s = readyAll(s);
    years++;
  }
  ok("everyone dies eventually, and the game ends", s.phase === "over", years);
  ok("lives are scored", L.publicView(s).scores.length === 3);
  ok("nobody lives past 130", s.people.every((p) => p.age < 130));
}

// ---------------------------------------------------------------------------

const GAMES = Number(process.argv[2] ?? 300);
console.log(`\n== ${GAMES} random multiplayer lives`);
let broken = "";
let totalYears = 0;
const seen = new Set<string>();
for (let g = 0; g < GAMES && !broken; g++) {
  const r = seeded(1000 + g);
  const n = 2 + (g % 7);
  let s = L.begin(L.newLife(Array.from({ length: n }, (_, i) => `P${i}`), r, g % 3 === 0 ? 0 : 18));
  let steps = 0;
  while (s.phase === "play" && steps < 40000) {
    steps++;
    const p = s.people[Math.floor(r() * n)];
    let id = "ready";
    const roll = r();
    if (p.events.length && roll < 0.5) id = `event:${Math.floor(r() * p.events[0].options.length)}`;
    else if (s.requests.some((q) => q.to === p.seat) && roll < 0.6) {
      const q = s.requests.find((x) => x.to === p.seat)!;
      id = `req:${q.id}:${r() < 0.7 ? "yes" : "no"}`;
    } else if (roll < 0.9 && p.energy > 0) {
      const options = [
        ...Object.keys(L.ACTIVITIES).map((a) => `do:${a}`),
        ...Object.keys(L.CRIMES).map((c) => `crime:${c}`),
        ...Object.keys(L.JOBS).map((j) => `job:apply:${j}`),
        "job:work",
        "school:study",
        ...(["university", "law", "medical", "academy"] as const).map((k) => `school:enroll:${k}`),
        ...Object.keys(L.SHOP).map((k) => `buy:${k}`),
        "escape",
        "selfbail",
      ];
      const others = s.people.filter((o) => o.seat !== p.seat);
      const other = others[Math.floor(r() * others.length)];
      for (const it of L.interactions(s, p.seat, other.seat)) if (!it.why) options.push(`p:${other.seat}:${it.id}`);
      id = options[Math.floor(r() * options.length)];
    }
    seen.add(id.split(":").slice(0, id.startsWith("p:") ? 3 : 2).join(":").replace(/^p:\d+/, "p"));
    s = L.act(s, p.seat, id, r);

    for (const q of s.people) {
      for (const k of L.STATS) if (q.stats[k] < 0 || q.stats[k] > 100 || !Number.isFinite(q.stats[k])) broken ||= `${k} out of range: ${q.stats[k]}`;
      if (q.energy < 0) broken ||= "negative energy";
      if (!q.alive && q.ready) broken ||= "a dead player is ready";
      if (q.prison && q.legal) broken ||= "in prison and awaiting trial at once";
      if (!Number.isFinite(q.money)) broken ||= "money is NaN";
      for (const [o, rel] of Object.entries(q.rel)) {
        const back = s.people[Number(o)].rel[q.seat];
        if (!back || back.score !== rel.score || back.status !== rel.status) broken ||= `relationship ${q.seat}-${o} not symmetric`;
      }
      const partners = Object.values(q.rel).filter((x) => x.status === "dating" || x.status === "engaged" || x.status === "married");
      if (q.alive && partners.length > 1) {
        const living = Object.entries(q.rel).filter(([o, x]) => (x.status === "dating" || x.status === "engaged" || x.status === "married") && s.people[Number(o)].alive);
        if (living.length > 1) broken ||= `${q.name} has two partners`;
      }
    }
    for (const q of s.requests) if (!s.people[q.from].alive || !s.people[q.to].alive) broken ||= "a request involving the dead";
  }
  if (s.phase !== "over") broken ||= `game ${g} never ended (${steps} steps, year ${s.year})`;
  totalYears += s.turns;
}
ok(`${GAMES} lives played to the end with every invariant holding`, !broken, broken);
console.log(`  average game length: ${(totalYears / GAMES).toFixed(0)} years; distinct actions exercised: ${seen.size}`);
ok("the random players reached every kind of action", seen.size > 60, seen.size);

console.log(`\n${fails === 0 ? "All Lifetimes rules checks passed." : `${fails} FAILURES`}`);
process.exit(fails === 0 ? 0 : 1);
