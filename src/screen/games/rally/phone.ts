import type { PhoneView } from "../../../../shared/protocol";
import { BONUS_STARS, ITEMS, ITEM_ORDER, STAR_PRICE, TURN_CHOICES, currentSeat, playerOf, standings, type RallyState } from "./board";
import { MINIGAMES } from "./minigames";
import type { RallyView } from "./RallyTable";

// Each phone is a player's own controller: rolling, choosing at the fork,
// buying the star, shopping, items -- and every minigame's controls.

const LIGHTS = [
  { label: "Red", color: "#e5484d" },
  { label: "Blue", color: "#2f7de1" },
  { label: "Green", color: "#30a46c" },
  { label: "Yellow", color: "#f5b800" },
];
const TEAM = ["#2f7de1", "#e14b4b"];

function place(s: RallyState, seat: number) {
  return standings(s).findIndex((p) => p.seat === seat) + 1;
}

function stats(s: RallyState, seat: number) {
  const p = playerOf(s, seat);
  return [
    { label: "Stars", value: `⭐ ${p.stars}` },
    { label: "Coins", value: `🪙 ${p.coins}` },
    { label: "Place", value: `${place(s, seat)} of ${s.players.length}` },
    ...(p.items.length ? [{ label: "Items", value: p.items.map((i) => ITEMS[i].name).join(", ") }] : []),
  ];
}

