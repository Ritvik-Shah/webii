// ---------------------------------------------------------------------------
// Lifetimes: a whole life, a year at a time, lived alongside your friends.
//
// Pure rules -- no React, no drawing, no imports -- so the host can run it
// and the tests can play thousands of lives with it directly.
//
// The shape of a year:
//   * Everyone gets a few actions (ENERGY_PER_YEAR): work out, study, work
//     hard, rob a store, buy a car, ask someone out...
//   * Anything involving another player is a request they accept or turn
//     down on their own phone -- hang out, gamble, pull a heist together,
//     post bail, defend them in court -- or, for a few rude things (an
//     insult, a punch), simply happens to them.
//   * When a majority of the living ready up, the year turns: everyone ages,
//     gets paid, pays rent, goes to trial, serves time, graduates, gets
//     promoted or fired, has something unexpected happen, and maybe dies.
//   * The game ends when everyone has died; the TV reads out how each life
//     went.
//
// Jobs come with powers over other players: police arrest anyone who's
// wanted, lawyers defend or prosecute (and become judges who decide trials),
// doctors treat, trainers train, teachers tutor.
// ---------------------------------------------------------------------------

export type StatKey = "health" | "happiness" | "smarts" | "looks" | "fitness";
export const STATS: StatKey[] = ["health", "happiness", "smarts", "looks", "fitness"];
export const STAT_LABEL: Record<StatKey, string> = {
  health: "Health",
  happiness: "Happiness",
  smarts: "Smarts",
  looks: "Looks",
  fitness: "Fitness",
};

export const ENERGY_PER_YEAR = 4;
export const BELTS = ["No belt", "White", "Yellow", "Orange", "Green", "Blue", "Brown", "Black"];
const SESSIONS_PER_BELT = 3;
const TAX = 0.2;
const RENT = 9000;
const CHILD_COST = 6000;

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

export interface ActivityDef {
  label: string;
  blurb: string;
  cost: number;
  minAge: number;
  /** Can be done with another player. */
  joint: boolean;
  /** Can be done from a cell. */
  inside?: boolean;
}

export const ACTIVITIES: Record<string, ActivityDef> = {
  play: { label: "Play", blurb: "happiness", cost: 0, minAge: 0, joint: true },
  gym: { label: "Hit the gym", blurb: "fitness, health", cost: 0, minAge: 12, joint: true, inside: true },
  martial: { label: "Martial arts class", blurb: "fitness, earn belts", cost: 100, minAge: 6, joint: true },
  meditate: { label: "Meditate", blurb: "happiness, health, karma", cost: 0, minAge: 8, joint: true, inside: true },
  walk: { label: "Go for a walk", blurb: "health, happiness, who knows", cost: 0, minAge: 4, joint: true },
  read: { label: "Read at the library", blurb: "smarts", cost: 0, minAge: 4, joint: true, inside: true },
  family: { label: "Time with family", blurb: "happiness", cost: 0, minAge: 0, joint: false },
  volunteer: { label: "Volunteer", blurb: "karma, happiness", cost: 0, minAge: 12, joint: true },
  club: { label: "Night out at a club", blurb: "happiness, risky", cost: 120, minAge: 18, joint: true },
  salon: { label: "Salon makeover", blurb: "looks", cost: 250, minAge: 12, joint: true },
  doctor: { label: "See a doctor", blurb: "health", cost: 600, minAge: 0, joint: false },
  surgery: { label: "Plastic surgery", blurb: "looks... usually", cost: 8000, minAge: 18, joint: false },
  vacation: { label: "Take a vacation", blurb: "happiness, health", cost: 3500, minAge: 18, joint: true },
  casino: { label: "Casino ($500 on red)", blurb: "double or nothing", cost: 0, minAge: 18, joint: false },
  lottery: { label: "Lottery ticket ($10)", blurb: "dream big", cost: 10, minAge: 18, joint: false },
};

export interface CrimeDef {
  label: string;
  minAge: number;
  loot: [number, number];
  /** Base chance of being caught on the spot. */
  catch: number;
  sentence: [number, number];
  bail: number;
  karma: number;
  /** Can be pulled off with another player. */
  joint: boolean;
}

export const CRIMES: Record<string, CrimeDef> = {
  shoplift: { label: "Shoplift", minAge: 10, loot: [20, 150], catch: 0.18, sentence: [0, 1], bail: 500, karma: -3, joint: false },
  pickpocket: { label: "Pickpocket", minAge: 12, loot: [10, 400], catch: 0.22, sentence: [0, 1], bail: 1000, karma: -4, joint: false },
  burglary: { label: "Burgle a house", minAge: 14, loot: [500, 6000], catch: 0.3, sentence: [1, 3], bail: 8000, karma: -8, joint: true },
  cartheft: { label: "Steal a car", minAge: 15, loot: [3000, 14000], catch: 0.33, sentence: [1, 4], bail: 12000, karma: -8, joint: true },
  fraud: { label: "Run a scam", minAge: 18, loot: [2000, 40000], catch: 0.3, sentence: [2, 5], bail: 25000, karma: -10, joint: true },
  bankjob: { label: "Rob a bank", minAge: 18, loot: [20000, 250000], catch: 0.55, sentence: [4, 10], bail: 100000, karma: -15, joint: true },
  assault: { label: "Assault", minAge: 0, loot: [0, 0], catch: 1, sentence: [0, 2], bail: 5000, karma: -10, joint: false },
  escape: { label: "Prison escape", minAge: 0, loot: [0, 0], catch: 1, sentence: [2, 4], bail: 50000, karma: -5, joint: false },
};

export type Degree = "highschool" | "bachelor" | "law" | "medical" | "police";
export const DEGREE_LABEL: Record<Degree, string> = {
  highschool: "High school diploma",
  bachelor: "Bachelor's degree",
  law: "Law degree",
  medical: "Medical degree",
  police: "Police academy",
};

export type SchoolKind = "school" | "university" | "law" | "medical" | "academy";
export interface SchoolDef {
  label: string;
  years: number;
  tuition: number;
  needs?: Degree;
  minSmarts?: number;
  minFitness?: number;
  grants?: Degree;
}
export const SCHOOLS: Record<SchoolKind, SchoolDef> = {
  school: { label: "School", years: 13, tuition: 0, grants: "highschool" },
  university: { label: "University", years: 4, tuition: 15000, needs: "highschool", grants: "bachelor" },
  law: { label: "Law school", years: 3, tuition: 25000, needs: "bachelor", minSmarts: 45, grants: "law" },
  medical: { label: "Medical school", years: 4, tuition: 30000, needs: "bachelor", minSmarts: 60, grants: "medical" },
  academy: { label: "Police academy", years: 1, tuition: 0, needs: "highschool", minFitness: 40, grants: "police" },
};

export type Power = "arrest" | "law" | "treat" | "train" | "tutor";
export interface JobDef {
  titles: string[];
  salary: number;
  minAge: number;
  degree?: Degree;
  stat?: [StatKey, number];
  /** No criminal record allowed. */
  clean?: boolean;
  partTime?: boolean;
  power?: Power;
}
export const JOBS: Record<string, JobDef> = {
  fastfood: { titles: ["Fry Cook", "Shift Lead", "Store Manager"], salary: 19000, minAge: 15, partTime: true },
  barista: { titles: ["Barista", "Head Barista", "Café Owner"], salary: 21000, minAge: 15, partTime: true },
  retail: { titles: ["Cashier", "Floor Supervisor", "Regional Manager"], salary: 23000, minAge: 16, partTime: true },
  mechanic: { titles: ["Apprentice Mechanic", "Mechanic", "Garage Owner"], salary: 36000, minAge: 17 },
  trainer: { titles: ["Gym Trainer", "Personal Trainer", "Fitness Mogul"], salary: 38000, minAge: 18, stat: ["fitness", 60], power: "train" },
  model: { titles: ["Catalog Model", "Runway Model", "Supermodel"], salary: 50000, minAge: 16, stat: ["looks", 75] },
  musician: { titles: ["Busker", "Session Musician", "Rock Star"], salary: 18000, minAge: 16 },
  firefighter: { titles: ["Firefighter", "Lieutenant", "Fire Chief"], salary: 48000, minAge: 18, stat: ["fitness", 55], degree: "highschool" },
  teacher: { titles: ["Teacher", "Head of Year", "Principal"], salary: 46000, minAge: 21, degree: "bachelor", clean: true, power: "tutor" },
  nurse: { titles: ["Nurse", "Charge Nurse", "Head Nurse"], salary: 62000, minAge: 21, degree: "bachelor" },
  accountant: { titles: ["Junior Accountant", "Accountant", "CFO"], salary: 64000, minAge: 21, degree: "bachelor", stat: ["smarts", 50] },
  engineer: { titles: ["Junior Developer", "Software Engineer", "CTO"], salary: 92000, minAge: 21, degree: "bachelor", stat: ["smarts", 65] },
  police: { titles: ["Officer", "Detective", "Police Chief"], salary: 52000, minAge: 19, degree: "police", clean: true, power: "arrest" },
  lawyer: { titles: ["Associate", "Senior Associate", "Partner", "Judge"], salary: 90000, minAge: 24, degree: "law", clean: true, power: "law" },
  doctor: { titles: ["Resident", "Doctor", "Chief of Surgery"], salary: 140000, minAge: 26, degree: "medical", clean: true, power: "treat" },
};

export interface ShopItem {
  name: string;
  price: number;
  blurb: string;
}
export const SHOP: Record<string, ShopItem> = {
  laptop: { name: "Laptop", price: 1200, blurb: "+smarts each year" },
  guitar: { name: "Guitar", price: 600, blurb: "+happiness, musicians play better" },
  dog: { name: "Dog", price: 400, blurb: "+happiness each year" },
  bike: { name: "Bicycle", price: 500, blurb: "+fitness each year" },
  usedcar: { name: "Used car", price: 6000, blurb: "+happiness" },
  newcar: { name: "New car", price: 32000, blurb: "+happiness, +looks" },
  supercar: { name: "Supercar", price: 250000, blurb: "huge flex" },
  watch: { name: "Gold watch", price: 9000, blurb: "+looks, holds value" },
  condo: { name: "Condo", price: 160000, blurb: "no more rent; grows in value" },
  mansion: { name: "Mansion", price: 1500000, blurb: "no rent, very happy, grows in value" },
};
const HOMES = ["condo", "mansion"];
const APPRECIATES: Record<string, number> = { condo: 0.04, mansion: 0.05, watch: 0.02 };
const DEPRECIATES: Record<string, number> = { usedcar: 0.12, newcar: 0.12, supercar: 0.08, laptop: 0.3, bike: 0.15, guitar: 0.05, dog: 0 };

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface Item {
  id: string;
  kind: string;
  value: number;
}

export type RelStatus = "none" | "dating" | "engaged" | "married" | "ex";

export interface Rel {
  score: number;
  status: RelStatus;
}

export interface LegalCase {
  charge: string;
  bail: number;
  bailed: boolean;
  defender: number | null;
  prosecutor: number | null;
}

export interface PendingEvent {
  id: string;
  title: string;
  text: string;
  options: string[];
  /** For a judge: whose trial it is. */
  defendant?: number;
}

export interface Person {
  seat: number;
  name: string;
  age: number;
  alive: boolean;
  death: string | null;
  stats: Record<StatKey, number>;
  karma: number;
  money: number;
  energy: number;
  ready: boolean;
  school: { kind: SchoolKind; yearsLeft: number; grade: number } | null;
  degrees: Degree[];
  job: { id: string; level: number; performance: number; years: number } | null;
  record: string[];
  wanted: number;
  lastCrime: string | null;
  legal: LegalCase | null;
  prison: { yearsLeft: number; charge: string } | null;
  belt: number;
  beltProgress: number;
  items: Item[];
  children: string[];
  rel: Record<number, Rel>;
  events: PendingEvent[];
  /** Newest first: what's happened to this person lately. */
  feed: string[];
  counters: Record<string, number>;
  achievements: string[];
  /** Highest net worth reached. */
  peakWorth: number;
}

