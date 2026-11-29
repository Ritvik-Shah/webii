import type { PhoneAction, PhoneChoice, PhoneView } from "../../../../shared/protocol";
import {
  ACTIVITIES,
  CRIMES,
  DEGREE_LABEL,
  ENERGY_PER_YEAR,
  JOBS,
  SCHOOLS,
  SHOP,
  STATS,
  STAT_LABEL,
  act,
  activityOk,
  buyOk,
  crimeOk,
  interactions,
  isFree,
  jobOk,
  jobTitle,
  locked,
  money$,
  needed,
  readyCount,
  relLabel,
  relOf,
  requestLabel,
  salaryOf,
  schoolOk,
  scoreOf,
  statusOf,
  type LifeState,
  type Person,
  type SchoolKind,
} from "./rules";

// Everything a player does happens on their own phone: a home screen with
// their life at a glance, and menus for each kind of thing they can do. The
// host keeps track of which menu each phone is on.

export type Nav = string;
export const HOME: Nav = "home";

type Rand = () => number;

const GROUPS: { id: string; label: string; test: (id: string) => boolean }[] = [
  { id: "social", label: "💬 Talk, gifts & bets", test: (id) => /^(befriend|hangout|compliment|insult|fight|gift|gamble)/.test(id) },
  { id: "together", label: "🤝 Do something together", test: (id) => id.startsWith("join:") },
  { id: "romance", label: "💕 Romance", test: (id) => /^(askout|propose|marry|baby|breakup)/.test(id) },
  { id: "crime", label: "🦹 Crime together", test: (id) => id.startsWith("heist:") || id === "escape" },
  { id: "trade", label: "🎁 Give or sell your things", test: (id) => id.startsWith("trade:") },
  { id: "work", label: "⚖️ Your job's powers & bail", test: (id) => /^(bail|arrest|defend|prosecute|appeal|treat|train|tutor)/.test(id) },
];

function stats(p: Person) {
  return [
    ...STATS.map((k) => ({ label: STAT_LABEL[k], value: String(p.stats[k]) })),
    { label: "Money", value: money$(p.money) },
    { label: "Energy", value: `${p.energy}/${ENERGY_PER_YEAR}` },
  ];
}

function action(id: string, label: string, why: string | null = null, style: PhoneAction["style"] = "muted"): PhoneAction {
  return { id, label: why ? `${label} — ${why}` : label, disabled: !!why, style };
}

const back: PhoneAction = { id: "back", label: "← Back", style: "muted" };