export function phoneViewFor(v: RallyView, seat: number, isHost: boolean): PhoneView {
  const s = v.board;
  const p = playerOf(s, seat);

  if (s.phase === "setup") {
    return {
      title: "⭐ Star Rally",
      subtitle: `Welcome, ${p.name}!`,
      note: `Roll, race round the board, and buy stars (${STAR_PRICE} coins each). A minigame after every round. Bonus stars at the end for: ${BONUS_STARS.map((b) => b.blurb).join("; ")}.`,
      choices: isHost ? TURN_CHOICES.map((n) => ({ id: `turns:${n}`, label: `${n} turns${n === s.turns ? " ✓" : ""}` })) : undefined,
      actions: isHost ? [{ id: "begin", label: "Start the rally!", style: "primary" }] : undefined,
      waiting: !isHost,
    };
  }

  if (s.phase === "over") {
    const won = s.winner?.includes(seat);
    const bonus = s.bonus.filter((b) => b.winners.includes(seat)).map((b) => b.name);
    return {
      title: won ? "🏆 You win!" : `You came ${place(s, seat)}${["st", "nd", "rd"][place(s, seat) - 1] ?? "th"}`,
      subtitle: `⭐ ${p.stars} stars · 🪙 ${p.coins} coins`,
      note: bonus.length ? `Bonus stars: ${bonus.join(", ")}` : "No bonus stars this time.",
      actions: [...(isHost ? [{ id: "again", label: "Play again", style: "primary" as const }] : []), { id: "exit", label: "Back to the Wii Menu", style: "muted" as const }],
    };
  }

  // Minigames.
  const m = v.mg;
  if (m) {
    const def = MINIGAMES[m.state.id];
    const team = m.state.teams ? (m.state.teams[0].includes(seat) ? 0 : 1) : -1;
    const teamNote = m.state.teams
      ? `You're on the ${team === 0 ? "blue" : "red"} team${m.state.teams[team].length > 1 ? ` with ${m.state.teams[team].filter((x) => x !== seat).map((x) => playerOf(s, x).name).join(" & ")}` : ", on your own"}.`
      : "Everyone for themselves.";
    if (m.stage === "reveal") return { title: def.name, subtitle: "Minigame time!", note: teamNote, waiting: true };
    if (m.stage === "intro") {
      const ready = m.ready.includes(seat);
      return {
        title: def.name,
        subtitle: teamNote,
        note: `${def.howTo}\n🎮 ${def.controls}`,
        actions: [ready ? { id: "noop", label: "Ready! Waiting for the others…", style: "muted", disabled: true } : { id: "ready", label: "I'm ready!", style: "primary" }],
      };
    }
    if (m.stage === "results") {
      const won = m.payouts?.[seat] ?? 0;
      return { title: won >= 10 ? "You won! 🎉" : won > 0 ? "Not bad!" : "Next time!", subtitle: `+${won} coins`, note: `Back to the board…`, waiting: true };
    }
    // Playing.
    const d = m.state.d;
    const accent = team >= 0 ? TEAM[team] : "#f0a32a";
    switch (m.state.id) {
      case "sprint":
      case "tug":
        return { title: def.name, subtitle: `Taps: ${d.taps[seat]}`, pad: { noStick: true, accent, buttons: [{ id: "mg:tap", label: "TAP!", color: accent }] } };
      case "quickdraw": {
        const fouled = d.fouled.includes(seat);
        return {
          title: "Watch the TV…",
          subtitle: `Round ${d.round} of ${d.rounds} · ${"★".repeat(d.wins[seat]) || "no wins yet"}`,
          pad: { noStick: true, accent, buttons: [{ id: "mg:tap", label: fouled ? "Too early!" : "DRAW!", color: fouled ? "#555" : "#e14b4b", disabled: fouled }] },
        };
      }
      case "lights": {
        const out = seat in d.out;
        return {
          title: out ? "You're out!" : d.stage === "show" ? "Watch the TV!" : "Your turn: repeat it!",
          subtitle: out ? "Watch the others." : d.stage === "input" ? `${d.got[seat]} of ${d.seq.length}` : `${d.seq.length} colours`,
          pad: { noStick: true, buttons: LIGHTS.map((l, i) => ({ id: `mg:c${i}`, label: l.label, color: l.color, disabled: out || d.stage !== "input" })) },
        };
      }
      case "potato": {
        const mine = d.holder === seat;
        const out = !d.alive.includes(seat);
        return {
          title: out ? "💥 Boom! You're out" : mine ? "💣 You've got the bomb!" : "Phew, not you…",
          pad: { noStick: true, buttons: [{ id: "mg:pass", label: mine && !out ? "PASS IT!" : "…", color: mine && !out ? "#e14b4b" : "#555", disabled: !mine || out }] },
        };
      }
      case "coins":
        return { title: "Grab the coins!", subtitle: `🪙 ${d.score[seat]}${d.dizzy[seat] > 0 ? " · dizzy!" : ""}`, pad: { accent, buttons: [] } };
      case "count": {
        const showing = m.state.t < d.showFor;
        const answered = seat in d.answers;
        if (showing) return { title: "Count the stars on the TV!", note: "Quick — they won't stay long.", waiting: true };
        if (answered) return { title: "Locked in!", note: "Waiting for the others…", waiting: true };
        return { title: "How many stars?", choices: d.options.map((n: number) => ({ id: `mg:n${n}`, label: String(n) })) };
      }
    }
    return { title: def.name, waiting: true };
  }

  // The board.
  // Between the last move and the minigame starting, nobody is "up".
  const upSeat = s.phase === "minigame" ? undefined : currentSeat(s);
  const mine = upSeat === seat;
  const who = upSeat === undefined ? "" : playerOf(s, upSeat).name;
  const base = { stats: stats(s, seat), note: s.last?.text ?? s.log[0]?.text };
  if (!mine) {
    return { ...base, title: s.phase === "minigame" ? "Minigame time!" : `${who}'s turn`, subtitle: `Turn ${s.turn} of ${s.turns}`, waiting: true };
  }
  if (s.phase === "turn") {
    return {
      ...base,
      title: "Your turn!",
      subtitle: `Turn ${s.turn} of ${s.turns}`,
      actions: [
        { id: "roll", label: "🎲 Roll the die", style: "primary" },
        ...(p.items.includes("double") ? [{ id: "roll:double", label: "🎲🎲 Roll the Double Die", style: "primary" as const }] : []),
        ...ITEM_ORDER.filter((k) => k !== "double" && p.items.includes(k)).map((k) => ({ id: `item:${k}`, label: `Use ${ITEMS[k].name} — ${ITEMS[k].blurb}`, style: "muted" as const })),
      ],
    };
  }
  if (s.phase === "prompt" && s.pending) {
    const q = s.pending;
    if (q.kind === "junction") return { ...base, title: "A fork in the road!", note: "The shortcut is quicker, but it's full of red and ? spaces.", choices: q.options.map((o) => ({ id: `ans:${o.id}`, label: o.label })) };
    if (q.kind === "star")
      return {
        ...base,
        title: "⭐ The star!",
        note: `Buy it for ${STAR_PRICE} coins? You have ${p.coins}.`,
        actions: [
          { id: "ans:buy", label: `Buy the star (${STAR_PRICE} coins)`, style: "primary" },
          { id: "ans:no", label: "No thanks", style: "muted" },
        ],
      };
    if (q.kind === "shop")
      return {
        ...base,
        title: "🛒 The shop",
        note: `You have ${p.coins} coins and room for ${3 - p.items.length} more item${3 - p.items.length === 1 ? "" : "s"}.`,
        actions: [
          ...ITEM_ORDER.map((k) => ({ id: `ans:${k}`, label: `${ITEMS[k].name} (${ITEMS[k].price}) — ${ITEMS[k].blurb}`, style: "muted" as const, disabled: p.coins < ITEMS[k].price })),
          { id: "ans:leave", label: "Leave the shop", style: "muted" as const },
        ],
      };
    if (q.kind === "pick") return { ...base, title: "Pick Die: choose your roll", choices: Array.from({ length: 10 }, (_, i) => ({ id: `ans:${i + 1}`, label: String(i + 1) })) };
    if (q.kind === "target")
      return {
        ...base,
        title: "Coin Grabber: rob who?",
        choices: s.players.filter((o) => o.seat !== seat).map((o) => ({ id: `ans:${o.seat}`, label: `${o.name} · 🪙 ${o.coins}` })),
      };
  }
  if (s.phase === "moving") return { ...base, title: `Rolled ${s.roll?.total ?? "?"}!`, subtitle: `${s.stepsLeft} to go…`, waiting: true };
  return { ...base, title: "Your turn", waiting: true };
}
