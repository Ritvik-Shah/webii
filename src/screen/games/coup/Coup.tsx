import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PhoneCard, PhoneTab, PhoneView } from "../../../../shared/protocol";
import type { GameProps } from "../types";
import { CoupTable, REFERENCE, bannerOf, type CoupTableState } from "./CoupTable";
import {
  ACTIONS,
  CHARACTER_COLOR,
  CHARACTER_NAME,
  act,
  allowAll,
  availableActions,
  describeDeclared,
  holds,
  isAlive,
  legalTargets,
  newGame,
  publicView,
  type CoupState,
} from "./rules";

/**
 * How long a challenge/block window stays open. At a real table there is
 * no clock -- people just stop objecting -- but a phone that has gone to
 * sleep would otherwise hold everyone up forever, so silence is taken as
 * "allow" once this runs out. Everyone tapping Allow closes it sooner.
 */
const RESPONSE_MS = 20000;

function displayName(players: GameProps["players"], seat: number): string {
  const info = players[seat];
  return info ? info.mii.name || `Player ${info.player}` : `Seat ${seat + 1}`;
}

export function Coup({ send, subscribe, onExit, players, publish, spectators }: GameProps) {
  const names = useMemo(() => players.map((_, i) => displayName(players, i)), [players]);
  const [state, setState] = useState<CoupState>(() =>
    newGame(
      players.map((_, i) => displayName(players, i)),
      Math.random,
      Math.floor(Math.random() * players.length),
    ),
  );
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const playersRef = useRef(players);
  playersRef.current = players;
  const sendRef = useRef(send);
  sendRef.current = send;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const stateRef = useRef(state);
  stateRef.current = state;

  const windowOpen = state.phase.kind === "respond" || state.phase.kind === "respond-block";

  // ---------------------------------------------------------------------
  // Response clock
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!windowOpen) {
      setDeadline(null);
      return;
    }
    const until = Date.now() + RESPONSE_MS;
    setDeadline(until);
    const opened = state.windowId;
    const timer = window.setTimeout(() => {
      setState((current) => (current.windowId === opened ? allowAll(current) : current));
    }, RESPONSE_MS);
    return () => window.clearTimeout(timer);
  }, [windowOpen, state.windowId]);

  useEffect(() => {
    if (deadline === null) return;
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, [deadline]);

  const secondsLeft = deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));

  // ---------------------------------------------------------------------
  // Phone views: each phone only ever hears about its own influence.
  // ---------------------------------------------------------------------
  // The same public tabs for every phone: the table, and the cheat sheet.
  const tabs = useMemo((): PhoneTab[] => {
    const table = publicView(state);
    const banner = bannerOf(names, table);
    const tableTab: PhoneTab = {
      id: "table",
      label: "Table",
      note: [
        `${banner.headline}${banner.detail ? ` — ${banner.detail}` : ""}`,
        `Treasury ${table.treasury} coins · Court deck ${table.deckCount} cards`,
        ...table.log.slice(0, 4).map((line) => `· ${line}`),
      ].join("\n"),
      rows: [
        { header: true, cells: ["Player", "Coins", "Influence", "Lost"] },
        ...table.seats.map((seat, i) => ({
          cells: [
            `${i === state.turn ? "▶ " : ""}${names[i]}`,
            String(seat.coins),
            seat.hidden > 0 ? "🂠".repeat(seat.hidden) : "out",
            seat.revealed.map((c) => CHARACTER_NAME[c]).join(", ") || "—",
          ],
          dim: seat.hidden === 0,
        })),
      ],
      mirror: true,
    };
    const sheetTab: PhoneTab = {
      id: "sheet",
      label: "Cheat sheet",
      note: "Any character claim can be challenged. With 10+ coins you must Coup. Lose both influences and you're out.",
      rows: [
        { header: true, cells: ["Who", "Action", "Counter"] },
        ...REFERENCE.map((r) => ({ cells: [r.name, r.action, r.counter], color: r.character ? CHARACTER_COLOR[r.character] : "#5b6478" })),
      ],
    };
    return [tableTab, sheetTab];
  }, [state, names]);

  useEffect(() => {
    const roster = playersRef.current;
    const phase = state.phase;
    const turnName = names[state.turn];

    roster.forEach((info, seat) => {
      const mine = state.seats[seat];
      const hand: PhoneCard[] = [
        ...mine.hand.map((card) => ({
          id: `card:${card.id}`,
          label: CHARACTER_NAME[card.character],
          color: CHARACTER_COLOR[card.character],
        })),
        ...mine.revealed.map((card) => ({
          id: `dead:${card.id}`,
          label: `${CHARACTER_NAME[card.character]}\n(lost)`,
          color: CHARACTER_COLOR[card.character],
          playable: false,
        })),
      ];
      const purse = `${mine.coins} coin${mine.coins === 1 ? "" : "s"} · ${mine.hand.length} influence`;
      const base = { subtitle: purse, cards: hand, cardStyle: "tall" as const };
      let view: PhoneView;

      if (phase.kind === "over") {
        view = {
          ...base,
          title: phase.winner === seat ? "You win!" : `${names[phase.winner]} wins`,
          note: phase.winner === seat ? "Last one standing in the court." : "Better luck next coup.",
          actions: [{ id: "exit", label: "Back to the Wii Menu", style: "primary" }],
        };
      } else if (!isAlive(state, seat)) {
        view = { ...base, title: "You're out", note: "Both influences lost. Watch the rest on the TV.", waiting: true };
      } else if (phase.kind === "lose" && phase.seat === seat) {
        view = {
          ...base,
          title: "Lose an influence",
          note: `${phase.reason}. Tap the card you'll turn face up.`,
          cards: mine.hand.map((card) => ({
            id: `lose:${card.id}`,
            label: CHARACTER_NAME[card.character],
            color: CHARACTER_COLOR[card.character],
            playable: true,
          })),
        };
      } else if (phase.kind === "exchange" && state.turn === seat) {
        const left = phase.keep - phase.kept.length;
        view = {
          ...base,
          title: `Keep ${left} more`,
          note: "Tap the cards you want to keep. The rest go back into the court deck.",
          cards: phase.options.map((card) => ({
            id: `keep:${card.id}`,
            label: phase.kept.includes(card.id) ? `${CHARACTER_NAME[card.character]}\n✓ kept` : CHARACTER_NAME[card.character],
            color: CHARACTER_COLOR[card.character],
            playable: !phase.kept.includes(card.id),
          })),
        };
      } else if (phase.kind === "action" && state.turn === seat) {
        const options = availableActions(state, seat);
        const mustCoup = mine.coins >= 10;
        view = {
          ...base,
          title: "Your turn",
          note: mustCoup ? "You have 10 or more coins: you must Coup." : undefined,
          actions: options.map(({ kind, enabled }) => {
            const info = ACTIONS[kind];
            const claim = info.claim ? ` · ${CHARACTER_NAME[info.claim]}${holds(state, seat, info.claim) ? "" : " (bluff)"}` : "";
            return {
              id: `do:${kind}`,
              label: `${info.label}${claim} — ${info.blurb.toLowerCase()}`,
              style: kind === "coup" || kind === "assassinate" ? ("danger" as const) : ("muted" as const),
              disabled: !enabled,
            };
          }),
        };
      } else if (phase.kind === "target" && state.turn === seat) {
        view = {
          ...base,
          title: `${ACTIONS[phase.action].label} who?`,
          choices: legalTargets(state, seat).map((t) => ({
            id: `target:${t}`,
            label: `${names[t]} · ${state.seats[t].coins} coins · ${state.seats[t].hand.length} influence`,
          })),
          actions: [{ id: "back", label: "Back", style: "muted" }],
        };
      } else if (phase.kind === "respond" && phase.awaiting.includes(seat) && state.declared) {
        const d = state.declared;
        const info = ACTIONS[d.kind];
        const actions: NonNullable<PhoneView["actions"]> = [];
        if (phase.canChallenge && info.claim) {
          actions.push({ id: "challenge", label: `Challenge — they don't have the ${CHARACTER_NAME[info.claim]}`, style: "danger" });
        }
        if (phase.canBlock.includes(seat)) {
          for (const character of info.blockedBy) {
            const bluff = holds(state, seat, character) ? "" : " (bluff)";
            actions.push({ id: `block:${character}`, label: `Block with ${CHARACTER_NAME[character]}${bluff}`, style: "primary" });
          }
        }
        actions.push({ id: "allow", label: "Allow", style: "muted" });
        view = {
          ...base,
          title: describeDeclared(names, d),
          note:
            d.target === seat
              ? `That's you! Challenge, block, or let it happen.`
              : phase.canChallenge
                ? "Call the bluff, or let it go."
                : "Anyone may block this with a Duke.",
          actions,
        };
      } else if (phase.kind === "respond-block" && phase.awaiting.includes(seat) && state.block) {
        const b = state.block;
        view = {
          ...base,
          title: `${names[b.blocker]} blocks with the ${CHARACTER_NAME[b.character]}`,
          note: state.declared?.actor === seat ? "They're blocking you. Think they're lying?" : "Think they're lying?",
          actions: [
            { id: "challenge", label: `Challenge — they don't have the ${CHARACTER_NAME[b.character]}`, style: "danger" },
            { id: "allow", label: "Allow the block", style: "muted" },
          ],
        };
      } else {
        // Someone else is deciding something.
        let title = `${turnName}'s turn`;
        if (phase.kind === "lose") title = `${names[phase.seat]} is losing an influence`;
        else if (phase.kind === "exchange") title = `${turnName} is exchanging`;
        else if (state.block && phase.kind === "respond-block") title = `${names[state.block.blocker]} blocked`;
        else if (state.declared && phase.kind === "respond") title = describeDeclared(names, state.declared);
        view = { ...base, title, note: "Keep your poker face.", waiting: true };
      }

      sendRef.current({ type: "phone-view", view: { ...view, tabs, mainTab: "Your cards" }, to: info.player });
    });
  }, [state, names, tabs]);

  // A short buzz for whoever just became the one who has to act.
  const lastBuzzRef = useRef("");
  useEffect(() => {
    const phase = state.phase;
    let seats: number[] = [];
    if (phase.kind === "action" || phase.kind === "exchange") seats = [state.turn];
    else if (phase.kind === "lose") seats = [phase.seat];
    else if (phase.kind === "respond" || phase.kind === "respond-block") seats = phase.awaiting;
    const key = `${phase.kind}:${state.windowId}:${state.turn}:${seats.join(",")}`;
    if (key === lastBuzzRef.current) return;
    const previous = lastBuzzRef.current;
    lastBuzzRef.current = key;
    // Only buzz when a new decision appears, not as people drop out of a window.
    if (previous.startsWith(`${phase.kind}:${state.windowId}:`)) return;
    for (const seat of seats) {
      const info = playersRef.current[seat];
      if (info) sendRef.current({ type: "haptic", pattern: [40], to: info.player });
    }
  }, [state]);

  // Hand the phones back to the ordinary remote on the way out.
  useEffect(() => {
    return () => {
      for (const info of playersRef.current) {
        sendRef.current({ type: "phone-view", view: null, to: info.player });
      }
    };
  }, []);

  // ---------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------
  const handleAction = useCallback((playerNumber: number, id: string) => {
    const seat = playersRef.current.findIndex((info) => info.player === playerNumber);
    if (seat < 0) return;
    if (id === "exit") {
      if (stateRef.current.phase.kind === "over") onExitRef.current();
      return;
    }
    setState((current) => act(current, seat, id));
  }, []);

  useEffect(() => {
    return subscribe((msg, player) => {
      if (msg.type === "action") handleAction(player, msg.id);
    });
  }, [subscribe, handleAction]);

  useEffect(() => {
    if (state.phase.kind !== "over") return;
    return subscribe((msg) => {
      if (msg.type === "button" && msg.button === "A" && msg.state === "down") onExitRef.current();
    });
  }, [state.phase.kind, subscribe]);

  // ---------------------------------------------------------------------
  // Table: the TV and every mirror draw the same public view.
  // ---------------------------------------------------------------------
  const tableState: CoupTableState = useMemo(
    () => ({ players, table: publicView(state), secondsLeft }),
    [players, state, secondsLeft],
  );

  useEffect(() => {
    publish(tableState);
    // A new viewer (a /watch screen, or a phone opening its Table tab)
    // gets the table straight away rather than at the next heartbeat.
  }, [tableState, publish, spectators]);

  // A mirror that joins mid-game needs something to draw before the next move.
  useEffect(() => {
    const beat = window.setInterval(() => publish(tableState), 2000);
    return () => window.clearInterval(beat);
  }, [tableState, publish]);

  return <CoupTable state={tableState} />;
}