export type RequestKind =
  | "befriend"
  | "hangout"
  | "askout"
  | "propose"
  | "marry"
  | "baby"
  | "join"
  | "gamble"
  | "heist"
  | "trade"
  | "defend"
  | "appeal"
  | "escape"
  | "treat"
  | "train"
  | "tutor";

export interface LifeRequest {
  id: string;
  from: number;
  to: number;
  kind: RequestKind;
  /** Activity or crime id, for join/heist. */
  what?: string;
  amount?: number;
  itemId?: string;
}

export interface LogEntry {
  id: number;
  year: number;
  seat: number | null;
  text: string;
  tone: "good" | "bad" | "love" | "crime" | "info";
}

export interface LifeState {
  phase: "setup" | "play" | "over";
  year: number;
  startAge: number;
  people: Person[];
  requests: LifeRequest[];
  log: LogEntry[];
  nextId: number;
  /** Years played. */
  turns: number;
}

type Rand = () => number;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));
const between = (r: Rand, lo: number, hi: number) => Math.floor(lo + r() * (hi - lo + 1));
const pick = <T,>(r: Rand, xs: T[]): T => xs[Math.floor(r() * xs.length)];
export const money$ = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;

function bump(p: Person, stat: StatKey, by: number) {
  p.stats[stat] = clamp(p.stats[stat] + by);
}

function count(p: Person, key: string, by = 1) {
  p.counters[key] = (p.counters[key] ?? 0) + by;
}

function tell(p: Person, text: string) {
  p.feed.unshift(text);
  if (p.feed.length > 8) p.feed.length = 8;
}

function log(s: LifeState, text: string, tone: LogEntry["tone"] = "info", seat: number | null = null) {
  s.log.unshift({ id: s.nextId++, year: s.year, seat, text, tone });
  if (s.log.length > 60) s.log.length = 60;
}

/** Read a relationship without creating one. */
export function relOf(s: LifeState, a: number, b: number): Rel {
  return s.people[a].rel[b] ?? { score: 0, status: "none" };
}

/** The live, writable record: always created on both sides at once. */
function relMut(s: LifeState, a: number, b: number): Rel {
  if (!s.people[a].rel[b] || !s.people[b].rel[a]) {
    s.people[a].rel[b] = { score: 0, status: "none" };
    s.people[b].rel[a] = { score: 0, status: "none" };
  }
  return s.people[a].rel[b];
}

/** Relationships are symmetric: change both sides together. */
function relBump(s: LifeState, a: number, b: number, by: number) {
  const x = relMut(s, a, b);
  const y = relMut(s, b, a);
  x.score = clamp(x.score + by, -100, 100);
  y.score = x.score;
}

function setStatus(s: LifeState, a: number, b: number, status: RelStatus) {
  relMut(s, a, b).status = status;
  relMut(s, b, a).status = status;
}

export function relLabel(r: Rel | undefined): string {
  if (!r) return "Stranger";
  if (r.status === "married") return "Married";
  if (r.status === "engaged") return "Engaged";
  if (r.status === "dating") return "Dating";
  if (r.score <= -60) return "Sworn enemy";
  if (r.score <= -30) return "Enemy";
  if (r.score < -5) return "Rival";
  if (r.score >= 75) return r.status === "ex" ? "Ex, best friend" : "Best friend";
  if (r.score >= 35) return r.status === "ex" ? "Ex, friend" : "Friend";
  if (r.score >= 10) return r.status === "ex" ? "Ex" : "Acquaintance";
  return r.status === "ex" ? "Ex" : "Stranger";
}

export function partnerOf(s: LifeState, seat: number): number | null {
  const p = s.people[seat];
  for (const [other, r] of Object.entries(p.rel)) {
    if ((r.status === "dating" || r.status === "engaged" || r.status === "married") && s.people[Number(other)].alive) return Number(other);
  }
  return null;
}

export const isFree = (p: Person) => p.alive && !p.prison && !(p.legal && !p.legal.bailed);
export const locked = (p: Person) => p.alive && (!!p.prison || (!!p.legal && !p.legal.bailed));

export function jobTitle(p: Person): string | null {
  if (!p.job) return null;
  const def = JOBS[p.job.id];
  return def.titles[Math.min(p.job.level, def.titles.length - 1)];
}

export function salaryOf(p: Person): number {
  if (!p.job) return 0;
  const def = JOBS[p.job.id];
  let pay = def.salary * (1 + 0.45 * p.job.level);
  if (p.job.id === "musician" && p.job.level >= 2) pay *= 4;
  if (p.job.id === "model") pay *= 0.6 + p.stats.looks / 100;
  return Math.round(pay);
}

export function power(p: Person): Power | null {
  return p.job ? JOBS[p.job.id].power ?? null : null;
}

export const isJudge = (p: Person) => p.job?.id === "lawyer" && p.job.level >= 3;

export function netWorth(p: Person): number {
  return p.money + p.items.reduce((n, i) => n + i.value, 0);
}

