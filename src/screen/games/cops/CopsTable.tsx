import { useRef } from "react";
import "./cops.css";
import { MiiAvatar } from "../../mii/MiiAvatar";
import type { PlayerInfo } from "../types";
import { useGameCanvas } from "../useGameCanvas";
import { COP_BLUE, ROBBER_RED, drawCity } from "./draw";
import { ITEMS, ITEM_ORDER, TIER_NAME, crewLoot, type AgentView, type MatchView } from "./sim";

export interface CopsHudState {
  view: MatchView;
  /** Who's on the clock to start things: player 1's name. */
  hostName: string;
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function miiFor(players: PlayerInfo[], player: number) {
  return players.find((p) => p.player === player)?.mii;
}

function Chip({ a, players }: { a: AgentView; players: PlayerInfo[] }) {
  const mii = miiFor(players, a.player);
  const items = ITEM_ORDER.filter((k) => a.items[k] > 0).map((k) => `${ITEMS[k].name.split(" ")[0]}×${a.items[k]}`);
  return (
    <div className={`cops-chip is-${a.role}${a.jailed ? " is-jailed" : ""}`} data-player={a.player}>
      {mii && <MiiAvatar mii={mii} size={30} />}
      <div className="cops-chip-text">
        <strong className="cops-chip-name">{a.name}</strong>
        {a.role === "cop" ? (
          <span className="cops-chip-line">
            {TIER_NAME[a.tier]} · <b className="cops-chip-stops">{a.crimesStopped}</b> stopped
          </span>
        ) : a.jailed ? (
          <span className="cops-chip-line">🔒 jail · out in {Math.ceil(a.sentence)}s</span>
        ) : (
          <span className="cops-chip-line">
            <b className="cops-chip-cash">${a.cash}</b> + ${a.stashed} stashed{a.heat > 0 ? ` · ${"★".repeat(a.heat)}` : ""}
            {items.length > 0 ? ` · ${items.join(" ")}` : ""}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * The whole TV: the city on a canvas, and the scoreboard, feed and any
 * full-screen moments (teams, countdown, results) in the DOM over it.
 * `frame` is read every animation frame; `hud` drives the DOM, and only
 * needs refreshing a few times a second.
 */
export function CopsTable({
  frame,
  hud,
  players,
  spectating = false,
}: {
  frame: () => MatchView | null;
  hud: CopsHudState;
  players: PlayerInfo[];
  spectating?: boolean;
}) {
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const canvasRef = useGameCanvas((ctx, _dt, width, height) => {
    const v = frameRef.current();
    if (v) drawCity(ctx, width, height, v, performance.now() / 1000);
  });

  const v = hud.view;
  const cops = v.agents.filter((a) => a.role === "cop");
  const robbers = v.agents.filter((a) => a.role === "robber");
  const free = robbers.filter((a) => !a.jailed).length;
  const lowTime = v.phase === "play" && v.clock < 60;

  return (
    <div className="cops-root">
      <header className="cops-bar">
        <div className="cops-team is-cop">
          <div className="cops-team-head" style={{ color: COP_BLUE }}>
            🚓 Cops <span>{cops.reduce((n, c) => n + c.stats.arrests, 0)} arrests</span>
          </div>
          <div className="cops-chips">{cops.map((a) => <Chip key={a.player} a={a} players={players} />)}</div>
        </div>
        <div className="cops-center">
          <div className={`cops-clock${lowTime ? " is-low" : ""}`}>{clock(v.clock)}</div>
          <div className="cops-free">
            <strong>{free}</strong>/{robbers.length} robbers free · crew loot ${crewLoot(v)}
          </div>
        </div>
        <div className="cops-team is-robber">
          <div className="cops-team-head" style={{ color: ROBBER_RED }}>
            🦹 Robbers <span>{robbers.length - free} in jail</span>
          </div>
          <div className="cops-chips">{robbers.map((a) => <Chip key={a.player} a={a} players={players} />)}</div>
        </div>
      </header>

      <div className="cops-world">
        <canvas ref={canvasRef} />
        {v.feed.length > 0 && v.phase !== "setup" && (
          <ul className="cops-feed">
            {v.feed.slice(0, 4).map((f) => (
              <li key={f.id} className={`is-${f.tone}`}>
                {f.text}
              </li>
            ))}
          </ul>
        )}
      </div>

      {v.phase === "setup" && (
        <div className="cops-overlay cops-setup">
          <h1>Cops &amp; Robbers</h1>
          <p className="cops-sub">
            Robbers: stay free for {v.roundMinutes} minutes. Cops: get every robber behind bars at the same time.
          </p>
          <div className="cops-teams">
            <section className="is-cop">
              <h2>🚓 Cops</h2>
              {cops.map((a) => (
                <div key={a.player} className="cops-roster">
                  {miiFor(players, a.player) && <MiiAvatar mii={miiFor(players, a.player)!} size={44} />}
                  <span>{a.name}</span>
                </div>
              ))}
              <ul>
                <li>Tap <b>Cuff</b> beside a robber to send them to jail</li>
                <li>Reach a robbery or jailbreak in progress to stop it</li>
                <li>Every few crimes stopped: Taser → Net Gun → Stun Cannon</li>
                <li>Donut Shop: sugar rush</li>
              </ul>
            </section>
            <section className="is-robber">
              <h2>🦹 Robbers</h2>
              {robbers.map((a) => (
                <div key={a.player} className="cops-roster">
                  {miiFor(players, a.player) && <MiiAvatar mii={miiFor(players, a.player)!} size={44} />}
                  <span>{a.name}</span>
                </div>
              ))}
              <ul>
                <li>Rob stores and the bank, pickpocket people on the street</li>
                <li>Buy Sneakers, Smoke Bombs and Disguises at Hideout Supply</li>
                <li>Stash cash at the Hideout: carried cash is seized if you're caught</li>
                <li>Hop the fences, Dash, and break your crew out of jail</li>
              </ul>
            </section>
          </div>
          <p className="cops-start">
            {hud.hostName} picks the round length and starts the game from their phone
            {spectating ? "." : " · Everyone: steer with the stick on your phone."}
          </p>
        </div>
      )}

      {v.phase === "countdown" && (
        <div className="cops-overlay cops-countdown">
          <div>{Math.max(1, Math.ceil(v.countdown))}</div>
        </div>
      )}

      {v.phase === "over" && (
        <div className={`cops-overlay cops-final is-${v.winner}`}>
          <h1>{v.winner === "cop" ? "🚓 The cops win!" : "🦹 The robbers got away!"}</h1>
          <p className="cops-sub">
            {v.winner === "cop"
              ? "Every robber in town is behind bars."
              : `${free} robber${free === 1 ? "" : "s"} still free when the clock ran out · $${crewLoot(v)} stolen`}
          </p>
          <table className="cops-results">
            <thead>
              <tr>
                <th />
                <th>Arrests</th>
                <th>Stopped</th>
                <th>Weapon</th>
              </tr>
            </thead>
            <tbody>
              {cops.map((a) => (
                <tr key={a.player} className="is-cop">
                  <td>🚓 {a.name}</td>
                  <td>{a.stats.arrests}</td>
                  <td>{a.crimesStopped}</td>
                  <td>{TIER_NAME[a.tier]}</td>
                </tr>
              ))}
            </tbody>
            <thead>
              <tr>
                <th />
                <th>Loot</th>
                <th>Heists</th>
                <th>Freed · Jailed</th>
              </tr>
            </thead>
            <tbody>
              {robbers.map((a) => (
                <tr key={a.player} className="is-robber">
                  <td>🦹 {a.name}</td>
                  <td>${a.stats.loot}</td>
                  <td>{a.stats.heists}</td>
                  <td>
                    {a.stats.rescues} · {a.stats.jailed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!spectating && <p className="cops-start">{hud.hostName}: Play again (teams swap) or Back to the menu, on your phone</p>}
        </div>
      )}
    </div>
  );
}