export function phoneViewFor(s: LifeState, seat: number, nav: Nav, isHost: boolean): PhoneView {
  const p = s.people[seat];
  const latest = p.feed[0];

  if (s.phase === "setup") {
    return {
      title: `Welcome, ${p.name}`,
      subtitle: s.startAge === 0 ? "Everyone starts as a newborn." : "Everyone starts at 18, fresh out of school.",
      note:
        "Each year you get a few actions. Work, study, love, scheme. Do things with the other players: they say yes or no on their own phones. When most of you tap Ready, the year turns.",
      choices: isHost
        ? [
            { id: "setup:age:0", label: `Start from birth (age 0)${s.startAge === 0 ? " ✓" : ""}` },
            { id: "setup:age:18", label: `Start at 18${s.startAge === 18 ? " ✓" : ""}` },
          ]
        : undefined,
      actions: isHost ? [{ id: "setup:begin", label: "Begin our lives", style: "primary" }] : undefined,
      waiting: !isHost,
    };
  }

  if (s.phase === "over") {
    const sc = scoreOf(s, p);
    const ranked = s.people.map((q) => scoreOf(s, q)).sort((a, b) => b.total - a.total);
    const place = ranked.findIndex((x) => x.seat === seat) + 1;
    return {
      title: place === 1 ? "🏆 The best life lived!" : `#${place} of ${ranked.length}`,
      subtitle: `${p.name} · ${statusOf(p)}`,
      note: `Life score ${sc.total}\n${sc.parts.map((x) => `${x.label}: ${x.points > 0 ? "+" : ""}${x.points}`).join("\n")}${p.achievements.length ? `\n🎖️ ${p.achievements.join(", ")}` : ""}`,
      actions: [...(isHost ? [{ id: "again", label: "New lives", style: "primary" as const }] : []), { id: "exit", label: "Back to the Wii Menu", style: "muted" }],
    };
  }

  if (!p.alive) {
    return {
      title: "🕯️ Rest in peace",
      subtitle: `${p.name}, ${p.age} · ${p.death}`,
      note: `Your story is over. Watch the others live theirs on the TV.\n${p.feed.slice(0, 3).join("\n")}`,
      stats: stats(p),
      waiting: true,
    };
  }

  // Something to decide comes first.
  if (p.events.length) {
    const ev = p.events[0];
    return {
      title: ev.title,
      subtitle: `${p.name}, ${p.age} · ${s.year}`,
      note: ev.text,
      choices: ev.options.map((o, i) => ({ id: `event:${i}`, label: o })),
      stats: stats(p),
    };
  }

  const mine = s.requests.filter((q) => q.to === seat);
  const readyLine = `${readyCount(s)}/${needed(s)} ready`;
  const head = { subtitle: `${p.name}, ${p.age} · ${statusOf(p)}`, stats: stats(p), note: latest };

  if (nav.startsWith("req:")) {
    const q = s.requests.find((x) => x.id === nav.slice(4));
    if (q) {
      const from = s.people[q.from];
      return {
        ...head,
        title: requestLabel(s, q),
        note: `${from.name}: ${relLabel(relOf(s, seat, q.from))} · ${statusOf(from)}`,
        actions: [
          { id: `req:${q.id}:yes`, label: "Yes!", style: "primary" },
          { id: `req:${q.id}:no`, label: "No thanks", style: "danger" },
          back,
        ],
      };
    }
    nav = HOME;
  }

  switch (true) {
    case nav === "activities":
      return {
        ...head,
        title: "Activities",
        actions: [
          ...Object.entries(ACTIVITIES)
            .filter(([id, a]) => !(id === "play" && p.age >= 13) && (!locked(p) || a.inside))
            .map(([id, a]) => action(`do:${id}`, `${a.label}${a.cost ? ` (${money$(a.cost)})` : ""} · ${a.blurb}`, activityOk(p, id))),
          back,
        ],
      };
    case nav === "career": {
      const list: PhoneAction[] = [];
      if (p.job) {
        list.push(action("job:work", `Work hard (performance ${p.job.performance}%)`, p.energy < 1 ? "Out of energy" : locked(p) ? "Locked up" : null, "primary"));
        list.push(action("job:quit", `Quit as ${jobTitle(p)}`, null, "danger"));
      }
      for (const [id, j] of Object.entries(JOBS)) {
        if (p.job?.id === id) continue;
        const why = jobOk(p, id);
        if (why === "Unknown") continue;
        list.push(action(`job:apply:${id}`, `Apply: ${j.titles[0]} (${money$(j.salary)}/yr)`, why));
      }
      return {
        ...head,
        title: p.job ? `${jobTitle(p)} · ${money$(salaryOf(p))}/yr` : "Find a job",
        actions: [...list, back],
      };
    }
    case nav === "school": {
      const list: PhoneAction[] = [];
      if (p.school) {
        list.push(action("school:study", `Study hard (grades ${p.school.grade}%)`, p.energy < 1 ? "Out of energy" : null, "primary"));
        if (p.school.kind !== "school") list.push(action("school:drop", `Drop out of ${SCHOOLS[p.school.kind].label.toLowerCase()}`, null, "danger"));
      }
      for (const kind of ["university", "law", "medical", "academy"] as SchoolKind[]) {
        const sc = SCHOOLS[kind];
        list.push(action(`school:enroll:${kind}`, `${sc.label}: ${sc.years} yr${sc.years > 1 ? "s" : ""}${sc.tuition ? `, ${money$(sc.tuition)}/yr` : ", free"}`, schoolOk(p, kind)));
      }
      return {
        ...head,
        title: p.school ? `${SCHOOLS[p.school.kind].label} · ${p.school.yearsLeft} yr${p.school.yearsLeft === 1 ? "" : "s"} to go` : "Education",
        note: p.degrees.length ? `Degrees: ${p.degrees.map((d) => DEGREE_LABEL[d]).join(", ")}` : latest,
        actions: [...list, back],
      };
    }
    case nav === "crime":
      return {
        ...head,
        title: "Crime",
        note: `${p.wanted > 0 ? `🚨 Wanted (${p.wanted})` : "Clean so far"}${p.record.length ? ` · record: ${p.record.length}` : ""}. ${latest ?? ""}`,
        actions: [
          ...Object.entries(CRIMES)
            .filter(([id]) => id !== "assault" && id !== "escape")
            .map(([id, c]) => action(`crime:${id}`, `${c.label} · ${money$(c.loot[0])}–${money$(c.loot[1])}, ${Math.round(c.catch * 100)}% risk`, crimeOk(p, id), "danger")),
          back,
        ],
      };
    case nav === "shop":
      return {
        ...head,
        title: "Shop & your things",
        note: p.items.length ? `You own: ${p.items.map((i) => `${SHOP[i.kind].name} (${money$(i.value)})`).join(", ")}` : latest,
        actions: [
          ...Object.entries(SHOP).map(([id, it]) => action(`buy:${id}`, `Buy ${it.name} ${money$(it.price)} · ${it.blurb}`, buyOk(p, id))),
          ...p.items.map((i) => action(`sell:${i.id}`, `Sell ${SHOP[i.kind].name} for ${money$(Math.round(i.value * 0.8))}`, locked(p) ? "Locked up" : null)),
          back,
        ],
      };
    case nav === "jail":
      return {
        ...head,
        title: p.prison ? `Prison · ${p.prison.yearsLeft} yr${p.prison.yearsLeft === 1 ? "" : "s"} left` : "Jail · trial at year's end",
        actions: [
          action("escape", "Try to escape alone", p.energy < 1 ? "Out of energy" : null, "danger"),
          ...(p.legal && !p.legal.bailed ? [action("selfbail", `Post your own bail (${money$(p.legal.bail)})`, p.money < p.legal.bail ? "Can't afford it" : null, "primary")] : []),
          back,
        ],
      };
    case nav === "people":
      return {
        ...head,
        title: "People",
        choices: s.people
          .filter((o) => o.seat !== seat)
          .map((o) => ({
            id: `nav:person:${o.seat}`,
            label: `${o.name} · ${relLabel(relOf(s, seat, o.seat))}${o.alive ? ` · ${o.age} · ${statusOf(o)}` : " · 🕯️"}`,
          })),
        actions: [back],
      };
    case nav.startsWith("person:"): {
      const [, otherRaw, group] = nav.split(":");
      const other = s.people[Number(otherRaw)];
      const all = interactions(s, seat, other.seat);
      const rel = relOf(s, seat, other.seat);
      const title = `${other.name} · ${relLabel(rel)} (${rel.score > 0 ? "+" : ""}${rel.score})`;
      const info = `${other.alive ? `${other.age} · ${statusOf(other)}` : `Died at ${other.age}`}`;
      if (!group) {
        return {
          ...head,
          title,
          note: info,
          choices: GROUPS.filter((g) => all.some((i) => g.test(i.id))).map((g) => {
            const open = all.filter((i) => g.test(i.id) && !i.why).length;
            return { id: `nav:person:${other.seat}:${g.id}`, label: `${g.label}${open ? ` (${open})` : ""}` };
          }),
          actions: [back],
        };
      }
      const g = GROUPS.find((x) => x.id === group)!;
      return {
        ...head,
        title,
        note: info,
        actions: [
          ...all.filter((i) => g.test(i.id)).map((i) => action(`p:${other.seat}:${i.id}`, `${i.label}${i.ask ? " ✉️" : ""}`, i.why, i.id === "fight" || i.id === "insult" || i.id.startsWith("heist") || i.id === "breakup" ? "danger" : "muted")),
          back,
        ],
      };
    }
  }

  // Home.
  const menu: PhoneChoice[] = [];
  for (const q of mine) menu.push({ id: `nav:req:${q.id}`, label: `✉️ ${requestLabel(s, q)}` });
  if (locked(p)) menu.push({ id: "nav:jail", label: p.prison ? "🔒 Prison: escape" : "🔒 Jail: bail or escape" });
  menu.push({ id: "nav:activities", label: locked(p) ? "🏋️ Things to do inside" : "🎯 Activities" });
  if (p.age >= 15 && !locked(p)) menu.push({ id: "nav:career", label: `💼 ${p.job ? jobTitle(p) : "Find a job"}` });
  if (p.age >= 5 && !locked(p)) menu.push({ id: "nav:school", label: "🎓 Education" });
  if (p.age >= 10 && isFree(p)) menu.push({ id: "nav:crime", label: "🦹 Crime" });
  menu.push({ id: "nav:people", label: `👥 People${mine.length ? ` (${mine.length} waiting)` : ""}` });
  if (p.age >= 16 && !locked(p)) menu.push({ id: "nav:shop", label: "🛍️ Shop & your things" });
  return {
    ...head,
    title: `${s.year} · Age ${p.age}`,
    note: p.feed.slice(0, 3).join("\n") || undefined,
    choices: menu,
    actions: [
      p.ready
        ? { id: "unready", label: `✓ Ready · ${readyLine} — tap to wait`, style: "muted" }
        : { id: "ready", label: `Age up → ${p.age + 1}  (${readyLine})`, style: "primary" },
    ],
  };
}

/** Handle a tap: navigation stays here, everything else goes to the rules. */
export function applyPhone(s: LifeState, seat: number, nav: Nav, id: string, r: Rand): { state: LifeState; nav: Nav } {
  if (id === "back") {
    const parts = nav.split(":");
    if (parts[0] === "person" && parts.length === 3) return { state: s, nav: `person:${parts[1]}` };
    if (parts[0] === "person") return { state: s, nav: "people" };
    return { state: s, nav: HOME };
  }
  if (id.startsWith("nav:")) return { state: s, nav: id.slice(4) };
  const next = act(s, seat, id, r);
  // Answering an invite returns home; everything else stays put so it can
  // be repeated.
  if (id.startsWith("req:") || id === "ready" || id === "unready") return { state: next, nav: HOME };
  if (next.year !== s.year) return { state: next, nav: HOME };
  return { state: next, nav };
}
