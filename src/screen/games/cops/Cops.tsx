import { useCallback, useEffect, useRef, useState } from "react";
import type { PhoneView } from "../../../../shared/protocol";
import type { GameProps, PlayerInfo } from "../types";
import { playButtonBlip, playLaunchChime } from "../../../lib/sound";
import { CopsTable, type CopsHudState } from "./CopsTable";
import { COP_BLUE, ROBBER_RED } from "./draw";
import {
  BUILDING_BY_ID,
  DASH_COOLDOWN,
  ITEMS,
  ITEM_ORDER,
  MAX_ITEM,
  ROUND_CHOICES,
  TIER_NAME,
  WEAPONS,
  agentOf,
  contextAction,
  doorNear,
  drawTeams,
  freeRobbers,
  newMatch,
  press,
  rematchTeams,
  setRoundMinutes,
  setStick,
  setTeams,
  startMatch,
  step,
  tierThreshold,
  viewOf,
  type GameEvent,
  type Match,
} from "./sim";
import { COPS_FRAME_VIEW, encodeFrame, type FrameSnapshot, type FullSnapshot } from "./wire";

/** Mirrors get positions this often; everything else a few times a second. */
const FRAME_HZ = 30;
const FULL_EVERY_MS = 250;
/** Phones are refreshed this often, and only sent anything when it changed. */
const PHONE_EVERY_MS = 150;

function nameOf(info: PlayerInfo) {
  return info.mii.name || `Player ${info.player}`;
}

function rosterOf(players: PlayerInfo[]) {
  return players.map((p) => ({
    player: p.player,
    look: { name: nameOf(p), shirt: p.mii.shirtColor, skin: p.mii.skinTone, hair: p.mii.hairColor },
  }));
}

