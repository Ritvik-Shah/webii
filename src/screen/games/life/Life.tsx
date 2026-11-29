import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameProps } from "../types";
import { playButtonBlip, playLaunchChime } from "../../../lib/sound";
import { LifeTable, type LifeTableState } from "./LifeTable";
import { HOME, applyPhone, phoneViewFor, type Nav } from "./phone";
import { begin, newLife, publicView, setStartAge, type LifeState } from "./rules";

function nameOf(info: GameProps["players"][number]) {
  return info.mii.name || `Player ${info.player}`;
}

export function Life({ send, subscribe, onExit, players, publish, spectators }: GameProps) {
  const [state, setState] = useState<LifeState>(() => newLife(players.map(nameOf), Math.random, 18));
  const [navs, setNavs] = useState<Record<number, Nav>>({});
  const stateRef = useRef(state);
  stateRef.current = state;
  const navsRef = useRef(navs);
  navsRef.current = navs;
  const sendRef = useRef(send);
  sendRef.current = send;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const playersRef = useRef(players);
  playersRef.current = players;
  const hostPlayer = players[0]?.player;
  const hostName = players[0] ? nameOf(players[0]) : "Player 1";

  // ---------------------------------------------------------------------
  // Phones: only send a view when it actually changed.
  // ---------------------------------------------------------------------
  const sentRef = useRef(new Map<number, string>());
  useEffect(() => {
    playersRef.current.forEach((info, seat) => {
      const view = phoneViewFor(state, seat, navs[seat] ?? HOME, info.player === hostPlayer);
      const json = JSON.stringify(view);
      if (sentRef.current.get(info.player) === json) return;
      sentRef.current.set(info.player, json);
      sendRef.current({ type: "phone-view", view, to: info.player });
    });
  }, [state, navs, hostPlayer]);

  // A buzz when something new needs your answer: an invite or a decision.
  const pendingRef = useRef(new Map<number, string>());
  useEffect(() => {
    playersRef.current.forEach((info, seat) => {
      const p = state.people[seat];
      const key = [...state.requests.filter((q) => q.to === seat).map((q) => q.id), ...p.events.map((e) => e.id + e.title)].join(",");
      const before = pendingRef.current.get(seat) ?? "";
      pendingRef.current.set(seat, key);
      if (key && key !== before && key.length > before.length) sendRef.current({ type: "haptic", pattern: [40, 40, 40], to: info.player });
    });
  }, [state]);

  // The year turning is an event of its own.
  const yearRef = useRef(state.year);
  useEffect(() => {
    if (state.year === yearRef.current) return;
    yearRef.current = state.year;
    playLaunchChime();
    for (const info of playersRef.current) sendRef.current({ type: "haptic", pattern: [80], to: info.player });
  }, [state.year]);

  useEffect(() => {
    sendRef.current({ type: "turn", player: 0, label: "Lifetimes" });
    const roster = playersRef.current;
    return () => {
      for (const info of roster) sendRef.current({ type: "phone-view", view: null, to: info.player });
    };
  }, []);

  // ---------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------
  const handle = useCallback(
    (player: number, id: string) => {
      const seat = playersRef.current.findIndex((p) => p.player === player);
      if (seat < 0) return;
      const s = stateRef.current;
      if (id === "exit") {
        if (s.phase === "over") onExitRef.current();
        return;
      }
      if (player === hostPlayer) {
        if (id.startsWith("setup:age:")) return setState(setStartAge(s, Number(id.slice(10)), Math.random));
        if (id === "setup:begin") {
          playLaunchChime();
          return setState(begin(s));
        }
        if (id === "again" && s.phase === "over") {
          setNavs({});
          return setState(newLife(playersRef.current.map(nameOf), Math.random, s.startAge));
        }
      }
      const nav = navsRef.current[seat] ?? HOME;
      const out = applyPhone(s, seat, nav, id, Math.random);
      if (out.state !== s) {
        playButtonBlip();
        stateRef.current = out.state;
        setState(out.state);
      }
      // A turned year sends everyone back to their home screens.
      if (out.state.year !== s.year) setNavs({});
      else if (out.nav !== nav) setNavs((current) => ({ ...current, [seat]: out.nav }));
    },
    [hostPlayer],
  );

  useEffect(() => {
    return subscribe((msg, player) => {
      if (msg.type === "action") handle(player, msg.id);
      if (msg.type === "button" && msg.button === "A" && msg.state === "down" && stateRef.current.phase === "over") onExitRef.current();
    });
  }, [subscribe, handle]);

  // ---------------------------------------------------------------------
  // The TV, and every mirror, draw the same public view.
  // ---------------------------------------------------------------------
  const table: LifeTableState = useMemo(() => ({ players, life: publicView(state), hostName }), [players, state, hostName]);
  useEffect(() => {
    publish(table);
    // A new viewer (a /watch screen, or a phone opening its Table tab)
    // gets the table straight away rather than at the next heartbeat.
  }, [table, publish, spectators]);
  useEffect(() => {
    const beat = window.setInterval(() => publish(table), 2000);
    return () => window.clearInterval(beat);
  }, [table, publish]);

  return <LifeTable state={table} />;
}
