import type { CSSProperties } from "react";
import "./rally.css";
import { MiiAvatar } from "../../mii/MiiAvatar";
import type { PlayerInfo } from "../types";
import { BONUS_STARS, ITEMS, SPACES, STAR_PRICE, currentSeat, inFrenzy, playerOf, standings, type RallyState } from "./board";
import { MINIGAMES, type MgState } from "./minigames";

export type MgStage = "reveal" | "intro" | "play" | "results";

export interface RallyView {
  players: PlayerInfo[];
  board: RallyState;
  hostName: string;
  mg: null | {
    stage: MgStage;
    state: MgState;
    ready: number[];
    ranking: number[][] | null;
    payouts: Record<number, number> | null;
  };
}

const SPACE_ICON: Record<string, string> = { start: "GO", blue: "+3", red: "−3", event: "?", shop: "🛒", lucky: "🍀" };
const TEAM_COLOR = ["#2f7de1", "#e14b4b"];
const LIGHT_COLORS = ["#e5484d", "#2f7de1", "#30a46c", "#f5b800"];
const LIGHT_NAMES = ["Red", "Blue", "Green", "Yellow"];

function nameOf(v: RallyView, seat: number) {
  return v.board.players[seat]?.name ?? "?";
}

function Avatar({ v, seat, size }: { v: RallyView; seat: number; size: number }) {
  const mii = v.players[seat]?.mii;
  return mii ? <MiiAvatar mii={mii} size={size} /> : <div className="rally-noavatar" style={{ width: size, height: size }} />;
}

function teamOf(v: RallyView, seat: number): number {
  const teams = v.mg?.state.teams;
  if (!teams) return -1;
  return teams[0].includes(seat) ? 0 : 1;
}

// ---------------------------------------------------------------------------
// The board
// ---------------------------------------------------------------------------

function Board({ v }: { v: RallyView }) {
  const b = v.board;
  const mover = b.phase === "setup" || b.phase === "over" || b.phase === "minigame" ? -1 : currentSeat(b);
  // Several tokens on one space fan out a little.
  const counts: Record<number, number> = {};
  return (
    <div className="rally-board">
      <svg className="rally-paths" viewBox="0 0 100 100" preserveAspectRatio="none">
        {SPACES.flatMap((s) =>
          s.next.map((n) => (
            <line key={`${s.id}-${n}`} x1={s.x} y1={s.y} x2={SPACES[n].x} y2={SPACES[n].y} className={s.cut || SPACES[n].cut ? "is-cut" : ""} />
          )),
        )}
      </svg>
      {SPACES.map((s) => (
        <div key={s.id} className={`rally-space is-${s.kind}${s.id === b.starAt ? " has-star" : ""}`} style={{ left: `${s.x}%`, top: `${s.y}%` }} data-space={s.id}>
          <span>{SPACE_ICON[s.kind]}</span>
        </div>
      ))}
      <div className="rally-star" style={{ left: `${SPACES[b.starAt].x}%`, top: `${SPACES[b.starAt].y}%` }}>
        ⭐<small>{STAR_PRICE}</small>
      </div>
      {b.players.map((p) => {
        const k = (counts[p.at] = (counts[p.at] ?? 0) + 1) - 1;
        const s = SPACES[p.at];
        const angle = k * 1.7;
        const style: CSSProperties = {
          left: `calc(${s.x}% + ${k ? Math.cos(angle) * 22 : 0}px)`,
          top: `calc(${s.y}% + ${k ? Math.sin(angle) * 16 - 26 : -26}px)`,
          zIndex: p.seat === mover ? 5 : 3,
        };
        return (
          <div key={p.seat} className={`rally-token${p.seat === mover ? " is-moving" : ""}`} style={style} data-seat={p.seat}>
            <Avatar v={v} seat={p.seat} size={44} />
          </div>
        );
      })}
      <div className="rally-board-label rally-label-cut" style={{ left: `${SPACES[33].x}%`, top: `${SPACES[33].y}%` }}>
        shortcut
      </div>
    </div>
  );
}

