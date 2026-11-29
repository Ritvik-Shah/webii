import "./life.css";
import { MiiAvatar } from "../../mii/MiiAvatar";
import type { PlayerInfo } from "../types";
import { STATS, STAT_LABEL, money$, type PublicLife } from "./rules";

export interface LifeTableState {
  players: PlayerInfo[];
  life: PublicLife;
  hostName: string;
}

const STAT_COLOR: Record<string, string> = {
  health: "#e5484d",
  happiness: "#f5b800",
  smarts: "#3b82f6",
  looks: "#d946ef",
  fitness: "#22a55a",
};

/** The TV: every life side by side, and the town's news. */
export function LifeTable({ state, spectating = false }: { state: LifeTableState; spectating?: boolean }) {
  const { life, players } = state;
  const name = (seat: number) => life.people[seat]?.name ?? "?";
  const bonds: { key: string; text: string; kind: string }[] = [];
  for (const p of life.people) {
    for (const b of p.bonds) {
      if (b.seat < p.seat) continue;
      if (/Married|Engaged|Dating|enemy|Enemy|Best friend/.test(b.label)) {
        bonds.push({ key: `${p.seat}-${b.seat}`, text: `${p.name} & ${name(b.seat)}: ${b.label}`, kind: /enemy|Enemy/.test(b.label) ? "bad" : /Best/.test(b.label) ? "good" : "love" });
      }
    }
  }
  const cols = life.people.length <= 4 ? 2 : life.people.length <= 6 ? 3 : 4;

  return (
    <div className="life-root">
      <header className="life-bar">
        <div className="life-logo">Lifetimes</div>
        <div className="life-year">{life.year}</div>
        <div className="life-ready">
          {life.phase === "play" ? (
            <>
              <strong>
                {life.ready}/{life.needed}
              </strong>{" "}
              ready to age up
              <span className="life-ready-dots">
                {life.people
                  .filter((p) => p.alive)
                  .map((p) => (
                    <span key={p.seat} className={`life-dot${p.ready ? " is-on" : ""}`} title={p.name} />
                  ))}
              </span>
            </>
          ) : life.phase === "setup" ? (
            "Getting ready to be born"
          ) : (
            "The end"
          )}
        </div>
      </header>

      <main className="life-main">
        <section className="life-cards" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {life.people.map((p) => {
            const mii = players[p.seat]?.mii;
            return (
              <article key={p.seat} className={`life-card${p.alive ? "" : " is-dead"}${p.ready ? " is-ready" : ""}`} data-seat={p.seat}>
                <div className="life-card-head">
                  {mii && <MiiAvatar mii={mii} size={58} />}
                  <div className="life-card-id">
                    <h2>
                      {p.name} <span className="life-age">{p.alive ? p.age : `†${p.age}`}</span>
                    </h2>
                    <div className="life-status">{p.status}</div>
                  </div>
                  {p.alive && p.ready && <div className="life-check">✓</div>}
                </div>
                <div className="life-bars">
                  {STATS.map((k) => (
                    <div key={k} className="life-bar-row">
                      <span>{STAT_LABEL[k]}</span>
                      <div className="life-meter">
                        <div style={{ width: `${p.stats[k]}%`, background: STAT_COLOR[k] }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="life-money">
                  <span className={p.money < 0 ? "is-debt" : ""}>{money$(p.money)}</span>
                  {p.worth !== p.money && <small> · worth {money$(p.worth)}</small>}
                </div>
                <div className="life-badges">
                  {p.wanted && <span className="is-bad">🚨 Wanted</span>}
                  {p.record > 0 && <span>📁 Record ×{p.record}</span>}
                  {p.belt !== "No belt" && <span>🥋 {p.belt}</span>}
                  {p.children.length > 0 && <span>👶 {p.children.join(", ")}</span>}
                  {p.items.slice(0, 3).map((i, k) => (
                    <span key={k}>{i}</span>
                  ))}
                  {p.achievements.map((a) => (
                    <span key={a} className="is-award">
                      🎖️ {a}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </section>

        <aside className="life-side">
          <h3>Around town</h3>
          <ul className="life-log">
            {life.log.slice(0, 16).map((e) => (
              <li key={e.id} className={`is-${e.tone}${e.text.startsWith("──") ? " is-year" : ""}`}>
                {e.text}
              </li>
            ))}
          </ul>
          {bonds.length > 0 && (
            <>
              <h3>Bonds</h3>
              <ul className="life-bonds">
                {bonds.slice(0, 8).map((b) => (
                  <li key={b.key} className={`is-${b.kind}`}>
                    {b.text}
                  </li>
                ))}
              </ul>
            </>
          )}
          {life.invites.length > 0 && <div className="life-invites">✉️ {life.invites.length} invite{life.invites.length === 1 ? "" : "s"} waiting for an answer</div>}
        </aside>
      </main>

      {life.phase === "setup" && (
        <div className="life-overlay">
          <h1>Lifetimes</h1>
          <p>
            Live a whole life, a year at a time, alongside each other. Work, study, fall in love, start feuds, pull heists,
            post bail. Ask the others to join in from your phone: they can say yes or no.
          </p>
          <p>When most of you tap Ready, everyone ages a year.</p>
          <p className="life-start">
            {state.hostName} chooses whether you start as babies or at 18{spectating ? "." : ", then taps Begin."}
          </p>
        </div>
      )}

      {life.phase === "over" && (
        <div className="life-overlay life-final">
          <h1>How their lives went</h1>
          <ol className="life-ranking">
            {life.scores.map((sc, i) => {
              const p = life.people[sc.seat];
              const mii = players[sc.seat]?.mii;
              return (
                <li key={sc.seat} className={i === 0 ? "is-best" : ""}>
                  {mii && <MiiAvatar mii={mii} size={50} />}
                  <div>
                    <strong>
                      {i === 0 ? "🏆 " : ""}
                      {p.name}
                    </strong>{" "}
                    lived to {p.age} · {p.status}
                    <div className="life-final-line">
                      {sc.parts
                        .filter((x) => x.points !== 0)
                        .map((x) => `${x.label} ${x.points > 0 ? "+" : ""}${x.points}`)
                        .join(" · ")}
                    </div>
                    {p.achievements.length > 0 && <div className="life-final-awards">🎖️ {p.achievements.join(" · ")}</div>}
                  </div>
                  <span className="life-final-score">{sc.total}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