export function stageOf(age: number): string {
  if (age < 3) return "Baby";
  if (age < 13) return "Child";
  if (age < 18) return "Teen";
  if (age < 30) return "Young adult";
  if (age < 60) return "Adult";
  return "Senior";
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function newPerson(seat: number, name: string, startAge: number, r: Rand): Person {
  const p: Person = {
    seat,
    name,
    age: startAge,
    alive: true,
    death: null,
    stats: {
      health: between(r, 70, 100),
      happiness: between(r, 55, 90),
      smarts: between(r, 20, 85),
      looks: between(r, 20, 90),
      fitness: between(r, 20, 60),
    },
    karma: 50,
    money: startAge >= 18 ? between(r, 500, 4000) : 0,
    energy: ENERGY_PER_YEAR,
    ready: false,
    school: null,
    degrees: [],
    job: null,
    record: [],
    wanted: 0,
    lastCrime: null,
    legal: null,
    prison: null,
    belt: 0,
    beltProgress: 0,
    items: [],
    children: [],
    rel: {},
    events: [],
    feed: [],
    counters: {},
    achievements: [],
    peakWorth: 0,
  };
  if (startAge >= 18) p.degrees.push("highschool");
  else if (startAge >= 5) p.school = { kind: "school", yearsLeft: 18 - startAge, grade: 60 };
  tell(p, startAge === 0 ? `${name} was born. Welcome to the world!` : `${name} is ${startAge}, out of school and ready for anything.`);
  return p;
}

export function newLife(names: string[], r: Rand, startAge = 18, year = 2026): LifeState {
  const s: LifeState = {
    phase: "setup",
    year,
    startAge,
    people: names.map((n, i) => newPerson(i, n, startAge, r)),
    requests: [],
    log: [],
    nextId: 1,
    turns: 0,
  };
  return s;
}

/** Before the first year: player 1 can still change the starting age. */
export function setStartAge(s: LifeState, startAge: number, r: Rand): LifeState {
  if (s.phase !== "setup") return s;
  return newLife(
    s.people.map((p) => p.name),
    r,
    startAge,
    s.year,
  );
}

export function begin(s: LifeState): LifeState {
  if (s.phase !== "setup") return s;
  const n = structuredClone(s);
  n.phase = "play";
  log(n, n.startAge === 0 ? `${n.people.length} babies were born in ${n.year}. Their lives begin.` : `${n.people.length} eighteen-year-olds set out into the world.`, "info");
  return n;
}

// ---------------------------------------------------------------------------
// What can this person do right now?
// ---------------------------------------------------------------------------

export function activityOk(p: Person, id: string): string | null {
  const a = ACTIVITIES[id];
  if (!a) return "Unknown";
  if (!p.alive) return "Dead";
  if (p.age < a.minAge) return `Age ${a.minAge}+`;
  if (locked(p) && !a.inside) return "Not from a cell";
  if (p.energy < 1) return "Out of energy";
  if (a.cost > 0 && a.cost > p.money) return `Needs ${money$(a.cost)}`;
  if (id === "casino" && p.money < 500) return "Needs $500";
  if (id === "play" && p.age >= 13) return "Too old";
  return null;
}

export function crimeOk(p: Person, id: string): string | null {
  const c = CRIMES[id];
  if (!c || id === "assault" || id === "escape") return "Unknown";
  if (p.age < c.minAge) return `Age ${c.minAge}+`;
  if (locked(p)) return "Not from a cell";
  if (p.energy < 1) return "Out of energy";
  return null;
}

export function jobOk(p: Person, id: string): string | null {
  const j = JOBS[id];
  if (!j) return "Unknown";
  if (locked(p)) return "Not from a cell";
  if (p.age < j.minAge) return `Age ${j.minAge}+`;
  if (j.degree && !p.degrees.includes(j.degree)) return `Needs: ${DEGREE_LABEL[j.degree]}`;
  if (j.stat && p.stats[j.stat[0]] < j.stat[1]) return `Needs ${STAT_LABEL[j.stat[0]]} ${j.stat[1]}`;
  if (j.clean && p.record.length > 0) return "Criminal record";
  if (p.school && p.school.kind !== "school" && !j.partTime) return "Full-time student";
  if (p.school?.kind === "school" && !j.partTime) return "Still in school";
  if (p.job?.id === id) return "Already working here";
  if (p.energy < 1) return "Out of energy";
  return null;
}

export function schoolOk(p: Person, kind: SchoolKind): string | null {
  const d = SCHOOLS[kind];
  if (kind === "school") return "Unknown";
  if (locked(p)) return "Not from a cell";
  if (p.age < 17) return "Age 17+";
  if (p.school) return "Already enrolled";
  if (d.grants && p.degrees.includes(d.grants)) return "Already graduated";
  if (d.needs && !p.degrees.includes(d.needs)) return `Needs: ${DEGREE_LABEL[d.needs]}`;
  if (d.minSmarts && p.stats.smarts < d.minSmarts) return `Needs Smarts ${d.minSmarts}`;
  if (d.minFitness && p.stats.fitness < d.minFitness) return `Needs Fitness ${d.minFitness}`;
  if (kind === "academy" && p.record.length > 0) return "Criminal record";
  if (p.energy < 1) return "Out of energy";
  return null;
}

export function buyOk(p: Person, kind: string): string | null {
  const item = SHOP[kind];
  if (!item) return "Unknown";
  if (locked(p)) return "Not from a cell";
  if (p.age < 16) return "Age 16+";
  if (p.money < item.price) return `Needs ${money$(item.price)}`;
  if (p.items.filter((i) => i.kind === kind).length >= 2) return "You have plenty";
  return null;
}

/** Player-to-player options, with a reason when one isn't available. */
export interface Interaction {
  id: string;
  label: string;
  why: string | null;
  /** A request they have to accept. */
  ask: boolean;
}

export function interactions(s: LifeState, from: number, to: number): Interaction[] {
  const me = s.people[from];
  const them = s.people[to];
  const r = relOf(s, from, to);
  const out: Interaction[] = [];
  const both = me.alive && them.alive;
  const free = isFree(me) && isFree(them);
  const adult = me.age >= 16 && them.age >= 16;
  const pending = (kind: RequestKind) => s.requests.some((q) => q.from === from && q.to === to && q.kind === kind);
  const add = (id: string, label: string, why: string | null, ask: boolean) => {
    let reason = why;
    if (!reason && !both) reason = them.alive ? "You're gone" : "They've passed away";
    if (!reason && me.energy < 1 && id !== "breakup" && id !== "bail" && !id.startsWith("gift")) reason = "Out of energy";
    out.push({ id, label, why: reason, ask });
  };
  const partner = partnerOf(s, from);
  const theirPartner = partnerOf(s, to);

  add("befriend", "Try to be friends", r.score >= 35 ? "Already friends" : pending("befriend") ? "Asked already" : !free ? "Not while locked up" : null, true);
  add("hangout", "Hang out", !free ? "Not while locked up" : pending("hangout") ? "Asked already" : null, true);
  for (const [id, a] of Object.entries(ACTIVITIES)) {
    if (!a.joint) continue;
    const reason = activityOk(me, id) ?? (them.age < a.minAge ? `They're too young` : null) ?? (!free ? "Not while locked up" : null);
    if (id === "play" && (me.age >= 13 || them.age >= 13)) continue;
    add(`join:${id}`, `Invite: ${a.label}`, reason, true);
  }
  add("compliment", "Compliment", null, false);
  add("insult", "Insult", null, false);
  add("fight", "Pick a fight", !free ? "Not while locked up" : me.age < 8 ? "Too young" : null, false);
  for (const amount of [100, 1000, 10000]) {
    add(`gift:${amount}`, `Give ${money$(amount)}`, me.money < amount ? "Can't afford it" : null, false);
  }
  add(
    "gamble",
    "Bet $1,000 on a coin flip",
    me.age < 18 || them.age < 18 ? "18+" : me.money < 1000 ? "Needs $1,000" : them.money < 1000 ? "They can't cover it" : !free ? "Not while locked up" : null,
    true,
  );
  for (const [id, c] of Object.entries(CRIMES)) {
    if (!c.joint) continue;
    add(`heist:${id}`, `Crime together: ${c.label}`, me.age < c.minAge || them.age < c.minAge ? `Both ${c.minAge}+` : !free ? "Not while locked up" : null, true);
  }

  // Romance.
  if (r.status === "none" || r.status === "ex") {
    add("askout", "Ask them out", !adult ? "Both 16+" : partner !== null ? "You're taken" : theirPartner !== null ? "They're taken" : r.score <= -30 ? "They can't stand you" : pending("askout") ? "Asked already" : null, true);
  }
  if (r.status === "dating") add("propose", "Propose", me.age < 18 || them.age < 18 ? "Both 18+" : me.money < 3000 ? "Ring costs $3,000" : null, true);
  if (r.status === "engaged") add("marry", "Get married ($10,000 wedding)", me.money < 10000 ? "Needs $10,000" : null, true);
  if (r.status === "married" || r.status === "dating" || r.status === "engaged") {
    add("baby", "Try for a baby", me.age > 50 || them.age > 50 || me.age < 18 || them.age < 18 ? "Not now" : !free ? "Not while locked up" : null, true);
    add("breakup", r.status === "married" ? "Divorce" : "Break up", null, false);
  }

  // Money and things.
  for (const item of me.items) {
    for (const price of [...new Set([0, Math.round(item.value * 0.5), item.value])]) {
      add(`trade:${item.id}:${price}`, `${price === 0 ? "Give" : "Sell"} your ${SHOP[item.kind].name}${price ? ` for ${money$(price)}` : ""}`, them.money < price ? "They can't afford it" : null, true);
    }
  }

  // Locked up.
  if (them.legal && !them.legal.bailed) {
    add("bail", `Post bail (${money$(them.legal.bail)})`, me.money < them.legal.bail ? "Can't afford it" : locked(me) ? "You're locked up yourself" : null, false);
  }
  if (locked(me) && locked(them)) add("escape", "Break out together", null, true);

  // Job powers.
  const pw = power(me);
  if (pw === "arrest" && from !== to) {
    add("arrest", "Arrest them", them.wanted <= 0 ? "They're not wanted" : !isFree(them) ? "Already in custody" : locked(me) ? "You're locked up" : null, false);
  }
  if (pw === "law") {
    if (them.legal) {
      add("defend", "Offer to defend them in court", them.legal.defender !== null ? "They have a lawyer" : them.legal.prosecutor === from ? "You're prosecuting" : null, true);
      add("prosecute", "Prosecute them", them.legal.prosecutor !== null ? "Someone already is" : them.legal.defender === from ? "You're their lawyer" : null, false);
    }
    if (them.prison) add("appeal", "File an appeal for them", null, true);
  }
  if (pw === "treat") add("treat", "Treat them (free checkup)", !free ? "Not while locked up" : null, true);
  if (pw === "train") add("train", "Personal training session", !free ? "Not while locked up" : null, true);
  if (pw === "tutor") add("tutor", "Tutor them", !free ? "Not while locked up" : null, true);
  return out;
}

// ---------------------------------------------------------------------------
// Doing things
// ---------------------------------------------------------------------------

/** Run an activity for one person. `together` is the friend they did it with. */
function doActivity(s: LifeState, p: Person, id: string, r: Rand, together: Person | null) {
  const a = ACTIVITIES[id];
  const boost = together ? 1.35 : 1;
  const w = together ? ` with ${together.name}` : "";
  p.money -= a.cost;
  switch (id) {
    case "play":
      bump(p, "happiness", 6 * boost);
      tell(p, `Played${w}. Fun!`);
      break;
    case "gym": {
      const gain = between(r, 3, 7) * boost;
      bump(p, "fitness", gain);
      bump(p, "health", 2);
      if (p.stats.fitness >= 90) bump(p, "looks", 1);
      tell(p, `Worked out${w}. Fitness +${Math.round(gain)}.`);
      count(p, "gym");
      break;
    }
    case "martial": {
      bump(p, "fitness", 3 * boost);
      p.beltProgress += together ? 2 : 1;
      if (p.beltProgress >= SESSIONS_PER_BELT && p.belt < BELTS.length - 1) {
        p.beltProgress = 0;
        p.belt += 1;
        tell(p, `Earned a ${BELTS[p.belt]} belt${w}!`);
        if (p.belt === BELTS.length - 1) log(s, `${p.name} earned a black belt.`, "good", p.seat);
      } else tell(p, `Trained at the dojo${w}. ${BELTS[p.belt]} belt.`);
      break;
    }
    case "meditate":
      bump(p, "happiness", 5 * boost);
      bump(p, "health", 2);
      p.karma = clamp(p.karma + 2);
      tell(p, `Meditated${w}. Calm.`);
      break;
    case "walk": {
      bump(p, "health", 3 * boost);
      bump(p, "happiness", 3 * boost);
      const roll = r();
      if (roll < 0.08) {
        const found = between(r, 5, 200);
        p.money += found;
        tell(p, `Went for a walk${w} and found ${money$(found)} on the sidewalk.`);
      } else if (roll < 0.12) {
        bump(p, "health", -8);
        tell(p, `Went for a walk${w}, tripped on a curb and sprained an ankle.`);
      } else tell(p, `Went for a walk${w}. Fresh air.`);
      break;
    }
    case "read": {
      const gain = between(r, 2, 5) * boost;
      bump(p, "smarts", gain);
      if (p.school) p.school.grade = clamp(p.school.grade + 6);
      tell(p, `Read at the library${w}. Smarts +${Math.round(gain)}.`);
      break;
    }
    case "family":
      bump(p, "happiness", 5);
      tell(p, p.children.length ? `Spent time with family, ${p.children.slice(0, 2).join(" and ")} included.` : "Spent time with family.");
      break;
    case "volunteer":
      p.karma = clamp(p.karma + 6);
      bump(p, "happiness", 4 * boost);
      tell(p, `Volunteered at the shelter${w}. Karma up.`);
      count(p, "volunteer");
      break;
    case "club": {
      bump(p, "happiness", 8 * boost);
      const roll = r();
      if (roll < 0.1) {
        bump(p, "health", -10);
        tell(p, `Big night out${w}. Woke up feeling terrible.`);
      } else if (roll < 0.16) {
        p.money -= 300;
        tell(p, `Night out${w}. Somebody lifted your wallet: -$300.`);
      } else tell(p, `Danced all night${w}.`);
      count(p, "club");
      break;
    }
    case "salon":
      bump(p, "looks", between(r, 2, 5));
      tell(p, `Fresh look from the salon${w}.`);
      break;
    case "doctor": {
      const healed = between(r, 10, 25);
      bump(p, "health", healed);
      tell(p, `Saw a doctor. Health +${healed}.`);
      break;
    }
    case "surgery":
      if (r() < 0.8) {
        bump(p, "looks", between(r, 12, 25));
        tell(p, "Plastic surgery went well. Looking sharp.");
      } else {
        bump(p, "looks", -between(r, 10, 20));
        bump(p, "happiness", -10);
        tell(p, "The surgery was botched. Yikes.");
        log(s, `${p.name}'s plastic surgery went badly wrong.`, "bad", p.seat);
      }
      break;
    case "vacation":
      bump(p, "happiness", 15 * boost);
      bump(p, "health", 4);
      tell(p, `Took a vacation${w}. Bliss.`);
      count(p, "vacations");
      break;
    case "casino":
      if (r() < 0.47) {
        p.money += 500;
        count(p, "casinoWon", 500);
        tell(p, "Red! Won $500 at the casino.");
      } else {
        p.money -= 500;
        count(p, "casinoWon", -500);
        tell(p, "Black. Lost $500 at the casino.");
      }
      break;
    case "lottery":
      if (r() < 0.002) {
        p.money += 2_000_000;
        tell(p, "THE LOTTERY! Won $2,000,000!");
        log(s, `${p.name} won the lottery: $2,000,000!`, "good", p.seat);
        count(p, "lottery");
      } else tell(p, "Lottery ticket: not a winner.");
      break;
  }
}

/** Try a crime. Returns whether they got away with it. */
function commitCrime(s: LifeState, crew: Person[], id: string, r: Rand) {
  const c = CRIMES[id];
  const team = crew.length > 1;
  let chance = c.catch;
  const avg = (k: StatKey) => crew.reduce((n, p) => n + p.stats[k], 0) / crew.length;
  chance -= avg("smarts") / 500 + avg("fitness") / 500;
  if (team) chance *= 0.75;
  if (id === "fraud") chance -= avg("smarts") / 300;
  chance = Math.max(0.05, Math.min(0.9, chance));
  const names = crew.map((p) => p.name).join(" and ");
  for (const p of crew) {
    p.karma = clamp(p.karma + c.karma);
    count(p, "crimes");
    if (team) count(p, "heists");
    p.lastCrime = id;
  }
  if (r() < chance) {
    for (const p of crew) arrest(s, p, id, team ? `Caught trying to ${c.label.toLowerCase()} with ${crew.filter((q) => q !== p).map((q) => q.name).join(", ")}` : `Caught trying to ${c.label.toLowerCase()}`);
    log(s, `${names} got caught: ${c.label.toLowerCase()}.`, "crime", crew[0].seat);
    return false;
  }
  const loot = Math.round(between(r, c.loot[0], c.loot[1]) * (team ? 1.3 : 1));
  const share = Math.round(loot / crew.length);
  for (const p of crew) {
    p.money += share;
    p.wanted += 1;
    count(p, "loot", share);
    bump(p, "happiness", 3);
    tell(p, `${c.label}${team ? ` with ${crew.filter((q) => q !== p).map((q) => q.name).join(", ")}` : ""}: got away with ${money$(share)}. Now wanted by the police.`);
  }
  if (id === "bankjob" || loot > 20000) log(s, `Someone pulled off a ${c.label.toLowerCase()} worth ${money$(loot)}. Police are looking for suspects.`, "crime");
  return true;
}

function arrest(s: LifeState, p: Person, charge: string, why: string) {
  const c = CRIMES[charge];
  p.legal = { charge, bail: c.bail, bailed: false, defender: null, prosecutor: null };
  p.wanted = 0;
  count(p, "arrests");
  tell(p, `${why}. Arrested! Held until trial at year's end. Bail: ${money$(c.bail)}.`);
  // Anyone in a position to judge gets the case.
  for (const judge of s.people) {
    if (judge.seat !== p.seat && judge.alive && isJudge(judge) && !locked(judge)) {
      judge.events.push({
        id: `trial:${p.seat}`,
        title: `Your court: ${p.name}`,
        text: `${p.name} stands accused: ${c.label.toLowerCase()}. You're the judge.`,
        options: ["Guilty", "Not guilty"],
        defendant: p.seat,
      });
      tell(judge, `${p.name}'s case landed on your bench.`);
      break;
    }
  }
}

/** Decide a trial. A judge's word is final; otherwise it's down to the lawyers. */
function trial(s: LifeState, p: Person, r: Rand, verdict?: boolean) {
  const legal = p.legal!;
  const c = CRIMES[legal.charge];
  let guilty = verdict;
  if (guilty === undefined) {
    let chance = 0.6 + 0.08 * p.record.length;
    if (legal.prosecutor !== null) {
      const pros = s.people[legal.prosecutor];
      chance += 0.18 + 0.04 * (pros.job?.level ?? 0);
    }
    if (legal.defender !== null) {
      const def = s.people[legal.defender];
      chance -= 0.25 + 0.05 * (def.job?.level ?? 0) + def.stats.smarts / 1000;
    }
    guilty = r() < Math.max(0.05, Math.min(0.95, chance));
  }
  const lawyers = [legal.defender, legal.prosecutor].filter((x): x is number => x !== null).map((x) => s.people[x]);
  for (const l of lawyers) {
    if (l.job?.id === "lawyer") {
      const won = l.seat === legal.defender ? !guilty : guilty;
      l.job.performance = clamp(l.job.performance + (won ? 18 : -8));
      tell(l, `${won ? "Won" : "Lost"} ${p.name}'s case.`);
      count(l, won ? "casesWon" : "casesLost");
    }
  }
  p.legal = null;
  if (!guilty) {
    tell(p, `Found NOT GUILTY of ${c.label.toLowerCase()}. Free to go!`);
    // A judge's ruling is already in the news.
    if (verdict === undefined) log(s, `${p.name} was found not guilty.`, "good", p.seat);
    return;
  }
  p.record.push(legal.charge);
  let years = between(r, c.sentence[0], c.sentence[1]) + (p.record.length > 2 ? 1 : 0);
  if (years <= 0) {
    const fine = Math.round(c.bail / 2);
    p.money -= fine;
    tell(p, `Guilty of ${c.label.toLowerCase()}. Fined ${money$(fine)}.`);
    log(s, `${p.name} was found guilty and fined ${money$(fine)}.`, "crime", p.seat);
    return;
  }
  years = Math.min(years, 25);
  p.prison = { yearsLeft: years, charge: legal.charge };
  if (p.job) {
    tell(p, `Lost the job at ${JOBS[p.job.id].titles[0]} level.`);
    p.job = null;
  }
  if (p.school && p.school.kind !== "school") p.school = null;
  count(p, "prisonYears", years);
  tell(p, `GUILTY of ${c.label.toLowerCase()}. Sentenced to ${years} year${years === 1 ? "" : "s"} in prison.`);
  log(s, `${p.name} was sentenced to ${years} year${years === 1 ? "" : "s"} for ${c.label.toLowerCase()}.`, "crime", p.seat);
}

function free(p: Person) {
  p.prison = null;
  p.legal = null;
}

function tryEscape(s: LifeState, crew: Person[], r: Rand) {
  const team = crew.length > 1;
  let chance = (team ? 0.35 : 0.15) + crew.reduce((n, p) => n + p.stats.fitness / 600 + p.belt * 0.01, 0) / crew.length;
  chance = Math.min(0.7, chance);
  const names = crew.map((p) => p.name).join(" and ");
  if (r() < chance) {
    for (const p of crew) {
      free(p);
      p.wanted += 3;
      count(p, "escapes");
      tell(p, `ESCAPED${team ? ` with ${crew.filter((q) => q !== p).map((q) => q.name).join(", ")}` : ""}! On the run now: very wanted.`);
    }
    log(s, `JAILBREAK: ${names} escaped from custody!`, "crime", crew[0].seat);
  } else {
    for (const p of crew) {
      if (p.prison) p.prison.yearsLeft += 2;
      else if (p.legal) p.legal.bail *= 2;
      bump(p, "health", -8);
      tell(p, `Escape attempt failed. ${p.prison ? "Two more years added." : "Bail doubled."}`);
    }
    log(s, `${names} tried to break out and got caught.`, "crime", crew[0].seat);
  }
}

/** A punch thrown. The victim gets to decide whether to press charges. */
function fight(s: LifeState, a: Person, b: Person, r: Rand) {
  const power = (p: Person) => p.stats.fitness + p.belt * 9 + r() * 40;
  const aWins = power(a) >= power(b);
  const [winner, loser] = aWins ? [a, b] : [b, a];
  const hurt = between(r, 8, 25);
  bump(loser, "health", -hurt);
  bump(loser, "happiness", -6);
  bump(winner, "happiness", 3);
  count(winner, "fightsWon");
  relBump(s, a.seat, b.seat, -30);
  a.karma = clamp(a.karma - 6);
  tell(a, aWins ? `Picked a fight with ${b.name} and won.` : `Picked a fight with ${b.name} and got beaten up (health -${hurt}).`);
  tell(b, aWins ? `${a.name} attacked you! Health -${hurt}.` : `${a.name} attacked you, but you won the fight.`);
  log(s, `${a.name} picked a fight with ${b.name}. ${winner.name} won.`, "bad", a.seat);
  b.events.push({ id: `charges:${a.seat}`, title: "Press charges?", text: `${a.name} attacked you. Report it to the police?`, options: ["Press charges", "Let it go"] });
}

// ---------------------------------------------------------------------------
// Yearly events
// ---------------------------------------------------------------------------

interface EventDef {
  id: string;
  when: (p: Person, s: LifeState) => boolean;
  title: string;
  text: (p: Person) => string;
  options: string[];
  resolve: (s: LifeState, p: Person, choice: number, r: Rand) => string;
}

const EVENTS: EventDef[] = [
  {
    id: "wallet",
    when: (p) => p.age >= 8 && !locked(p),
    title: "Lost wallet",
    text: () => "You find a wallet on the bus with $300 in it.",
    options: ["Hand it in", "Keep the cash"],
    resolve: (_s, p, c) => {
      if (c === 0) {
        p.karma = clamp(p.karma + 8);
        bump(p, "happiness", 4);
        return "Handed the wallet in. The owner was overjoyed.";
      }
      p.money += 300;
      p.karma = clamp(p.karma - 8);
      return "Kept the $300. Nobody saw.";
    },
  },
  {
    id: "flu",
    when: (p) => p.age >= 1,
    title: "Under the weather",
    text: () => "You wake up with a nasty fever.",
    options: ["Rest up", "Push through it"],
    resolve: (_s, p, c, r) => {
      if (c === 0) {
        bump(p, "health", -3);
        if (p.job) p.job.performance = clamp(p.job.performance - 5);
        return "Rested for a week. Back on your feet.";
      }
      const hit = between(r, 5, 18);
      bump(p, "health", -hit);
      if (p.job) p.job.performance = clamp(p.job.performance + 4);
      return `Worked through the fever. Health -${hit}.`;
    },
  },
  {
    id: "invest",
    when: (p) => p.age >= 20 && p.money >= 5000 && !locked(p),
    title: "Hot tip",
    text: () => "A friend of a friend swears this startup is the next big thing. $5,000 to get in.",
    options: ["Invest $5,000", "Pass"],
    resolve: (s, p, c, r) => {
      if (c === 1) return "Passed on the startup.";
      p.money -= 5000;
      const roll = r();
      if (roll < 0.1) {
        p.money += 60000;
        log(s, `${p.name}'s startup bet paid off big: $60,000.`, "good", p.seat);
        return "The startup took off! Your $5,000 is now $60,000.";
      }
      if (roll < 0.45) {
        p.money += 10000;
        return "Modest win: your $5,000 doubled.";
      }
      return "The startup folded. $5,000 gone.";
    },
  },
  {
    id: "mugger",
    when: (p) => p.age >= 14 && !locked(p),
    title: "Mugging!",
    text: () => "A mugger corners you in an alley and demands your cash.",
    options: ["Fight back", "Hand it over", "Run"],
    resolve: (_s, p, c, r) => {
      if (c === 1) {
        const lost = Math.min(Math.max(p.money, 0), between(r, 50, 500));
        p.money -= lost;
        return `Handed over ${money$(lost)}. Shaken but safe.`;
      }
      if (c === 2) {
        if (r() < 0.4 + p.stats.fitness / 200) return "Outran the mugger!";
        bump(p, "health", -10);
        return "Tried to run, got tackled. Health -10.";
      }
      if (r() < 0.2 + p.belt * 0.1 + p.stats.fitness / 300) {
        p.karma = clamp(p.karma + 3);
        count(p, "fightsWon");
        return "Fought off the mugger. Hero!";
      }
      bump(p, "health", -18);
      return "Fought back and lost. Health -18.";
    },
  },
  {
    id: "talent",
    when: (p) => p.age >= 8 && p.age < 60 && !locked(p),
    title: "Talent show",
    text: () => "There's a talent show in town with a $2,000 prize.",
    options: ["Sing", "Do stand-up", "Skip it"],
    resolve: (s, p, c, r) => {
      if (c === 2) return "Skipped the talent show.";
      const skill = c === 0 ? p.stats.looks + (p.items.some((i) => i.kind === "guitar") ? 25 : 0) : p.stats.smarts;
      if (r() * 120 < skill) {
        p.money += 2000;
        bump(p, "happiness", 10);
        log(s, `${p.name} won the town talent show!`, "good", p.seat);
        return "WON the talent show! +$2,000.";
      }
      bump(p, "happiness", -5);
      return "Bombed at the talent show. Everyone saw.";
    },
  },
  {
    id: "stray",
    when: (p) => p.age >= 6 && !locked(p) && !p.items.some((i) => i.kind === "dog"),
    title: "A stray dog",
    text: () => "A scruffy dog follows you home and won't leave.",
    options: ["Adopt it", "Take it to the shelter"],
    resolve: (s, p, c) => {
      if (c === 0) {
        p.items.push({ id: `i${s.nextId++}`, kind: "dog", value: 0 });
        bump(p, "happiness", 8);
        return "Adopted the dog. Best friend acquired.";
      }
      p.karma = clamp(p.karma + 2);
      return "Took the dog to the shelter.";
    },
  },
  {
    id: "coworker",
    when: (p) => !!p.job,
    title: "Credit thief",
    text: () => "A coworker presented your work as their own in a big meeting.",
    options: ["Confront them", "Tell the boss", "Let it go"],
    resolve: (_s, p, c, r) => {
      if (c === 2) {
        bump(p, "happiness", -5);
        return "Let it go. It still stings.";
      }
      if (r() < 0.55) {
        p.job!.performance = clamp(p.job!.performance + 15);
        return c === 0 ? "Confronted them. They backed down and the boss noticed." : "The boss believed you. Big points.";
      }
      p.job!.performance = clamp(p.job!.performance - 10);
      return "It backfired. The boss thinks you're difficult.";
    },
  },
  {
    id: "headhunt",
    when: (p) => !!p.job && p.job.performance > 50,
    title: "Poached",
    text: () => "A rival company offers you the same job for 25% more if you ask for a raise and threaten to leave.",
    options: ["Ask for the raise", "Stay loyal"],
    resolve: (_s, p, c, r) => {
      if (c === 1) {
        p.job!.performance = clamp(p.job!.performance + 10);
        return "Stayed loyal. The boss appreciates it.";
      }
      if (r() < 0.6) {
        p.job!.level = Math.min(p.job!.level + 1, JOBS[p.job!.id].titles.length - 1);
        return `It worked! Promoted to ${jobTitle(p)}.`;
      }
      p.job = null;
      return "They called your bluff. You're out of a job.";
    },
  },
  {
    id: "scholarship",
    when: (p) => !!p.school && p.school.kind !== "school" && p.stats.smarts >= 60,
    title: "Scholarship",
    text: () => "Your grades caught the eye of the scholarship committee.",
    options: ["Accept"],
    resolve: (_s, p) => {
      p.money += 10000;
      return "Won a $10,000 scholarship.";
    },
  },
  {
    id: "inheritance",
    when: (p) => p.age >= 18,
    title: "Inheritance",
    text: () => "A great-aunt you never met left you something in her will.",
    options: ["Open the envelope"],
    resolve: (s, p, _c, r) => {
      const amount = pick(r, [500, 2000, 8000, 25000, 120000]);
      p.money += amount;
      if (amount >= 100000) log(s, `${p.name} inherited ${money$(amount)} from a mystery great-aunt.`, "good", p.seat);
      return `Inherited ${money$(amount)}.`;
    },
  },
  {
    id: "party",
    when: (p) => p.age >= 16 && p.age < 40 && !locked(p),
    title: "Wild party",
    text: () => "At a party, someone offers you a suspicious-looking drink.",
    options: ["Drink it", "No thanks"],
    resolve: (_s, p, c, r) => {
      if (c === 1) {
        p.karma = clamp(p.karma + 1);
        return "Turned it down. Good call.";
      }
      if (r() < 0.5) {
        bump(p, "happiness", 10);
        return "Best party ever!";
      }
      bump(p, "health", -15);
      return "Ended up in the ER. Health -15.";
    },
  },
  {
    id: "jury",
    when: (p) => p.age >= 18 && !locked(p),
    title: "Jury duty",
    text: () => "You've been summoned for jury duty.",
    options: ["Serve", "Dodge it ($1,000 fine)"],
    resolve: (_s, p, c) => {
      if (c === 0) {
        p.karma = clamp(p.karma + 4);
        bump(p, "smarts", 2);
        return "Served on a jury. Justice was done.";
      }
      p.money -= 1000;
      return "Dodged jury duty and paid the fine.";
    },
  },
  {
    id: "loan",
    when: (p) => p.age >= 18 && p.money >= 1000 && !locked(p),
    title: "Old friend in trouble",
    text: () => "An old school friend asks to borrow $1,000. They swear they'll pay it back.",
    options: ["Lend it", "Say no"],
    resolve: (_s, p, c, r) => {
      if (c === 1) return "Said no to the loan.";
      p.money -= 1000;
      p.karma = clamp(p.karma + 3);
      if (r() < 0.5) {
        p.money += 1500;
        return "They paid you back, with interest: +$1,500.";
      }
      return "Never saw that $1,000 again.";
    },
  },
  {
    id: "midlife",
    when: (p) => p.age >= 40 && p.age <= 55 && !locked(p),
    title: "Midlife crisis",
    text: () => "You catch yourself staring at sports cars and motorcycle ads.",
    options: ["Buy a flashy car ($32,000)", "Go on a retreat ($2,000)", "Ignore it"],
    resolve: (s, p, c) => {
      if (c === 0 && p.money >= 32000) {
        p.money -= 32000;
        p.items.push({ id: `i${s.nextId++}`, kind: "newcar", value: 32000 });
        bump(p, "happiness", 12);
        return "Bought a shiny new car. Midlife crisis: handled.";
      }
      if (c === 1 && p.money >= 2000) {
        p.money -= 2000;
        bump(p, "happiness", 10);
        bump(p, "health", 5);
        return "Went on a retreat. Feel like a new person.";
      }
      bump(p, "happiness", -6);
      return "Ignored it. The feeling lingers.";
    },
  },
  {
    id: "viral",
    when: (p) => p.age >= 12 && p.age < 50,
    title: "Gone viral",
    text: () => "A video of you tripping over a goose is blowing up online.",
    options: ["Lean into it", "Get it taken down"],
    resolve: (s, p, c, r) => {
      if (c === 1) return "Got the video taken down. Phew.";
      if (r() < 0.4) {
        p.money += 8000;
        log(s, `${p.name} became a meme and made $8,000 from it.`, "good", p.seat);
        return "Leaned in: brand deals worth $8,000!";
      }
      bump(p, "happiness", -8);
      return "The internet was cruel. Happiness -8.";
    },
  },
  {
    id: "riot",
    when: (p) => !!p.prison,
    title: "Yard trouble",
    text: () => "A gang in the yard wants you to carry contraband for them.",
    options: ["Do it", "Refuse", "Report them"],
    resolve: (_s, p, c, r) => {
      if (c === 0) {
        if (r() < 0.5) {
          p.money += 500;
          return "Made $500 smuggling. Don't tell anyone.";
        }
        p.prison!.yearsLeft += 1;
        return "Caught with contraband: +1 year.";
      }
      if (c === 2) {
        if (r() < 0.5 && p.prison!.yearsLeft > 1) {
          p.prison!.yearsLeft -= 1;
          return "The warden took a year off your sentence.";
        }
        bump(p, "health", -15);
        return "The gang found out who talked. Health -15.";
      }
      if (r() < 0.4) {
        bump(p, "health", -10);
        return "Refused. They roughed you up.";
      }
      return "Refused. They respected it.";
    },
  },
  {
    id: "accident",
    when: (p) => p.age >= 16 && p.items.some((i) => i.kind.endsWith("car")),
    title: "Fender bender",
    text: () => "Someone rear-ends your car at a red light.",
    options: ["Sue them", "Settle it friendly"],
    resolve: (_s, p, c, r) => {
      if (c === 1) {
        p.karma = clamp(p.karma + 2);
        return "Swapped insurance details. All good.";
      }
      if (r() < 0.5) {
        p.money += 15000;
        return "Sued and won $15,000.";
      }
      p.money -= 4000;
      return "Sued and lost. Legal fees: $4,000.";
    },
  },
  {
    id: "haunted",
    when: (p) => p.age >= 10 && p.age < 30 && !locked(p),
    title: "The haunted house",
    text: () => "Friends dare you to spend the night in the old house on the hill.",
    options: ["Go in", "Chicken out"],
    resolve: (_s, p, c, r) => {
      if (c === 1) {
        bump(p, "happiness", -2);
        return "Chickened out. They'll never let you forget it.";
      }
      if (r() < 0.15) {
        p.money += 3000;
        return "Found an old jewelry box in the attic: +$3,000.";
      }
      bump(p, "happiness", 4);
      return "Made it through the night. Legend.";
    },
  },
  {
    id: "checkup",
    when: (p) => p.age >= 45,
    title: "Doctor's warning",
    text: () => "Your doctor wants you to start taking your health seriously.",
    options: ["Change your diet", "Ignore the doctor"],
    resolve: (_s, p, c) => {
      if (c === 0) {
        bump(p, "health", 8);
        bump(p, "happiness", -2);
        return "Cut back on fries. Health +8.";
      }
      bump(p, "health", -6);
      return "Ignored the doctor. Health -6.";
    },
  },
];

/** Answer the oldest event in this person's queue. */
function answerEvent(s: LifeState, p: Person, choice: number, r: Rand) {
  const ev = p.events.shift();
  if (!ev) return;
  if (ev.id.startsWith("trial:")) {
    const d = s.people[ev.defendant!];
    if (!d.legal || !d.alive) return tell(p, "That case was already closed.");
    count(p, "trialsJudged");
    log(s, `Judge ${p.name} found ${d.name} ${choice === 0 ? "GUILTY" : "not guilty"}.`, choice === 0 ? "crime" : "good", p.seat);
    trial(s, d, r, choice === 0);
    return;
  }
  if (ev.id.startsWith("charges:")) {
    const attacker = s.people[Number(ev.id.slice(8))];
    if (choice === 0 && attacker.alive && isFree(attacker)) {
      attacker.lastCrime = "assault";
      arrest(s, attacker, "assault", `${p.name} pressed charges for assault`);
      log(s, `${p.name} pressed charges. ${attacker.name} was arrested for assault.`, "crime", p.seat);
      return tell(p, `Pressed charges against ${attacker.name}.`);
    }
    return tell(p, choice === 0 ? `${attacker.name} is already in custody.` : `Let it go with ${attacker.name}.`);
  }
  const def = EVENTS.find((e) => e.id === ev.id);
  if (!def) return;
  // Life moved on since it came up (released, fired, broke): let it go.
  if (!def.when(p, s)) return tell(p, `${def.title}: that moment has passed.`);
  tell(p, def.resolve(s, p, Math.min(choice, def.options.length - 1), r));
}

// ---------------------------------------------------------------------------
// The action dispatcher
// ---------------------------------------------------------------------------

function request(s: LifeState, from: Person, to: Person, kind: RequestKind, extra: Partial<LifeRequest> = {}) {
  if (s.requests.some((q) => q.from === from.seat && q.to === to.seat && q.kind === kind && q.what === extra.what && q.itemId === extra.itemId)) return;
  s.requests.push({ id: `r${s.nextId++}`, from: from.seat, to: to.seat, kind, ...extra });
  tell(from, `Asked ${to.name}: ${requestLabel(s, s.requests[s.requests.length - 1], "from")}. Waiting for an answer.`);
}

export function requestLabel(s: LifeState, q: LifeRequest, side: "to" | "from" = "to"): string {
  const from = s.people[q.from].name;
  switch (q.kind) {
    case "befriend":
      return side === "to" ? `${from} wants to be friends` : "be friends";
    case "hangout":
      return side === "to" ? `${from} wants to hang out` : "hang out";
    case "askout":
      return side === "to" ? `${from} is asking you out!` : "go on a date";
    case "propose":
      return side === "to" ? `${from} is proposing! 💍` : "marry me?";
    case "marry":
      return side === "to" ? `${from} wants to have the wedding` : "have the wedding";
    case "baby":
      return side === "to" ? `${from} wants to try for a baby` : "try for a baby";
    case "join":
      return side === "to" ? `${from} invites you: ${ACTIVITIES[q.what!].label}` : ACTIVITIES[q.what!].label.toLowerCase();
    case "gamble":
      return side === "to" ? `${from} bets you $1,000 on a coin flip` : "a $1,000 coin flip";
    case "heist":
      return side === "to" ? `${from} wants to pull a job: ${CRIMES[q.what!].label}` : `crime: ${CRIMES[q.what!].label.toLowerCase()}`;
    case "trade": {
      const item = s.people[q.from].items.find((i) => i.id === q.itemId);
      const name = item ? SHOP[item.kind].name : "an item";
      return side === "to" ? `${from} offers you their ${name}${q.amount ? ` for ${money$(q.amount)}` : " as a gift"}` : `take my ${name}${q.amount ? ` for ${money$(q.amount)}` : ""}`;
    }
    case "defend":
      return side === "to" ? `${from} offers to defend you in court` : "let me defend you";
    case "appeal":
      return side === "to" ? `${from} wants to file an appeal for you` : "file an appeal";
    case "escape":
      return side === "to" ? `${from} wants to break out together` : "break out together";
    case "treat":
      return side === "to" ? `Dr. ${from} offers you a checkup` : "a checkup";
    case "train":
      return side === "to" ? `${from} offers a training session` : "a training session";
    case "tutor":
      return side === "to" ? `${from} offers to tutor you` : "tutoring";
  }
}

function accept(s: LifeState, q: LifeRequest, r: Rand) {
  const a = s.people[q.from];
  const b = s.people[q.to];
  const spend = (cost = 1) => {
    if (a.energy < cost || b.energy < cost) return false;
    a.energy -= cost;
    b.energy -= cost;
    return true;
  };
  const tired = () => {
    tell(b, "One of you is out of energy for this year.");
    tell(a, `${b.name} said yes, but one of you is out of energy for this year.`);
  };
  switch (q.kind) {
    case "befriend":
      relBump(s, a.seat, b.seat, 25);
      tell(a, `${b.name} wants to be friends too!`);
      tell(b, `You and ${a.name} are now friends.`);
      log(s, `${a.name} and ${b.name} became friends.`, "good", a.seat);
      return;
    case "hangout":
      if (!isFree(a) || !isFree(b)) return tell(b, "Can't hang out right now.");
      if (!spend()) return tired();
      relBump(s, a.seat, b.seat, 12);
      bump(a, "happiness", 6);
      bump(b, "happiness", 6);
      tell(a, `Hung out with ${b.name}. Good times.`);
      tell(b, `Hung out with ${a.name}. Good times.`);
      log(s, `${a.name} and ${b.name} hung out.`, "good", a.seat);
      return;
    case "join": {
      const id = q.what!;
      if (activityOk(a, id) === "Out of energy" || activityOk(b, id) === "Out of energy") return tired();
      const whyA = activityOk(a, id);
      const whyB = activityOk(b, id);
      if (whyA || whyB) {
        tell(a, `Couldn't do it together: ${whyA ?? whyB}.`);
        tell(b, `Couldn't do it together: ${whyA ?? whyB}.`);
        return;
      }
      spend();
      doActivity(s, a, id, r, b);
      doActivity(s, b, id, r, a);
      relBump(s, a.seat, b.seat, 10);
      log(s, `${a.name} and ${b.name}: ${ACTIVITIES[id].label.toLowerCase()} together.`, "good", a.seat);
      return;
    }
    case "askout":
      if (partnerOf(s, a.seat) !== null || partnerOf(s, b.seat) !== null) return tell(b, "Someone's already taken.");
      setStatus(s, a.seat, b.seat, "dating");
      relBump(s, a.seat, b.seat, 20);
      bump(a, "happiness", 10);
      bump(b, "happiness", 10);
      tell(a, `${b.name} said YES! You're dating.`);
      tell(b, `You're dating ${a.name}.`);
      log(s, `💕 ${a.name} and ${b.name} are dating!`, "love", a.seat);
      return;
    case "propose":
      if (a.money < 3000) return tell(b, `${a.name} can't afford the ring any more.`);
      a.money -= 3000;
      setStatus(s, a.seat, b.seat, "engaged");
      relBump(s, a.seat, b.seat, 15);
      bump(a, "happiness", 12);
      bump(b, "happiness", 12);
      tell(a, `${b.name} said YES! Engaged!`);
      tell(b, `Engaged to ${a.name}!`);
      log(s, `💍 ${a.name} and ${b.name} are engaged!`, "love", a.seat);
      return;
    case "marry":
      if (a.money < 10000) return tell(b, `${a.name} can't afford the wedding any more.`);
      a.money -= 10000;
      setStatus(s, a.seat, b.seat, "married");
      relBump(s, a.seat, b.seat, 20);
      bump(a, "happiness", 18);
      bump(b, "happiness", 18);
      tell(a, `Married ${b.name}! What a day.`);
      tell(b, `Married ${a.name}! What a day.`);
      log(s, `💒 ${a.name} and ${b.name} got married!`, "love", a.seat);
      count(a, "married");
      count(b, "married");
      return;
    case "baby": {
      if (!spend()) return tired();
      if (r() < 0.6) {
        const name = pick(r, ["Ava", "Leo", "Maya", "Noah", "Iris", "Kai", "Zoe", "Finn", "Luna", "Ezra", "Nia", "Theo"]);
        a.children.push(name);
        b.children.push(name);
        bump(a, "happiness", 15);
        bump(b, "happiness", 15);
        tell(a, `Baby ${name} has arrived!`);
        tell(b, `Baby ${name} has arrived!`);
        log(s, `👶 ${a.name} and ${b.name} welcomed baby ${name}!`, "love", a.seat);
      } else {
        tell(a, "No baby this time.");
        tell(b, "No baby this time.");
      }
      return;
    }
    case "gamble": {
      if (a.money < 1000 || b.money < 1000) return tell(b, "Someone can't cover the bet any more.");
      if (!spend()) return tired();
      const [win, lose] = r() < 0.5 ? [a, b] : [b, a];
      win.money += 1000;
      lose.money -= 1000;
      count(win, "casinoWon", 1000);
      count(lose, "casinoWon", -1000);
      tell(win, `Won the coin flip against ${lose.name}: +$1,000.`);
      tell(lose, `Lost the coin flip to ${win.name}: -$1,000.`);
      log(s, `🎲 ${win.name} beat ${lose.name} in a $1,000 coin flip.`, "info", win.seat);
      return;
    }
    case "heist": {
      if (!isFree(a) || !isFree(b)) return tell(b, "Not while one of you is locked up.");
      if (!spend()) return tired();
      relBump(s, a.seat, b.seat, 8);
      commitCrime(s, [a, b], q.what!, r);
      return;
    }
    case "trade": {
      const item = a.items.find((i) => i.id === q.itemId);
      const price = q.amount ?? 0;
      if (!item) return tell(b, "They don't have that any more.");
      if (b.money < price) return tell(b, "You can't afford it.");
      a.items = a.items.filter((i) => i !== item);
      b.items.push(item);
      b.money -= price;
      a.money += price;
      relBump(s, a.seat, b.seat, price === 0 ? 12 : 3);
      tell(a, `${b.name} took your ${SHOP[item.kind].name}${price ? ` for ${money$(price)}` : ""}.`);
      tell(b, `Got ${a.name}'s ${SHOP[item.kind].name}${price ? ` for ${money$(price)}` : ""}.`);
      log(s, `${a.name} ${price ? "sold" : "gave"} a ${SHOP[item.kind].name.toLowerCase()} to ${b.name}.`, "info", a.seat);
      return;
    }
    case "defend":
      if (!b.legal || b.legal.defender !== null) return tell(b, "Too late for that.");
      b.legal.defender = a.seat;
      relBump(s, a.seat, b.seat, 10);
      tell(a, `You're defending ${b.name} at trial.`);
      tell(b, `${a.name} will defend you in court.`);
      log(s, `⚖️ ${a.name} will defend ${b.name} in court.`, "info", a.seat);
      return;
    case "appeal": {
      if (!b.prison) return tell(b, "Nothing to appeal.");
      if (r() < 0.35 + 0.06 * (a.job?.level ?? 0)) {
        free(b);
        tell(b, `${a.name} won your appeal. FREE!`);
        tell(a, `Won ${b.name}'s appeal.`);
        if (a.job) a.job.performance = clamp(a.job.performance + 15);
        log(s, `⚖️ ${a.name} won ${b.name}'s appeal. ${b.name} walks free.`, "good", a.seat);
      } else {
        tell(b, "The appeal was denied.");
        tell(a, `Lost ${b.name}'s appeal.`);
      }
      return;
    }
    case "escape":
      if (!locked(a) || !locked(b)) return tell(b, "You're not both locked up any more.");
      if (!spend()) return tired();
      relBump(s, a.seat, b.seat, 15);
      tryEscape(s, [a, b], r);
      return;
    case "treat":
      if (!spend()) return tired();
      bump(b, "health", 25);
      relBump(s, a.seat, b.seat, 8);
      if (a.job) a.job.performance = clamp(a.job.performance + 6);
      tell(b, `Dr. ${a.name} patched you up. Health +25.`);
      tell(a, `Treated ${b.name}.`);
      return;
    case "train":
      if (!spend()) return tired();
      bump(b, "fitness", 12);
      bump(a, "fitness", 3);
      relBump(s, a.seat, b.seat, 6);
      if (a.job) a.job.performance = clamp(a.job.performance + 6);
      tell(b, `${a.name} put you through your paces. Fitness +12.`);
      tell(a, `Trained ${b.name}.`);
      return;
    case "tutor":
      if (!spend()) return tired();
      bump(b, "smarts", 10);
      if (b.school) b.school.grade = clamp(b.school.grade + 12);
      relBump(s, a.seat, b.seat, 6);
      if (a.job) a.job.performance = clamp(a.job.performance + 6);
      tell(b, `${a.name} tutored you. Smarts +10.`);
      tell(a, `Tutored ${b.name}.`);
      return;
  }
}

function decline(s: LifeState, q: LifeRequest) {
  const a = s.people[q.from];
  const b = s.people[q.to];
  tell(b, `Turned down ${a.name}.`);
  if (q.kind === "askout" || q.kind === "propose") {
    bump(a, "happiness", -10);
    relBump(s, a.seat, b.seat, -5);
    tell(a, `${b.name} said no${q.kind === "propose" ? " to the proposal" : ""}. Ouch.`);
    log(s, q.kind === "propose" ? `💔 ${b.name} turned down ${a.name}'s proposal.` : `${b.name} turned down a date with ${a.name}.`, "bad", a.seat);
  } else {
    tell(a, `${b.name} said no: ${requestLabel(s, q, "from")}.`);
  }
}

/** One phone action. Returns a new state; the old one is never mutated. */
export function act(state: LifeState, seat: number, id: string, r: Rand): LifeState {
  if (state.phase !== "play") return state;
  const s = structuredClone(state);
  const p = s.people[seat];
  if (!p) return state;

  if (id.startsWith("event:")) {
    if (p.alive) answerEvent(s, p, Number(id.slice(6)), r);
    return s;
  }
  if (id.startsWith("req:")) {
    const [, rid, answer] = id.split(":");
    const q = s.requests.find((x) => x.id === rid && x.to === seat);
    if (!q) return state;
    s.requests = s.requests.filter((x) => x !== q);
    if (!s.people[q.from].alive || !p.alive) return s;
    if (answer === "yes") accept(s, q, r);
    else decline(s, q);
    return s;
  }
  if (id === "ready" || id === "unready") {
    if (!p.alive) return state;
    p.ready = id === "ready";
    return maybeAdvance(s, r);
  }
  if (!p.alive) return state;

  if (id.startsWith("do:")) {
    const what = id.slice(3);
    if (activityOk(p, what)) return state;
    p.energy -= 1;
    doActivity(s, p, what, r, null);
    return s;
  }
  if (id.startsWith("crime:")) {
    const what = id.slice(6);
    if (crimeOk(p, what)) return state;
    p.energy -= 1;
    commitCrime(s, [p], what, r);
    return s;
  }
  if (id === "escape") {
    if (!locked(p) || p.energy < 1) return state;
    p.energy -= 1;
    tryEscape(s, [p], r);
    return s;
  }
  if (id === "selfbail") {
    if (!p.legal || p.legal.bailed || p.money < p.legal.bail) return state;
    p.money -= p.legal.bail;
    p.legal.bailed = true;
    tell(p, `Posted your own bail: ${money$(p.legal.bail)}. Out until trial.`);
    return s;
  }
  if (id.startsWith("job:apply:")) {
    const what = id.slice(10);
    if (jobOk(p, what)) return state;
    p.energy -= 1;
    const j = JOBS[what];
    let chance = 0.55 + p.stats.smarts / 400 + p.stats.looks / 800 - p.record.length * 0.15;
    if (j.stat) chance += (p.stats[j.stat[0]] - j.stat[1]) / 200;
    if (r() < Math.max(0.1, Math.min(0.95, chance))) {
      if (p.job) tell(p, `Quit as ${jobTitle(p)}.`);
      p.job = { id: what, level: 0, performance: 50, years: 0 };
      tell(p, `Hired as ${j.titles[0]}! ${money$(salaryOf(p))}/yr.`);
      if (j.power) log(s, `${p.name} became ${/^[aeiou]/i.test(j.titles[0]) ? "an" : "a"} ${j.titles[0].toLowerCase()}${j.power === "arrest" ? ". Criminals beware." : "."}`, "good", seat);
    } else tell(p, `Applied to be a ${j.titles[0]}. They went with someone else.`);
    return s;
  }
  if (id === "job:work") {
    if (!p.job || p.energy < 1 || locked(p)) return state;
    p.energy -= 1;
    p.job.performance = clamp(p.job.performance + between(r, 10, 20));
    bump(p, "happiness", -2);
    tell(p, `Worked hard as ${jobTitle(p)}. The boss noticed.`);
    return s;
  }
  if (id === "job:quit") {
    if (!p.job) return state;
    tell(p, `Quit as ${jobTitle(p)}.`);
    p.job = null;
    return s;
  }
  if (id.startsWith("school:enroll:")) {
    const kind = id.slice(14) as SchoolKind;
    if (schoolOk(p, kind)) return state;
    p.energy -= 1;
    if (p.job && !JOBS[p.job.id].partTime) {
      tell(p, `Quit as ${jobTitle(p)} to study full time.`);
      p.job = null;
    }
    p.school = { kind, yearsLeft: SCHOOLS[kind].years, grade: 55 };
    tell(p, `Enrolled in ${SCHOOLS[kind].label.toLowerCase()}. ${SCHOOLS[kind].tuition ? `Tuition ${money$(SCHOOLS[kind].tuition)}/yr.` : ""}`);
    log(s, `${p.name} started ${SCHOOLS[kind].label.toLowerCase()}.`, "info", seat);
    return s;
  }
  if (id === "school:study") {
    if (!p.school || p.energy < 1 || locked(p)) return state;
    p.energy -= 1;
    p.school.grade = clamp(p.school.grade + between(r, 10, 18));
    bump(p, "smarts", 2);
    tell(p, `Studied hard. Grades ${p.school.grade}%.`);
    return s;
  }
  if (id === "school:drop") {
    if (!p.school || p.school.kind === "school") return state;
    tell(p, `Dropped out of ${SCHOOLS[p.school.kind].label.toLowerCase()}.`);
    p.school = null;
    return s;
  }
  if (id.startsWith("buy:")) {
    const kind = id.slice(4);
    if (buyOk(p, kind)) return state;
    const item = SHOP[kind];
    p.money -= item.price;
    p.items.push({ id: `i${s.nextId++}`, kind, value: item.price });
    bump(p, "happiness", kind === "mansion" ? 20 : kind === "supercar" ? 15 : 5);
    tell(p, `Bought a ${item.name.toLowerCase()} for ${money$(item.price)}.`);
    if (item.price >= 100000) log(s, `${p.name} bought a ${item.name.toLowerCase()}.`, "good", seat);
    return s;
  }
  if (id.startsWith("sell:")) {
    const item = p.items.find((i) => i.id === id.slice(5));
    if (!item || locked(p)) return state;
    const price = Math.round(item.value * 0.8);
    p.items = p.items.filter((i) => i !== item);
    p.money += price;
    tell(p, `Sold the ${SHOP[item.kind].name.toLowerCase()} for ${money$(price)}.`);
    return s;
  }

  // Player interactions: p:<seat>:<what>[:more]
  if (id.startsWith("p:")) {
    const [, toRaw, what, ...rest] = id.split(":");
    const to = Number(toRaw);
    const them = s.people[to];
    if (!them || to === seat) return state;
    const full = [what, ...rest].join(":");
    const option = interactions(state, seat, to).find((o) => o.id === full);
    if (!option || option.why) return state;
    if (option.ask) {
      if (what === "join") request(s, p, them, "join", { what: rest[0] });
      else if (what === "heist") request(s, p, them, "heist", { what: rest[0] });
      else if (what === "trade") request(s, p, them, "trade", { itemId: rest[0], amount: Number(rest[1]) });
      else request(s, p, them, what as RequestKind);
      return s;
    }
    switch (what) {
      case "compliment":
        relBump(s, seat, to, 6);
        bump(them, "happiness", 3);
        tell(p, `Complimented ${them.name}.`);
        tell(them, `${p.name} paid you a compliment.`);
        break;
      case "insult":
        relBump(s, seat, to, -15);
        bump(them, "happiness", -5);
        p.karma = clamp(p.karma - 2);
        tell(p, `Insulted ${them.name}.`);
        tell(them, `${p.name} insulted you!`);
        log(s, `${p.name} insulted ${them.name}.`, "bad", seat);
        break;
      case "fight":
        p.energy -= 1;
        fight(s, p, them, r);
        break;
      case "gift": {
        const amount = Number(rest[0]);
        p.money -= amount;
        them.money += amount;
        relBump(s, seat, to, amount >= 10000 ? 25 : amount >= 1000 ? 12 : 5);
        p.karma = clamp(p.karma + 2);
        tell(p, `Gave ${them.name} ${money$(amount)}.`);
        tell(them, `${p.name} gave you ${money$(amount)}!`);
        if (amount >= 10000) log(s, `${p.name} gave ${them.name} ${money$(amount)}.`, "good", seat);
        break;
      }
      case "breakup": {
        const rel = relOf(s, seat, to);
        const wasMarried = rel.status === "married";
        setStatus(s, seat, to, "ex");
        relBump(s, seat, to, -25);
        bump(p, "happiness", -8);
        bump(them, "happiness", -15);
        if (wasMarried) {
          // Split the money down the middle.
          const pot = Math.max(0, p.money) + Math.max(0, them.money);
          const half = Math.round(pot / 2);
          p.money = p.money < 0 ? p.money : half;
          them.money = them.money < 0 ? them.money : pot - half;
        }
        tell(p, `${wasMarried ? "Divorced" : "Broke up with"} ${them.name}.`);
        tell(them, `${p.name} ${wasMarried ? "divorced" : "broke up with"} you. 💔`);
        log(s, `💔 ${p.name} ${wasMarried ? "divorced" : "broke up with"} ${them.name}.`, "bad", seat);
        break;
      }
      case "bail": {
        const legal = them.legal!;
        p.money -= legal.bail;
        legal.bailed = true;
        relBump(s, seat, to, 25);
        tell(p, `Posted ${money$(legal.bail)} bail for ${them.name}.`);
        tell(them, `${p.name} posted your bail! You're out until trial.`);
        log(s, `${p.name} bailed ${them.name} out of jail.`, "good", seat);
        break;
      }
      case "arrest": {
        p.energy -= 1;
        const chance = 0.45 + 0.1 * (p.job?.level ?? 0) + p.stats.fitness / 400 - them.stats.fitness / 400;
        if (r() < chance) {
          if (p.job) p.job.performance = clamp(p.job.performance + 15);
          count(p, "collars");
          arrest(s, them, them.lastCrime ?? "shoplift", `Officer ${p.name} tracked you down`);
          relBump(s, seat, to, -20);
          tell(p, `Arrested ${them.name}.`);
          log(s, `🚓 Officer ${p.name} arrested ${them.name}.`, "crime", seat);
        } else {
          tell(p, `${them.name} gave you the slip.`);
          tell(them, `Officer ${p.name} came after you, but you got away!`);
        }
        break;
      }
      case "prosecute": {
        them.legal!.prosecutor = seat;
        relBump(s, seat, to, -20);
        tell(p, `You'll prosecute ${them.name}.`);
        tell(them, `${p.name} is prosecuting your case!`);
        log(s, `⚖️ ${p.name} will prosecute ${them.name}.`, "crime", seat);
        break;
      }
    }
    return s;
  }
  return state;
}

// ---------------------------------------------------------------------------
// The year turns
// ---------------------------------------------------------------------------

export function aliveCount(s: LifeState) {
  return s.people.filter((p) => p.alive).length;
}

/** More than half of the living. */
export function needed(s: LifeState) {
  return Math.floor(aliveCount(s) / 2) + 1;
}

export function readyCount(s: LifeState) {
  return s.people.filter((p) => p.alive && p.ready).length;
}

function maybeAdvance(s: LifeState, r: Rand): LifeState {
  if (s.phase === "play" && aliveCount(s) > 0 && readyCount(s) >= needed(s)) ageUp(s, r);
  return s;
}

/** Turn the year: mutates `s`. */
function ageUp(s: LifeState, r: Rand) {
  s.year += 1;
  s.turns += 1;
  // Unanswered invites lapse.
  s.requests = [];

  for (const p of s.people) {
    if (!p.alive) continue;
    // Anything left unanswered resolves with its last (safe) option.
    while (p.events.length) {
      const ev = p.events[0];
      if (ev.id.startsWith("trial:")) {
        p.events.shift();
        continue; // the court sits regardless; see below
      }
      answerEvent(s, p, ev.options.length - 1, r);
    }
    p.age += 1;
    p.ready = false;
    p.energy = ENERGY_PER_YEAR;
    if (p.age >= 13 && p.age < 18) p.energy = 3;
    if (p.age < 5) p.energy = 2;

    // Trial for anyone still waiting on one.
    if (p.legal) trial(s, p, r);

    if (p.prison) {
      p.prison.yearsLeft -= 1;
      bump(p, "happiness", -6);
      if (p.prison.yearsLeft <= 0) {
        p.prison = null;
        tell(p, "Released from prison. Freedom!");
        log(s, `${p.name} walked out of prison.`, "info", p.seat);
      }
    }

    // School.
    if (p.age === 5 && !p.school && !p.degrees.includes("highschool")) p.school = { kind: "school", yearsLeft: 13, grade: 60 };
    if (p.school) {
      const sc = SCHOOLS[p.school.kind];
      p.money -= sc.tuition;
      p.school.grade = clamp(p.school.grade - 8 + p.stats.smarts / 12 + r() * 10);
      p.school.yearsLeft -= 1;
      if (p.school.yearsLeft <= 0) {
        if (p.school.grade >= 30 || p.school.kind === "school") {
          if (sc.grants && !p.degrees.includes(sc.grants)) p.degrees.push(sc.grants);
          tell(p, `Graduated: ${DEGREE_LABEL[sc.grants!]}!`);
          if (p.school.kind !== "school") log(s, `🎓 ${p.name} graduated from ${sc.label.toLowerCase()}.`, "good", p.seat);
          bump(p, "happiness", 10);
        } else {
          tell(p, `Failed out of ${sc.label.toLowerCase()}.`);
        }
        p.school = null;
      }
    }

    // Work.
    if (p.job) {
      const def = JOBS[p.job.id];
      p.job.years += 1;
      const pay = salaryOf(p);
      p.money += Math.round(pay * (1 - TAX));
      p.job.performance = clamp(p.job.performance - 12 + r() * 14);
      if (p.job.performance < 12 && r() < 0.6) {
        tell(p, `Fired from your job as ${jobTitle(p)}.`);
        log(s, `${p.name} got fired.`, "bad", p.seat);
        p.job = null;
      } else if (p.job.performance >= 65 && p.job.level < def.titles.length - 1 && r() < 0.65) {
        p.job.level += 1;
        p.job.performance = 45;
        count(p, "promotions");
        tell(p, `PROMOTED to ${jobTitle(p)}! ${money$(salaryOf(p))}/yr.`);
        log(s, `${p.name} was promoted to ${jobTitle(p)}.`, "good", p.seat);
      }
    }

    // Living costs.
    // Rent from 21: until then you can live at home.
    if (p.age >= 21 && !locked(p) && !(p.school && p.school.kind !== "school")) {
      const ownsHome = p.items.some((i) => HOMES.includes(i.kind));
      const partner = partnerOf(s, p.seat);
      const partnerHome = partner !== null && relOf(s, p.seat, partner).status === "married" && s.people[partner].items.some((i) => HOMES.includes(i.kind));
      if (!ownsHome && !partnerHome) p.money -= RENT;
    }
    p.money -= CHILD_COST * p.children.length;
    if (p.money < -20000) bump(p, "happiness", -5);

    // Things you own.
    for (const item of p.items) {
      if (APPRECIATES[item.kind]) item.value = Math.round(item.value * (1 + APPRECIATES[item.kind] + (r() - 0.5) * 0.04));
      if (DEPRECIATES[item.kind]) item.value = Math.round(item.value * (1 - DEPRECIATES[item.kind]));
      if (item.kind === "dog") bump(p, "happiness", 3);
      if (item.kind === "laptop") bump(p, "smarts", 1);
      if (item.kind === "bike") bump(p, "fitness", 2);
      if (item.kind === "mansion") bump(p, "happiness", 3);
    }
    if (p.items.some((i) => i.kind === "dog") && p.age > 0 && r() < 0.08) {
      p.items = p.items.filter((i) => i.kind !== "dog");
      bump(p, "happiness", -10);
      tell(p, "Your dog passed away. Rest easy, good friend.");
    }

    // Bodies age.
    if (p.age > 50) bump(p, "health", -between(r, 0, 3) - (p.age > 70 ? 2 : 0));
    if (p.age > 40) bump(p, "looks", -between(r, 0, 2));
    bump(p, "fitness", -between(r, 1, 4));
    p.stats.happiness = clamp(p.stats.happiness + (55 - p.stats.happiness) * 0.1);
    if (r() < 0.04 && p.age > 30) {
      const hit = between(r, 10, 30);
      bump(p, "health", -hit);
      tell(p, `Diagnosed with ${pick(r, ["pneumonia", "a bad back", "high blood pressure", "a mystery rash", "kidney stones"])}. Health -${hit}.`);
    }

    // The police catch up with some of the wanted.
    if (p.wanted > 0 && isFree(p) && r() < 0.06 * p.wanted) {
      arrest(s, p, p.lastCrime ?? "shoplift", "The police caught up with you");
      log(s, `🚓 ${p.name} was picked up on an old warrant.`, "crime", p.seat);
    } else if (p.wanted > 0 && r() < 0.25) p.wanted -= 1;

    // Something happens.
    if (r() < 0.55) {
      const options = EVENTS.filter((e) => e.when(p, s));
      if (options.length) {
        const ev = pick(r, options);
        p.events.push({ id: ev.id, title: ev.title, text: ev.text(p), options: ev.options });
      }
    }

    // And maybe the end.
    const oldAge = p.age > 65 ? (p.age - 65) * 0.012 : 0;
    const frail = p.stats.health < 20 ? (20 - p.stats.health) * 0.02 : 0;
    if (p.stats.health <= 0 || r() < oldAge + frail + 0.002) {
      const cause =
        p.stats.health <= 0
          ? "poor health"
          : p.age > 80
            ? pick(r, ["old age, peacefully in their sleep", "old age, surrounded by family", "old age"])
            : pick(r, ["a heart attack", "a freak accident", "a sudden illness", "a car crash"]);
      die(s, p, cause);
    }
    p.peakWorth = Math.max(p.peakWorth, netWorth(p));
  }

  if (aliveCount(s) === 0) {
    s.phase = "over";
    log(s, "Every life has come to an end. Thanks for living.", "info");
  } else if (s.log[0]?.text.startsWith("──")) {
    // A quiet year: move the divider on rather than stacking empty ones.
    s.log[0].text = `── ${s.year} ──`;
    s.log[0].year = s.year;
  } else {
    log(s, `── ${s.year} ──`, "info");
  }
}

function die(s: LifeState, p: Person, cause: string) {
  p.alive = false;
  p.death = cause;
  p.ready = false;
  p.events = [];
  p.legal = null;
  p.prison = null;
  award(s, p);
  // Who gets what: spouse, then children's guardians -- here, other players they loved most.
  const partner = Object.entries(p.rel).find(([, r]) => r.status === "married");
  if (partner && s.people[Number(partner[0])].alive) {
    const heir = s.people[Number(partner[0])];
    heir.money += Math.max(0, p.money);
    heir.items.push(...p.items);
    p.items = [];
    p.money = 0;
    bump(heir, "happiness", -25);
    tell(heir, `${p.name} has died. You inherit everything.`);
  }
  for (const other of s.people) if (other.alive && other.seat !== p.seat) {
    const r = relOf(s, other.seat, p.seat);
    if (r.score >= 35) {
      bump(other, "happiness", -10);
      tell(other, `${p.name} died of ${cause}. Gone too soon.`);
    }
  }
  tell(p, `Died at ${p.age} of ${cause}.`);
  log(s, `🕯️ ${p.name} died at ${p.age} of ${cause}.`, "bad", p.seat);
}

// ---------------------------------------------------------------------------
// The end
// ---------------------------------------------------------------------------

const AWARDS: [string, (p: Person, s: LifeState) => boolean][] = [
  ["Millionaire", (p) => p.peakWorth >= 1_000_000],
  ["Black Belt", (p) => p.belt >= BELTS.length - 1],
  ["Scholar", (p) => p.degrees.length >= 3],
  ["Top of the Ladder", (p) => !!p.job && p.job.level >= JOBS[p.job.id].titles.length - 1],
  ["Jailbird", (p) => (p.counters.prisonYears ?? 0) >= 1],
  ["Houdini", (p) => (p.counters.escapes ?? 0) >= 1],
  ["Kingpin", (p) => (p.counters.loot ?? 0) >= 100_000],
  ["Lovebird", (p) => (p.counters.married ?? 0) >= 1],
  ["Big Family", (p) => p.children.length >= 3],
  ["Saint", (p) => p.karma >= 85],
  ["Menace", (p) => p.karma <= 15],
  ["High Roller", (p) => (p.counters.casinoWon ?? 0) >= 5000],
  ["Brawler", (p) => (p.counters.fightsWon ?? 0) >= 3],
  ["Centenarian", (p) => p.age >= 100],
  ["Social Butterfly", (p, s) => Object.values(p.rel).filter((r) => r.score >= 35).length >= Math.min(3, s.people.length - 1)],
  ["Lottery Legend", (p) => (p.counters.lottery ?? 0) >= 1],
];

function award(s: LifeState, p: Person) {
  p.peakWorth = Math.max(p.peakWorth, netWorth(p));
  p.achievements = AWARDS.filter(([, test]) => test(p, s)).map(([name]) => name);
}

/** Awards worth remembering, but not worth points. */
const SHAMEFUL = ["Jailbird", "Menace"];

export interface LifeScore {
  seat: number;
  total: number;
  parts: { label: string; points: number }[];
}

/** How the TV ranks lives at the end. Money helps, but it isn't everything. */
export function scoreOf(s: LifeState, p: Person): LifeScore {
  const friends = Object.values(p.rel).filter((r) => r.score >= 35).length;
  const married = Object.values(p.rel).some((r) => r.status === "married");
  const parts = [
    { label: "Years lived", points: Math.max(0, p.age - s.startAge) },
    { label: "Happiness", points: Math.round(p.stats.happiness / 2) },
    { label: "Wealth", points: Math.min(60, Math.round(Math.max(0, p.peakWorth) / 25000)) },
    { label: "Friends & family", points: friends * 6 + (married ? 10 : 0) + p.children.length * 5 },
    { label: "Karma", points: Math.round((p.karma - 50) / 3) },
    { label: "Achievements", points: p.achievements.filter((a) => !SHAMEFUL.includes(a)).length * 8 },
    { label: "Time behind bars", points: -3 * (p.counters.prisonYears ?? 0) },
  ];
  return { seat: p.seat, total: parts.reduce((n, x) => n + x.points, 0), parts };
}

/** Wrap up early: everyone still alive gets their awards as they stand. */
export function endGame(state: LifeState): LifeState {
  const s = structuredClone(state);
  for (const p of s.people) if (p.alive) award(s, p);
  s.phase = "over";
  log(s, "The story ends here.", "info");
  return s;
}

// ---------------------------------------------------------------------------
// What the TV and mirrors may see: everything but the pending choices.
// ---------------------------------------------------------------------------

export interface PublicPerson {
  seat: number;
  name: string;
  age: number;
  alive: boolean;
  death: string | null;
  stats: Record<StatKey, number>;
  money: number;
  worth: number;
  ready: boolean;
  energy: number;
  job: string | null;
  school: string | null;
  status: string;
  belt: string;
  karma: number;
  children: string[];
  items: string[];
  record: number;
  wanted: boolean;
  achievements: string[];
  bonds: { seat: number; label: string; score: number }[];
}

export interface PublicLife {
  phase: LifeState["phase"];
  year: number;
  turns: number;
  people: PublicPerson[];
  log: LogEntry[];
  ready: number;
  needed: number;
  invites: { from: number; to: number; text: string }[];
  scores: LifeScore[];
}

export function statusOf(p: Person): string {
  if (!p.alive) return `Died at ${p.age} · ${p.death}`;
  if (p.prison) return `In prison · ${p.prison.yearsLeft} yr${p.prison.yearsLeft === 1 ? "" : "s"} left`;
  if (p.legal && !p.legal.bailed) return `In jail awaiting trial · bail ${money$(p.legal.bail)}`;
  if (p.legal) return "Out on bail · trial at year's end";
  const t = jobTitle(p);
  if (p.school) return `${p.school.kind === "school" ? (p.age < 14 ? "Grade school" : "High school") : SCHOOLS[p.school.kind].label} student${t ? ` · ${t}` : ""}`;
  if (t) return t;
  if (p.age < 5) return stageOf(p.age);
  return p.age >= 65 ? "Retired" : "Unemployed";
}

export function publicView(s: LifeState): PublicLife {
  return {
    phase: s.phase,
    year: s.year,
    turns: s.turns,
    people: s.people.map((p) => ({
      seat: p.seat,
      name: p.name,
      age: p.age,
      alive: p.alive,
      death: p.death,
      stats: { ...p.stats },
      money: p.money,
      worth: netWorth(p),
      ready: p.ready,
      energy: p.energy,
      job: jobTitle(p),
      school: p.school ? SCHOOLS[p.school.kind].label : null,
      status: statusOf(p),
      belt: BELTS[p.belt],
      karma: p.karma,
      children: [...p.children],
      items: p.items.map((i) => SHOP[i.kind].name),
      record: p.record.length,
      wanted: p.wanted > 0,
      achievements: [...p.achievements],
      bonds: Object.entries(p.rel)
        .map(([seat, r]) => ({ seat: Number(seat), label: relLabel(r), score: r.score }))
        .filter((b) => b.label !== "Stranger"),
    })),
    log: s.log.slice(0, 30),
    ready: readyCount(s),
    needed: needed(s),
    invites: s.requests.map((q) => ({ from: q.from, to: q.to, text: requestLabel(s, q, "from") })),
    scores: s.phase === "over" ? s.people.map((p) => scoreOf(s, p)).sort((a, b) => b.total - a.total) : [],
  };
}
