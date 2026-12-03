import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameProps } from "../types";
import { playButtonBlip, playLaunchChime } from "../../../lib/sound";
import { RallyTable, type MgStage, type RallyView } from "./RallyTable";
import { phoneViewFor } from "./phone";
import {
  answer,
  begin,
  currentSeat,
  finishMinigame,
  newRally,
  nextPlayer,
  payouts,
  roll,
  setTurns,
  step,
  useItem,
  type ItemKind,
  type RallyState,
} from "./board";
import { chooseMinigame, mgInput, mgPublic, mgRank, mgStick, mgTick, startMinigame, type MgFormat, type MgState } from "./minigames";

const ROLL_SHOW_MS = 900;
const STEP_MS = 280;
const LANDED_MS = 1900;
const REVEAL_MS = 2600;
const INTRO_MAX_MS = 12000;
const RESULTS_MS = 4500;
const TICK_MS = 50;
const LIVE_PUBLISH_MS = 66;

interface MgRun {
  stage: MgStage;
  state: MgState;
  ready: number[];
  ranking: number[][] | null;
  payouts: Record<number, number> | null;
  until: number;
}

function nameOf(info: GameProps["players"][number]) {
  return info.mii.name || `Player ${info.player}`;
}

export function Rally({ send, subscribe, onExit, players, publish, spectators }: GameProps) {
  const [board, setBoardState] = useState<RallyState>(() => newRally(players.map(nameOf), Math.random, 10));
  const boardRef = useRef(board);
  const mgRef = useRef<MgRun | null>(null);
  const lastMgRef = useRef<string | null>(null);
  const [mgVersion, setMgVersion] = useState(0);
  const nextStepAt = useRef(0);
  const landedAt = useRef(0);
  const sendRef = useRef(send);
  sendRef.current = send;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const playersRef = useRef(players);
  playersRef.current = players;
  const hostSeat = 0;
  const hostName = players[0] ? nameOf(players[0]) : "Player 1";

  const setBoard = useCallback((next: RallyState) => {
    boardRef.current = next;
    setBoardState(next);
  }, []);
  const bumpMg = useCallback(() => setMgVersion((n) => n + 1), []);

  // What the TV, the mirrors and the phones are all built from.
  const viewOf = useCallback(
    (): RallyView => {
      const m = mgRef.current;
      return {
        players: playersRef.current,
        board: boardRef.current,
        hostName,
        mg: m ? { stage: m.stage, state: mgPublic(m.state), ready: [...m.ready], ranking: m.ranking, payouts: m.payouts } : null,
      };
    },
    [hostName],
  );
  // Rebuilt whenever the board or the minigame moves on.
  const view = useMemo(() => viewOf(), [board, mgVersion, viewOf]);

  // ---------------------------------------------------------------------
  // Phones: refreshed often, sent only when they change.
  // ---------------------------------------------------------------------
  const sentRef = useRef(new Map<number, string>());
  const refreshPhones = useCallback(() => {
    const v = viewOf();
    // Phones see the full minigame state (they need it to show their own
    // controls); the TV and mirrors get the public version.
    const m = mgRef.current;
    const forPhones: RallyView = m ? { ...v, mg: { ...v.mg!, state: m.state } } : v;
    playersRef.current.forEach((info, seat) => {
      const pv = phoneViewFor(forPhones, seat, seat === hostSeat);
      const json = JSON.stringify(pv);
      if (sentRef.current.get(info.player) === json) return;
      sentRef.current.set(info.player, json);
      sendRef.current({ type: "phone-view", view: pv, to: info.player });
    });
  }, [viewOf]);

  useEffect(() => {
    refreshPhones();
  }, [board, mgVersion, refreshPhones]);

  // A buzz for whoever's turn it now is.
  const buzzedRef = useRef("");
  useEffect(() => {
    if (board.phase !== "turn") return;
    const key = `${board.turn}:${board.current}`;
    if (buzzedRef.current === key) return;
    buzzedRef.current = key;
    const info = playersRef.current[currentSeat(board)];
    if (info) sendRef.current({ type: "haptic", pattern: [60, 40, 60], to: info.player });
  }, [board]);

  useEffect(() => {
    sendRef.current({ type: "turn", player: 0, label: "Star Rally" });
    const roster = playersRef.current;
    return () => {
      for (const info of roster) sendRef.current({ type: "phone-view", view: null, to: info.player });
    };
  }, []);

  // ---------------------------------------------------------------------
  // Publishing to /watch: on every change, and often while a minigame runs.
  // ---------------------------------------------------------------------
  const publishRef = useRef(publish);
  publishRef.current = publish;
  useEffect(() => {
    publish(view);
  }, [view, publish, spectators]);
  useEffect(() => {
    const beat = window.setInterval(() => publishRef.current(viewOf()), 2000);
    return () => window.clearInterval(beat);
  }, [viewOf]);

  // ---------------------------------------------------------------------
  // The clock: board animation and minigames.
  // ---------------------------------------------------------------------
  useEffect(() => {
    let last = performance.now();
    let lastLive = 0;
    let lastPhones = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const b = boardRef.current;

      if (b.phase === "moving" && now >= nextStepAt.current) {
        nextStepAt.current = now + STEP_MS;
        setBoard(step(b, Math.random));
        return;
      }
      if (b.phase === "landed") {
        if (!landedAt.current) landedAt.current = now;
        if (now - landedAt.current >= LANDED_MS) {
          landedAt.current = 0;
          setBoard(nextPlayer(b, Math.random));
        }
        return;
      }
      if (b.phase !== "minigame") return;

      let m = mgRef.current;
      if (!m) {
        const id = chooseMinigame(b.format as MgFormat, Math.random, lastMgRef.current);
        lastMgRef.current = id;
        m = { stage: "reveal", state: startMinigame(id, b.format as MgFormat, b.players.map((p) => p.seat), b.teams, Math.random), ready: [], ranking: null, payouts: null, until: now + REVEAL_MS };
        mgRef.current = m;
        playLaunchChime();
        for (const info of playersRef.current) sendRef.current({ type: "haptic", pattern: [80], to: info.player });
        bumpMg();
        return;
      }
      if (m.stage === "reveal" && now >= m.until) {
        m.stage = "intro";
        m.until = now + INTRO_MAX_MS;
        bumpMg();
      } else if (m.stage === "intro" && (now >= m.until || m.ready.length >= m.state.seats.length)) {
        m.stage = "play";
        bumpMg();
      } else if (m.stage === "play") {
        mgTick(m.state, dt, Math.random);
        if (m.state.done) {
          m.ranking = mgRank(m.state);
          m.payouts = payouts(b, m.ranking);
          m.stage = "results";
          m.until = now + RESULTS_MS;
          playLaunchChime();
          bumpMg();
        } else {
          if (now - lastLive >= LIVE_PUBLISH_MS) {
            lastLive = now;
            bumpMg();
          }
          if (now - lastPhones >= 150) {
            lastPhones = now;
            refreshPhones();
          }
        }
      } else if (m.stage === "results" && now >= m.until) {
        const ranking = m.ranking!;
        mgRef.current = null;
        setBoard(finishMinigame(b, ranking, Math.random));
        bumpMg();
      }
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [setBoard, bumpMg, refreshPhones]);

  // ---------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------
  const handle = useCallback(
    (player: number, id: string) => {
      const seat = playersRef.current.findIndex((p) => p.player === player);
      if (seat < 0) return;
      const b = boardRef.current;
      const m = mgRef.current;
      if (id === "exit") {
        if (b.phase === "over") onExitRef.current();
        return;
      }
      if (b.phase === "setup") {
        if (seat !== hostSeat) return;
        if (id.startsWith("turns:")) setBoard(setTurns(b, Number(id.slice(6))));
        if (id === "begin") {
          playLaunchChime();
          setBoard(begin(b));
        }
        return;
      }
      if (b.phase === "over") {
        if (id === "again" && seat === hostSeat) {
          mgRef.current = null;
          setBoard(newRally(playersRef.current.map(nameOf), Math.random, b.turns));
        }
        return;
      }
      if (m) {
        if (id === "ready" && m.stage === "intro" && !m.ready.includes(seat)) {
          m.ready.push(seat);
          bumpMg();
        } else if (id.startsWith("mg:") && m.stage === "play") {
          mgInput(m.state, seat, id.slice(3), Math.random);
        }
        return;
      }
      let next = b;
      if (id === "roll") next = roll(b, seat, Math.random);
      else if (id === "roll:double") next = roll(b, seat, Math.random, { double: true });
      else if (id.startsWith("item:")) next = useItem(b, seat, id.slice(5) as ItemKind, Math.random);
      else if (id.startsWith("ans:")) next = answer(b, seat, id.slice(4), Math.random);
      if (next === b) return;
      playButtonBlip();
      if (next.phase === "moving") nextStepAt.current = performance.now() + (b.phase === "moving" || b.phase === "prompt" ? STEP_MS : ROLL_SHOW_MS);
      if (next.roll && !b.roll) nextStepAt.current = performance.now() + ROLL_SHOW_MS;
      setBoard(next);
    },
    [setBoard, bumpMg],
  );

  useEffect(() => {
    return subscribe((msg, player) => {
      if (msg.type === "action") handle(player, msg.id);
      else if (msg.type === "stick") {
        const m = mgRef.current;
        const seat = playersRef.current.findIndex((p) => p.player === player);
        if (m && m.stage === "play" && seat >= 0) mgStick(m.state, seat, msg.x, msg.y);
      } else if (msg.type === "button" && msg.button === "A" && msg.state === "down" && boardRef.current.phase === "over") onExitRef.current();
    });
  }, [subscribe, handle]);

  return <RallyTable v={view} />;
}