function Standings({ v }: { v: RallyView }) {
  const ranked = standings(v.board);
  return (
    <aside className="rally-side">
      <h3>Standings</h3>
      {ranked.map((p, i) => (
        <div key={p.seat} className={`rally-standing${v.board.phase !== "setup" && v.board.phase !== "over" && v.board.phase !== "minigame" && currentSeat(v.board) === p.seat ? " is-up" : ""}`} data-seat={p.seat}>
          <span className="rally-place">{i + 1}</span>
          <Avatar v={v} seat={p.seat} size={40} />
          <div className="rally-standing-text">
            <strong>{p.name}</strong>
            <span>
              <b className="rally-stars">⭐ {p.stars}</b> <b className="rally-coins">🪙 {p.coins}</b>
            </span>
            {p.items.length > 0 && <small>{p.items.map((it) => ITEMS[it].name).join(" · ")}</small>}
          </div>
        </div>
      ))}
      <h3>Bonus stars at the end</h3>
      <ul className="rally-bonus-list">
        {BONUS_STARS.map((b) => (
          <li key={b.id}>
            <strong>{b.name}</strong> {b.blurb}
          </li>
        ))}
      </ul>
    </aside>
  );
}

function Banner({ v }: { v: RallyView }) {
  const b = v.board;
  if (b.phase === "setup" || b.phase === "over") return null;
  if (b.phase === "minigame") return <div className="rally-banner">Minigame time!</div>;
  const p = playerOf(b, currentSeat(b));
  let text = `${p.name}'s turn: roll the die!`;
  if (b.phase === "moving") text = `${p.name} is on the move… ${b.stepsLeft} to go`;
  if (b.phase === "prompt" && b.pending) {
    const q = b.pending;
    text =
      q.kind === "junction"
        ? `${p.name} reached the fork: main road or shortcut?`
        : q.kind === "star"
          ? `${p.name} reached the star! Buy it for ${STAR_PRICE} coins?`
          : q.kind === "shop"
            ? `${p.name} is browsing the shop…`
            : q.kind === "pick"
              ? `${p.name} is choosing a roll with the Pick Die…`
              : `${p.name} is picking who to rob…`;
  }
  if (b.phase === "landed" && b.last) text = b.last.text;
  return (
    <div className={`rally-banner${b.phase === "landed" && b.last ? ` is-${b.last.tone}` : ""}`}>
      <Avatar v={v} seat={p.seat} size={46} />
      <span>{text}</span>
      {b.roll && (
        <span className="rally-dice">
          {b.roll.dice.map((d, i) => (
            <span key={i} className="rally-die">
              {d}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Minigames on the TV
// ---------------------------------------------------------------------------

function MgPlay({ v }: { v: RallyView }) {
  const mg = v.mg!.state;
  const d = mg.d;
  const seats = mg.seats;
  const tag = (seat: number) => (
    <span className="rally-mg-tag" style={{ borderColor: TEAM_COLOR[teamOf(v, seat)] ?? "transparent" }}>
      <Avatar v={v} seat={seat} size={36} /> {nameOf(v, seat)}
    </span>
  );
  switch (mg.id) {
    case "sprint":
      return (
        <div className="rally-mg rally-sprint">
          {seats.map((seat) => (
            <div key={seat} className="rally-lane">
              {tag(seat)}
              <div className="rally-track">
                <div className="rally-runner" style={{ left: `${Math.min(100, (d.taps[seat] / d.goal) * 100)}%` }}>
                  <Avatar v={v} seat={seat} size={40} />
                </div>
                <div className="rally-finish">🏁</div>
              </div>
              <b className="rally-score">{d.taps[seat]}</b>
            </div>
          ))}
          <div className="rally-timer">{Math.max(0, Math.ceil(d.time - mg.t))}s</div>
        </div>
      );
    case "tug": {
      const [a, b] = mg.teams!;
      return (
        <div className="rally-mg rally-tug">
          <div className="rally-tug-teams">
            <div style={{ color: TEAM_COLOR[0] }}>{a.map((s) => nameOf(v, s)).join(" & ")}</div>
            <div style={{ color: TEAM_COLOR[1] }}>{b.map((s) => nameOf(v, s)).join(" & ")}</div>
          </div>
          <div className="rally-rope">
            <div className="rally-rope-mid" />
            <div className="rally-rope-knot" style={{ left: `${50 + d.rope / 2}%` }}>
              🎀
            </div>
          </div>
          <div className="rally-timer">{Math.max(0, Math.ceil(d.time - mg.t))}s</div>
        </div>
      );
    }
    case "quickdraw":
      return (
        <div className={`rally-mg rally-draw is-${d.stage}`}>
          <div className="rally-draw-sign">{d.stage === "wait" ? "WAIT…" : d.stage === "go" ? "GO!" : d.roundWinner !== null ? `${nameOf(v, d.roundWinner)}!` : "Too slow!"}</div>
          <div className="rally-draw-round">
            Round {d.round} of {d.rounds}
          </div>
          <div className="rally-mg-row">
            {seats.map((seat) => (
              <div key={seat} className={`rally-mg-chip${d.fouled.includes(seat) ? " is-out" : ""}`}>
                {tag(seat)} <b>{"★".repeat(d.wins[seat])}</b>
                {d.fouled.includes(seat) && <small>too early!</small>}
              </div>
            ))}
          </div>
        </div>
      );
    case "lights": {
      const lit = d.stage === "show" ? Math.floor((mg.t - d.showStart) / 0.7) : -1;
      const colour = lit >= 0 && lit < d.seq.length ? d.seq[lit] : -1;
      return (
        <div className="rally-mg rally-lights">
          <div className="rally-pads">
            {LIGHT_COLORS.map((c, i) => (
              <div key={i} className={`rally-pad${colour === i ? " is-lit" : ""}`} style={{ background: c }}>
                {LIGHT_NAMES[i]}
              </div>
            ))}
          </div>
          <div className="rally-lights-note">
            {d.stage === "show" ? `Watch closely… ${d.seq.length} colours` : `Your turn! Tap the ${d.seq.length} colours in order`}
          </div>
          <div className="rally-mg-row">
            {seats.map((seat) => (
              <div key={seat} className={`rally-mg-chip${seat in d.out ? " is-out" : ""}`}>
                {tag(seat)} <small>{seat in d.out ? "out" : d.stage === "input" ? `${d.got[seat]}/${d.seq.length}` : "ready"}</small>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case "potato":
      return (
        <div className="rally-mg rally-potato">
          <div className="rally-circle">
            {seats.map((seat, i) => {
              const a = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
              const out = !d.alive.includes(seat);
              return (
                <div key={seat} className={`rally-seat${out ? " is-out" : ""}${d.holder === seat ? " has-bomb" : ""}`} style={{ left: `${50 + Math.cos(a) * 34}%`, top: `${50 + Math.sin(a) * 34}%` }}>
                  <Avatar v={v} seat={seat} size={60} />
                  <span>{nameOf(v, seat)}</span>
                  {d.holder === seat && !out && <div className="rally-bomb">💣</div>}
                  {out && <div className="rally-boom">💥</div>}
                </div>
              );
            })}
          </div>
        </div>
      );
    case "coins":
      return (
        <div className="rally-mg rally-coins-mg">
          <div className="rally-arena">
            {d.drops.map((drop: { id: number; x: number; y: number; bomb: boolean; land: number }) => (
              <div key={drop.id} className={`rally-drop${mg.t < drop.land ? " is-falling" : ""}`} style={{ left: `${drop.x}%`, top: `${drop.y}%` }}>
                {mg.t < drop.land ? "" : drop.bomb ? "💣" : "🪙"}
              </div>
            ))}
            {seats.map((seat) => (
              <div key={seat} data-seat={seat} className={`rally-runner-free${d.dizzy[seat] > 0 ? " is-dizzy" : ""}`} style={{ left: `${d.pos[seat].x}%`, top: `${d.pos[seat].y}%`, borderColor: TEAM_COLOR[teamOf(v, seat)] ?? "#fff" }}>
                <Avatar v={v} seat={seat} size={42} />
              </div>
            ))}
          </div>
          <div className="rally-mg-row">
            {seats.map((seat) => (
              <div key={seat} className="rally-mg-chip">
                {tag(seat)} <b>🪙 {d.score[seat]}</b>
              </div>
            ))}
            <div className="rally-timer">{Math.max(0, Math.ceil(d.time - mg.t))}s</div>
          </div>
        </div>
      );
    case "count":
      return (
        <div className="rally-mg rally-count">
          <div className="rally-sky">
            {d.stars.map((s: { x: number; y: number; size: number }, i: number) => (
              <span key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, fontSize: `${s.size * 2.2}rem` }}>
                ⭐
              </span>
            ))}
            {d.stars.length === 0 && <div className="rally-count-ask">{d.n === null ? "How many stars were there?" : `There were ${d.n}!`}</div>}
          </div>
          <div className="rally-mg-row">
            {seats.map((seat) => (
              <div key={seat} className="rally-mg-chip">
                {tag(seat)} <b>{d.answers[seat] === true ? "✓" : d.answers[seat] ?? "…"}</b>
              </div>
            ))}
          </div>
        </div>
      );
  }
  return null;
}

function Minigame({ v }: { v: RallyView }) {
  const m = v.mg!;
  const def = MINIGAMES[m.state.id];
  const teams = m.state.teams;
  const formatLabel = m.state.format === "ffa" ? "Free-for-all" : m.state.format === "2v2" ? "2 vs 2" : `1 vs ${teams ? teams[1].length : 3}`;
  if (m.stage === "play") return <MgPlay v={v} />;
  return (
    <div className="rally-overlay rally-mg-card">
      <div className="rally-format">{formatLabel}</div>
      <h1>{def.name}</h1>
      {teams && (
        <div className="rally-teams">
          {teams.map((team, i) => (
            <div key={i} className="rally-team" style={{ borderColor: TEAM_COLOR[i] }}>
              {team.map((seat) => (
                <span key={seat}>
                  <Avatar v={v} seat={seat} size={44} /> {nameOf(v, seat)}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      {m.stage === "reveal" && <p className="rally-sub">Get ready…</p>}
      {m.stage === "intro" && (
        <>
          <p className="rally-howto">{def.howTo}</p>
          <p className="rally-controls">🎮 {def.controls}</p>
          <div className="rally-ready">
            {m.state.seats.map((seat) => (
              <span key={seat} className={m.ready.includes(seat) ? "is-on" : ""}>
                <Avatar v={v} seat={seat} size={34} /> {m.ready.includes(seat) ? "Ready!" : "…"}
              </span>
            ))}
          </div>
        </>
      )}
      {m.stage === "results" && m.ranking && (
        <ol className="rally-results">
          {m.ranking.map((group, i) => (
            <li key={i}>
              {group.map((seat) => (
                <span key={seat} className="rally-result">
                  <Avatar v={v} seat={seat} size={44} /> {nameOf(v, seat)} <b>+{m.payouts?.[seat] ?? 0} 🪙</b>
                </span>
              ))}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

export function RallyTable({ v, spectating = false }: { v: RallyView; spectating?: boolean }) {
  const b = v.board;
  const playing = v.mg && v.mg.stage === "play";
  return (
    <div className="rally-root">
      <header className="rally-bar">
        <div className="rally-logo">⭐ Star Rally</div>
        <div className="rally-turn">
          {b.phase === "setup" ? "Getting ready" : b.phase === "over" ? "Final results" : `Turn ${b.turn} of ${b.turns}`}
          {inFrenzy(b) && b.phase !== "setup" && b.phase !== "over" && <span className="rally-frenzy">🔥 FINAL FRENZY</span>}
        </div>
        <div className="rally-log-line">{b.log[0]?.text}</div>
      </header>
      <main className="rally-main">
        <section className="rally-stage">
          {playing ? (
            <div className="rally-mg-stage">
              <h2 className="rally-mg-title">{MINIGAMES[v.mg!.state.id].name}</h2>
              <MgPlay v={v} />
            </div>
          ) : (
            <>
              <Board v={v} />
              <Banner v={v} />
            </>
          )}
        </section>
        <Standings v={v} />
      </main>

      {v.mg && v.mg.stage !== "play" && <Minigame v={v} />}

      {b.phase === "setup" && (
        <div className="rally-overlay">
          <h1>⭐ Star Rally</h1>
          <p className="rally-sub">Roll, race round the board, and collect the most stars. A minigame after every round decides who gets rich.</p>
          <ul className="rally-rules">
            <li>Walk past the ⭐ with {STAR_PRICE} coins to buy it — then it moves.</li>
            <li>Blue +3 · Red −3 · ? a surprise · 🛒 items · 🍀 freebies</li>
            <li>The colours you land on pick the minigame teams.</li>
            <li>The last turns are the 🔥 Final Frenzy: spaces count double.</li>
            <li>Bonus stars at the end: {BONUS_STARS.map((s) => `${s.name} (${s.blurb})`).join(", ")}.</li>
          </ul>
          <p className="rally-start">{v.hostName} picks how many turns and starts{spectating ? "." : " on their phone."}</p>
        </div>
      )}

      {b.phase === "over" && (
        <div className="rally-overlay rally-final">
          <h1>🏆 {b.winner?.map((s) => nameOf(v, s)).join(" & ")} {b.winner && b.winner.length > 1 ? "win!" : "wins!"}</h1>
          <div className="rally-bonus">
            {b.bonus.map((x) => (
              <div key={x.id} className="rally-bonus-card">
                <strong>{x.name}</strong>
                <small>{x.blurb}</small>
                <span>{x.winners.length ? x.winners.map((s) => nameOf(v, s)).join(" & ") : "nobody"}</span>
              </div>
            ))}
          </div>
          <ol className="rally-final-list">
            {standings(b).map((p) => (
              <li key={p.seat} className={b.winner?.includes(p.seat) ? "is-best" : ""}>
                <Avatar v={v} seat={p.seat} size={48} />
                <strong>{p.name}</strong>
                <span>
                  ⭐ {p.stars} · 🪙 {p.coins}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
