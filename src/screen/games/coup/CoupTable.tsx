import type { CSSProperties } from "react";
import "./coup.css";
import { MiiAvatar } from "../../mii/MiiAvatar";
import type { PlayerInfo } from "../types";
import {
  ACTIONS,
  CHARACTERS,
  CHARACTER_COLOR,
  CHARACTER_NAME,
  describeDeclared,
  type Character,
  type CoupPublic,
} from "./rules";

/**
 * Everything the room can see, drawn from the public view alone. The host
 * TV and every /watch mirror render exactly this component from exactly the
 * same data, so a spectator can never see something the TV doesn't -- and
 * no hand ever leaves the host except to the phone that holds it.
 */
export interface CoupTableState {
  players: PlayerInfo[];
  table: CoupPublic;
  /** Whole seconds left in the open response window, if one is open. */
  secondsLeft: number | null;
}

const REFERENCE: { character: Character | null; name: string; action: string; counter: string }[] = [
  { character: null, name: "Anyone", action: "Income: take 1", counter: "—" },
  { character: null, name: "Anyone", action: "Foreign Aid: take 2", counter: "—" },
  { character: null, name: "Anyone", action: "Coup: pay 7, target loses an influence", counter: "—" },
  { character: "duke", name: "Duke", action: "Tax: take 3", counter: "Blocks Foreign Aid" },
  { character: "assassin", name: "Assassin", action: "Assassinate: pay 3, target loses an influence", counter: "—" },
  { character: "captain", name: "Captain", action: "Steal: take 2 from a player", counter: "Blocks stealing" },
  { character: "ambassador", name: "Ambassador", action: "Exchange: draw 2, return 2", counter: "Blocks stealing" },
  { character: "contessa", name: "Contessa", action: "—", counter: "Blocks assassination" },
];

function nameOf(players: PlayerInfo[], seat: number): string {
  const info = players[seat];
  return info ? info.mii.name || `Player ${info.player}` : `Seat ${seat + 1}`;
}

function InfluenceCard({ character, small = false }: { character: Character | null; small?: boolean }) {
  if (!character) return <div className={`coup-card is-back${small ? " is-small" : ""}`} aria-label="hidden influence" />;
  return (
    <div
      className={`coup-card is-face${small ? " is-small" : ""}`}
      style={{ "--card": CHARACTER_COLOR[character] } as CSSProperties}
    >
      <span>{CHARACTER_NAME[character]}</span>
    </div>
  );
}

function Coins({ count }: { count: number }) {
  return (
    <span className="coup-coins">
      <span className="coup-coin" aria-hidden />
      {count}
    </span>
  );
}