export function Cops({ send, subscribe, onExit, players, publish, spectators }: GameProps) {
  const matchRef = useRef<Match | null>(null);
  if (!matchRef.current) {
    matchRef.current = newMatch(rosterOf(players), drawTeams(players.map((p) => p.player), Math.random), Math.random);
  }
  const hostPlayer = players[0]?.player ?? 1;
  const hostName = players[0] ? nameOf(players[0]) : "Player 1";
  const [hud, setHud] = useState<CopsHudState>(() => ({ view: viewOf(matchRef.current!), hostName }));

  const sendRef = useRef(send);
  sendRef.current = send;
  const publishRef = useRef(publish);
  publishRef.current = publish;
  const spectatorsRef = useRef(spectators);
  spectatorsRef.current = spectators;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const playersRef = useRef(players);
  playersRef.current = players;
  /** Recent alarms, so cops' phones can shout about them for a few seconds. */
  const alertRef = useRef<{ text: string; until: number } | null>(null);
  /** Last view sent to each phone, to skip identical resends. */
  const sentRef = useRef(new Map<number, string>());
  /** D-pad fallback for a phone that's showing the plain remote. */
  const dpadRef = useRef(new Map<number, Set<string>>());

  const buzz = useCallback((player: number, pattern: number[]) => {
    sendRef.current({ type: "haptic", pattern, to: player });
  }, []);

  // ---------------------------------------------------------------------
  // Events: haptics and sounds
  // ---------------------------------------------------------------------
  const handleEvents = useCallback(
    (events: GameEvent[]) => {
      const m = matchRef.current!;
      for (const e of events) {
        switch (e.kind) {
          case "start":
            playLaunchChime();
            for (const a of m.agents) buzz(a.player, [60]);
            break;
          case "alarm": {
            const site = BUILDING_BY_ID[e.site];
            alertRef.current = {
              text: e.site === "police" ? "📣 JAILBREAK at the jail door!" : `📣 ALARM at the ${site.name}!`,
              until: performance.now() + 5000,
            };
            for (const a of m.agents) if (a.role === "cop") buzz(a.player, [80, 60, 80]);
            break;
          }
          case "arrest":
            playButtonBlip();
            buzz(e.robber, [250]);
            buzz(e.cop, [40, 40, 40]);
            break;
          case "foil":
            buzz(e.robber, [120, 60, 120]);
            buzz(e.cop, [40]);
            break;
          case "stun":
            buzz(e.robber, [150]);
            break;
          case "upgrade":
            playLaunchChime();
            buzz(e.cop, [40, 40, 40, 40, 120]);
            break;
          case "heist":
          case "pickpocket":
          case "stash":
          case "buy":
            buzz(e.robber, [25]);
            break;
          case "rescue":
            buzz(e.robber, [40, 40, 120]);
            for (const p of e.freed) buzz(p, [120, 60, 120]);
            break;
          case "over":
            playLaunchChime();
            for (const a of m.agents) buzz(a.player, a.role === e.winner ? [60, 60, 60, 60, 200] : [400]);
            break;
          default:
            break;
        }
      }
    },
    [buzz],
  );

  // ---------------------------------------------------------------------
  // Phones
  // ---------------------------------------------------------------------
  const phoneViewFor = useCallback(
    (player: number): PhoneView | null => {
      const m = matchRef.current!;
      const a = agentOf(m, player);
      if (!a) return null;
      const cop = a.role === "cop";
      const accent = cop ? COP_BLUE : ROBBER_RED;
      const roleTitle = cop ? `🚓 Officer ${a.look.name}` : `🦹 ${a.look.name}, robber`;
      const crew = m.agents.filter((o) => o.role === a.role && o.player !== a.player).map((o) => o.look.name);
      const free = freeRobbers(m).length;
      const robbers = m.agents.filter((o) => o.role === "robber").length;

      if (m.phase === "setup") {
        const isHost = player === hostPlayer;
        return {
          title: cop ? "You're a COP 🚓" : "You're a ROBBER 🦹",
          subtitle: crew.length ? `With ${crew.join(", ")}` : cop ? "You're the whole police force." : "Flying solo.",
          note: cop
            ? "Catch every robber: tap Cuff right beside one. Reach a robbery in progress to stop it. Stopping crimes upgrades your weapon."
            : `Stay free for ${m.roundMinutes} minutes. Rob stores at their door, buy gear, stash cash at the Hideout, hop fences, and break your crew out of jail.`,
          choices: isHost
            ? ROUND_CHOICES.map((n) => ({ id: `round:${n}`, label: `${n} minute round${n === m.roundMinutes ? " ✓" : ""}` }))
            : undefined,
          actions: isHost
            ? [
                { id: "shuffle", label: "Shuffle teams", style: "muted" as const },
                { id: "start", label: "Start the round", style: "primary" as const },
              ]
            : undefined,
          pad: isHost ? undefined : { accent, buttons: [] },
          waiting: !isHost,
        };
      }

      if (m.phase === "over") {
        const won = m.winner === a.role;
        const mine = cop
          ? `You made ${a.stats.arrests} arrest${a.stats.arrests === 1 ? "" : "s"} and stopped ${a.crimesStopped} crimes.`
          : `You stole $${a.stats.loot}, pulled ${a.stats.heists} jobs and freed ${a.stats.rescues} from jail.`;
        return {
          title: won ? "You win! 🎉" : "You lose",
          subtitle: m.winner === "cop" ? "The cops locked everyone up." : "The robbers ran out the clock.",
          note: mine,
          actions: [
            ...(player === hostPlayer ? [{ id: "again", label: "Play again (teams swap)", style: "primary" as const }] : []),
            { id: "exit", label: "Back to the Wii Menu", style: "muted" as const },
          ],
        };
      }

      const act = contextAction(m, a);
      const alert = alertRef.current && alertRef.current.until > performance.now() ? alertRef.current.text : null;

      if (cop) {
        const weapon = WEAPONS[a.tier];
        const next = a.tier < TIER_NAME.length - 1 ? `${TIER_NAME[a.tier + 1]} at ${tierThreshold(m, a.tier + 1)}` : "fully upgraded";
        return {
          title: roleTitle,
          subtitle: m.phase === "countdown" ? `Get ready… ${Math.max(1, Math.ceil(m.countdown))}` : `${free}/${robbers} robbers still free`,
          note: (cop && alert) || act.hint || (a.sugar > 0 ? "🍩 Sugar rush!" : "Chase down a robber and tap Cuff when you're touching."),
          pad: {
            accent,
            stats: [
              { label: "Weapon", value: TIER_NAME[a.tier] },
              { label: "Stopped", value: String(a.crimesStopped) },
              { label: "Next", value: next },
              { label: "Arrests", value: String(a.stats.arrests) },
            ],
            buttons: [
              { id: "act", label: act.label.length > 12 ? act.label.split(" ")[0] : act.label, sub: act.label.includes(" ") ? act.label.split(" ").slice(1).join(" ") : undefined, color: "#2f9a4a", disabled: !act.enabled },
              weapon
                ? { id: "fire", label: `Fire`, sub: a.fireReady > 0 ? `${weapon.name} ${Math.ceil(a.fireReady)}s` : weapon.name, color: "#c98a1a", disabled: a.fireReady > 0 }
                : { id: "fire", label: "Fire", sub: `Taser at ${tierThreshold(m, 1)}`, disabled: true },
            ],
          },
        };
      }

      if (a.jailed) {
        return {
          title: "🔒 You're in jail",
          subtitle: `${free}/${robbers} of your crew still free`,
          note: `Out in ${Math.ceil(a.sentence)}s — or sooner, if a crewmate gets to the jail door and breaks you out.`,
          pad: { accent, buttons: [{ id: "act", label: "—", disabled: true }] },
          waiting: true,
        };
      }

      const atShop = !!doorNear(a, ["gear"]);
      return {
        title: roleTitle,
        subtitle: m.phase === "countdown" ? `Get ready… ${Math.max(1, Math.ceil(m.countdown))}` : `${free}/${robbers} robbers free · stay free!`,
        note: act.hint || (a.disguised > 0 ? "🥸 Disguised: nobody can cuff you." : a.sneakers > 0 ? "👟 Sneakers on!" : "Find a store to rob, or a pedestrian to pickpocket."),
        actions: atShop
          ? ITEM_ORDER.map((k) => ({
              id: `buy:${k}`,
              label: `Buy ${ITEMS[k].name} $${ITEMS[k].price} — ${ITEMS[k].blurb}`,
              style: "muted" as const,
              disabled: a.cash < ITEMS[k].price || a.items[k] >= MAX_ITEM,
            }))
          : undefined,
        pad: {
          accent,
          stats: [
            { label: "Cash", value: `$${a.cash}` },
            { label: "Stashed", value: `$${a.stashed}` },
            { label: "Wanted", value: a.heat > 0 ? "★".repeat(a.heat) : "—" },
          ],
          progress: a.task ? { label: a.task.kind === "rob" ? `Robbing the ${BUILDING_BY_ID[a.task.site].name}…` : "Picking the jail lock…", value: a.task.progress / a.task.duration } : undefined,
          buttons: [
            { id: "act", label: act.label, color: "#2f9a4a", disabled: !act.enabled },
            { id: "dash", label: "Dash", sub: a.dashReady > 0 ? `${Math.ceil(a.dashReady)}s` : `every ${DASH_COOLDOWN}s`, color: "#7a4fd6", disabled: a.dashReady > 0 || a.stunned > 0 },
            ...ITEM_ORDER.map((k) => ({
              id: `use:${k}`,
              label: ITEMS[k].name.split(" ")[0],
              sub: `×${a.items[k]}`,
              color: "#3f5f7a",
              disabled: a.items[k] <= 0 || a.stunned > 0,
            })),
          ],
        },
      };
    },
    [hostPlayer],
  );

  const refreshPhones = useCallback(() => {
    for (const info of playersRef.current) {
      const view = phoneViewFor(info.player);
      const json = JSON.stringify(view);
      if (sentRef.current.get(info.player) === json) continue;
      sentRef.current.set(info.player, json);
      sendRef.current({ type: "phone-view", view, to: info.player });
    }
  }, [phoneViewFor]);

  useEffect(() => {
    refreshPhones();
    const timer = window.setInterval(refreshPhones, PHONE_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [refreshPhones]);

  // Everyone plays at once: no phone is "waiting its turn".
  useEffect(() => {
    sendRef.current({ type: "turn", player: 0, label: "Cops & Robbers" });
    const roster = playersRef.current;
    return () => {
      for (const info of roster) sendRef.current({ type: "phone-view", view: null, to: info.player });
    };
  }, []);

  // ---------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------
  useEffect(() => {
    return subscribe((msg, player) => {
      const m = matchRef.current!;
      if (msg.type === "stick") {
        setStick(m, player, msg.x, msg.y);
        return;
      }
      if (msg.type === "button") {
        // The plain Wii remote works too: D-pad to walk, A to act, B to fire or dash.
        const held = dpadRef.current.get(player) ?? new Set<string>();
        dpadRef.current.set(player, held);
        if (["UP", "DOWN", "LEFT", "RIGHT"].includes(msg.button)) {
          if (msg.state === "down") held.add(msg.button);
          else held.delete(msg.button);
          const x = (held.has("RIGHT") ? 1 : 0) - (held.has("LEFT") ? 1 : 0);
          const y = (held.has("DOWN") ? 1 : 0) - (held.has("UP") ? 1 : 0);
          setStick(m, player, x, y);
          return;
        }
        if (msg.state !== "down") return;
        if (msg.button === "A") {
          if (m.phase === "over") onExitRef.current();
          else press(m, player, "act");
        }
        if (msg.button === "B") press(m, player, agentOf(m, player)?.role === "cop" ? "fire" : "dash");
        return;
      }
      if (msg.type !== "action") return;
      const id = msg.id;
      if (m.phase === "setup") {
        if (player !== hostPlayer) return;
        if (id.startsWith("round:")) setRoundMinutes(m, Number(id.slice(6)));
        if (id === "shuffle") setTeams(m, drawTeams(m.agents.map((a) => a.player), Math.random));
        if (id === "start") startMatch(m);
        refreshPhones();
        setHud({ view: viewOf(m), hostName });
        return;
      }
      if (m.phase === "over") {
        if (id === "exit") onExitRef.current();
        if (id === "again" && player === hostPlayer) {
          const cops = rematchTeams(m, Math.random);
          const next = newMatch(rosterOf(playersRef.current), cops, Math.random, m.roundMinutes);
          matchRef.current = next;
          refreshPhones();
          setHud({ view: viewOf(next), hostName });
        }
        return;
      }
      press(m, player, id);
      // Buttons should feel instant: don't wait for the next phone refresh.
      refreshPhones();
    });
  }, [subscribe, hostPlayer, hostName, refreshPhones]);

  // ---------------------------------------------------------------------
  // The loop: a fixed 60 Hz tick on a timer, not on animation frames, so
  // the game (and what the phones and mirrors see) keeps time even when
  // the TV's tab isn't the one being drawn. The canvas just draws the
  // latest view whenever it paints.
  // ---------------------------------------------------------------------
  const viewRef = useRef(hud.view);
  const lastFrameRef = useRef(0);
  const lastFullRef = useRef(0);
  const lastHudRef = useRef(0);

  useEffect(() => {
    let last = performance.now();
    const tick = () => {
      const m = matchRef.current!;
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const phaseBefore = m.phase;
      step(m, dt);
      if (m.events.length) {
        handleEvents(m.events);
        m.events.length = 0;
      }
      const v = viewOf(m);
      viewRef.current = v;
      const changed = m.phase !== phaseBefore;
      if (changed || now - lastHudRef.current > 200) {
        lastHudRef.current = now;
        setHud({ view: v, hostName });
      }
      if (changed) refreshPhones();
      if (changed || now - lastFullRef.current >= FULL_EVERY_MS) {
        lastFullRef.current = now;
        publishRef.current({ kind: "full", players: playersRef.current, hud: { view: v, hostName } } satisfies FullSnapshot);
      } else if (spectatorsRef.current > 0 && now - lastFrameRef.current >= 1000 / FRAME_HZ) {
        // Movement goes out on its own view so it never replaces the full
        // state on a mirror -- see wire.ts.
        lastFrameRef.current = now;
        sendRef.current({ type: "snapshot", view: COPS_FRAME_VIEW, state: encodeFrame(v) satisfies FrameSnapshot });
      }
    };
    const timer = window.setInterval(tick, 1000 / 60);
    return () => window.clearInterval(timer);
  }, [handleEvents, hostName, refreshPhones]);

  const frame = useCallback(() => viewRef.current, []);

  // Nobody's going to play again forever: drift back to the menu eventually.
  useEffect(() => {
    if (hud.view.phase !== "over") return;
    const timer = window.setTimeout(() => onExitRef.current(), 120000);
    return () => window.clearTimeout(timer);
  }, [hud.view.phase]);

  return <CopsTable frame={frame} hud={hud} players={players} />;
}