export function CoupTable({ state, spectating = false }: { state: CoupTableState; spectating?: boolean }) {
  const { players, table, secondsLeft } = state;
  const count = table.seats.length;

  // Who the banner is about right now.
  let headline = `${nameOf(players, table.turn)}'s turn`;
  let detail = "Choosing an action…";
  if (table.targeting) {
    detail = `Choosing who to ${ACTIONS[table.targeting].label.toLowerCase()}…`;
  }
  if (table.declared) {
    headline = describeDeclared(players.map((_, i) => nameOf(players, i)), table.declared);
    detail = "";
  }
  if (table.block && table.declared) {
    detail = `${nameOf(players, table.block.blocker)} blocks with the ${CHARACTER_NAME[table.block.character]}`;
  }
  if (table.phase === "lose" && table.focus !== null) {
    detail = `${nameOf(players, table.focus)} must give up an influence`;
  }
  if (table.phase === "exchange") {
    detail = `${nameOf(players, table.turn)} is choosing which cards to keep`;
  }

  const challenge = table.lastChallenge;
  const winnerInfo = table.winner !== null ? players[table.winner] : null;

  return (
    <div className="coup-root">
      <aside className="coup-sheet">
        <h2>Influences</h2>
        <table>
          <thead>
            <tr>
              <th>Character</th>
              <th>Action</th>
              <th>Counteraction</th>
            </tr>
          </thead>
          <tbody>
            {REFERENCE.map((row, i) => (
              <tr key={i} className={row.character ? "" : "is-general"}>
                <td>
                  {row.character ? (
                    <span className="coup-chip" style={{ background: CHARACTER_COLOR[row.character] }}>
                      {row.name}
                    </span>
                  ) : (
                    <span className="coup-chip is-general">{row.name}</span>
                  )}
                </td>
                <td>{row.action}</td>
                <td>{row.counter}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="coup-sheet-foot">
          Any character claim can be challenged. With 10+ coins you must Coup. Lose both influences and you're out.
        </p>
      </aside>

      <main className="coup-felt-wrap">
        <div className={`coup-banner${table.declared ? " is-live" : ""}`}>
          <div className="coup-banner-head">{headline}</div>
          {detail && <div className="coup-banner-detail">{detail}</div>}
          {challenge && (
            <div className={`coup-banner-challenge ${challenge.honest ? "is-honest" : "is-bluff"}`}>
              {nameOf(players, challenge.challenger)} called out {nameOf(players, challenge.challenged)}:{" "}
              {challenge.honest
                ? `they had the ${CHARACTER_NAME[challenge.character]}!`
                : `no ${CHARACTER_NAME[challenge.character]}, caught bluffing!`}
            </div>
          )}
          {table.awaiting.length > 0 && (
            <div className="coup-banner-wait">
              Waiting on {table.awaiting.map((s) => nameOf(players, s)).join(", ")} to challenge
              {table.phase === "respond" ? ", block," : ""} or allow
              {secondsLeft !== null && <span className="coup-timer">{secondsLeft}s</span>}
            </div>
          )}
        </div>

        <div className="coup-felt">
          <div className="coup-centre">
            <div className="coup-pile">
              <div className="coup-bank">
                {Array.from({ length: Math.min(14, Math.ceil(table.treasury / 3)) }).map((_, i) => (
                  <span
                    key={i}
                    className="coup-coin is-stack"
                    style={{ "--i": i, "--x": (i % 5) - 2, "--y": Math.floor(i / 5) } as CSSProperties}
                  />
                ))}
              </div>
              <div className="coup-pile-label">
                Treasury · <strong>{table.treasury}</strong>
              </div>
            </div>
            <div className="coup-pile">
              <div className="coup-deck">
                {Array.from({ length: Math.min(5, table.deckCount) }).map((_, i) => (
                  <div key={i} className="coup-card is-back" style={{ "--i": i } as CSSProperties} />
                ))}
              </div>
              <div className="coup-pile-label">
                Court deck · <strong>{table.deckCount}</strong>
              </div>
            </div>
            <div className="coup-pile">
              <div className="coup-discard">
                {table.discard.length === 0 && <div className="coup-discard-empty">No influence lost yet</div>}
                {table.discard.map((character, i) => (
                  <div
                    key={i}
                    className="coup-discard-slot"
                    style={{ "--i": i, "--n": table.discard.length } as CSSProperties}
                  >
                    <InfluenceCard character={character} small />
                  </div>
                ))}
              </div>
              <div className="coup-pile-label">
                Revealed · <strong>{table.discard.length}</strong>
              </div>
            </div>
          </div>

          {table.seats.map((seat, i) => {
            // Seats run clockwise from the bottom centre, so the first
            // player sits nearest the viewer.
            const angle = Math.PI / 2 + (i / count) * Math.PI * 2;
            const x = 50 + Math.cos(angle) * 43;
            const y = 48 + Math.sin(angle) * 38;
            const out = seat.hidden === 0;
            const classes = [
              "coup-seat",
              i === table.turn && table.winner === null && "is-turn",
              table.awaiting.includes(i) && "is-awaiting",
              table.focus === i && "is-focus",
              table.declared?.target === i && "is-target",
              table.block?.blocker === i && "is-blocker",
              out && "is-out",
              table.winner === i && "is-winner",
            ]
              .filter(Boolean)
              .join(" ");
            const info = players[i];
            return (
              <div key={i} className={classes} style={{ left: `${x}%`, top: `${y}%` }}>
                <div className="coup-seat-cards">
                  {Array.from({ length: seat.hidden }).map((_, k) => (
                    <InfluenceCard key={`h${k}`} character={null} />
                  ))}
                  {seat.revealed.map((character, k) => (
                    <div key={`r${k}`} className="coup-lost">
                      <InfluenceCard character={character} />
                    </div>
                  ))}
                </div>
                <div className="coup-seat-plate">
                  {info && <MiiAvatar mii={info.mii} size={40} />}
                  <div className="coup-seat-text">
                    <span className="coup-seat-name">
                      P{info?.player ?? i + 1} · {nameOf(players, i)}
                    </span>
                    {out ? <span className="coup-seat-out">Exiled</span> : <Coins count={seat.coins} />}
                  </div>
                </div>
                {table.awaiting.includes(i) && <span className="coup-seat-tag">deciding…</span>}
                {table.focus === i && table.phase === "lose" && <span className="coup-seat-tag is-hot">losing influence</span>}
              </div>
            );
          })}
        </div>
      </main>

      <aside className="coup-log">
        <h2>Table talk</h2>
        <ul>
          {table.log.map((line, i) => (
            <li key={`${i}-${line}`}>{line}</li>
          ))}
        </ul>
        <div className="coup-legend">
          {CHARACTERS.map((c) => (
            <span key={c} className="coup-chip" style={{ background: CHARACTER_COLOR[c] }}>
              {CHARACTER_NAME[c]}
            </span>
          ))}
        </div>
      </aside>

      <div className="coup-hint-bar">
        {spectating
          ? "Watching · influences stay hidden on the players' phones"
          : "Play from your phone · challenge or block from any phone when it lights up"}
      </div>

      {winnerInfo && (
        <div className="coup-overlay">
          <div className="coup-final">
            <MiiAvatar mii={winnerInfo.mii} size={110} />
            <h2>{nameOf(players, table.winner!)} rules the court!</h2>
            <p>Last one standing with an influence.</p>
            <p className="coup-hint">{spectating ? "" : "Tap Back on any phone, or press A, to return to the Wii Menu"}</p>
          </div>
        </div>
      )}
    </div>
  );
}
