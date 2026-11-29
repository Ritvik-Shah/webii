import { useEffect, useRef, useState } from "react";
import type { PhoneTab, PhoneView } from "../../shared/protocol";
import "./phone-view.css";
import PhonePad from "./PhonePad";

/** The room's own /watch mirror, scaled down to fit the phone's width. */
function MiniTable({ roomCode }: { roomCode: string }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.22);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () => setScale(box.clientWidth / 1600);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="phone-mirror" ref={boxRef} style={{ height: 900 * scale }}>
      <iframe title="The table" src={`/watch/${roomCode}`} style={{ transform: `scale(${scale})` }} />
    </div>
  );
}

function TabPage({ tab }: { tab: PhoneTab }) {
  return (
    <div className="phone-tab-page">
      {tab.note && <p className="phone-view-note">{tab.note}</p>}
      {tab.rows && tab.rows.length > 0 && (
        <table className="phone-tab-table">
          <tbody>
            {tab.rows.map((row, i) => (
              <tr key={i} className={`${row.header ? "is-header" : ""}${row.dim ? " is-dim" : ""}`}>
                {row.cells.map((cell, k) => {
                  const Cell = row.header ? "th" : "td";
                  return (
                    <Cell key={k}>
                      {k === 0 && row.color ? (
                        <span className="phone-tab-chip" style={{ background: row.color }}>
                          {cell}
                        </span>
                      ) : (
                        cell
                      )}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

interface PhoneGameViewProps {
  view: PhoneView;
  send: (msg: object) => void;
  roomCode: string;
  player: number;
  /** Laptop mode already shows the live table beside this panel. */
  tableShown?: boolean;
}

/**
 * Renders whatever the host asked this phone to show, and reports back what
 * the player picked. Deliberately generic: the host owns the game, this owns
 * nothing but the presentation, so a new card or party game needs no new
 * phone code at all.
 */
export default function PhoneGameView({ view, send, roomCode, player, tableShown = false }: PhoneGameViewProps) {
  // Laptops already have the live table on screen; a tab that's only the
  // table would be a second copy of it.
  const tabs = (view.tabs ?? []).filter((t) => !(tableShown && t.mirror));
  const [tabId, setTabId] = useState("main");
  const activeTab = tabs.find((t) => t.id === tabId) ?? null;
  // The live table is loaded the first time it's opened and then kept, so
  // flipping back to it shows the table at once rather than a blank mirror
  // waiting for its next update.
  const [mirrorLoaded, setMirrorLoaded] = useState(false);
  useEffect(() => {
    if (activeTab?.mirror) setMirrorLoaded(true);
  }, [activeTab?.mirror]);
  // The main view wants an answer: flag its tab if you're looking elsewhere.
  const needsYou = !view.waiting && !!(view.actions?.length || view.choices?.length || view.input || view.slider);
  const [text, setText] = useState("");
  const [amount, setAmount] = useState(view.slider?.value ?? 0);
  // A fresh prompt should not inherit the previous one's typing.
  const inputKey = view.input?.placeholder ?? "";
  useEffect(() => setText(""), [inputKey]);
  useEffect(() => {
    if (view.slider) setAmount(view.slider.value);
  }, [view.slider?.id, view.slider?.value]);

  function choose(id: string, value?: string | number) {
    send({ type: "action", id, value });
    if (navigator.vibrate) navigator.vibrate(12);
  }

  return (
    <div className={`phone-view${view.waiting ? " is-waiting" : ""}${view.pad ? " has-pad" : ""}`}>
      <div className="phone-view-bar">
        <span>Room {roomCode}</span>
        <span className="phone-view-player">Player {player}</span>
        {/* A game view replaces the whole remote, so without this there is
            literally no button left that can send HOME and leave the game. */}
        <button
          className="phone-view-home"
          onClick={() => {
            send({ type: "button", button: "HOME", state: "down" });
            send({ type: "button", button: "HOME", state: "up" });
            if (navigator.vibrate) navigator.vibrate(12);
          }}
        >
          Home
        </button>
      </div>

      {tabs.length > 0 && (
        <div className="phone-tabs" role="tablist">
          <button role="tab" className={`phone-tab${activeTab ? "" : " is-on"}${activeTab && needsYou ? " is-calling" : ""}`} onClick={() => setTabId("main")}>
            {view.mainTab ?? "You"}
          </button>
          {tabs.map((t) => (
            <button key={t.id} role="tab" className={`phone-tab${activeTab?.id === t.id ? " is-on" : ""}`} onClick={() => setTabId(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {activeTab && <TabPage tab={activeTab} />}
      {mirrorLoaded && tabs.some((t) => t.mirror) && (
        <div className="phone-tab-mirror" style={{ display: activeTab?.mirror ? undefined : "none" }}>
          <MiniTable roomCode={roomCode} />
          <p className="phone-tab-hint">The live table, as the TV shows it. Turn your phone sideways for a bigger view.</p>
        </div>
      )}
      {activeTab ? null : (
      <>
      {view.title && <h1 className="phone-view-title">{view.title}</h1>}
      {view.subtitle && <p className="phone-view-subtitle">{view.subtitle}</p>}
      {(view.stats ?? view.pad?.stats ?? []).length > 0 && (
        <div className="phone-pad-stats">
          {(view.stats ?? view.pad?.stats ?? []).map((stat) => (
            <span key={stat.label} className="phone-pad-stat">
              <small>{stat.label}</small>
              <strong>{stat.value}</strong>
            </span>
          ))}
        </div>
      )}
      {view.note && <p className="phone-view-note">{view.note}</p>}

      {view.cards && view.cards.length > 0 && (
        <div className={`phone-view-hand${view.cardStyle === "tall" ? " is-tall" : ""}`}>
          {view.cards.map((card) => (
            <button
              key={card.id}
              className={`phone-card${card.playable === false ? " is-dead" : ""}`}
              style={card.color ? { background: card.color } : undefined}
              disabled={card.playable === false || view.waiting}
              onClick={() => choose(card.id)}
            >
              {card.label}
            </button>
          ))}
        </div>
      )}

      {view.choices && view.choices.length > 0 && (
        <div className="phone-view-choices">
          {view.choices.map((choice) => (
            <button
              key={choice.id}
              className="phone-choice"
              disabled={view.waiting}
              onClick={() => choose(choice.id)}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}

      {view.slider && (
        <div className="phone-view-slider">
          <label className="phone-slider-label">
            {view.slider.label}: <strong>{amount}</strong>
          </label>
          <input
            type="range"
            min={view.slider.min}
            max={view.slider.max}
            step={view.slider.step}
            value={amount}
            disabled={view.waiting}
            onChange={(e) => setAmount(Number(e.target.value))}
          />
          <button
            className="phone-action is-primary"
            disabled={view.waiting}
            onClick={() => choose(view.slider!.id, amount)}
          >
            {view.slider.submitLabel}
          </button>
        </div>
      )}

      {view.input && (
        <form
          className="phone-view-input"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = text.trim();
            if (trimmed) choose("submit", trimmed);
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={view.input.placeholder}
            maxLength={view.input.maxLength}
            disabled={view.waiting}
            autoComplete="off"
          />
          <button type="submit" className="phone-action is-primary" disabled={view.waiting || !text.trim()}>
            {view.input.submitLabel}
          </button>
        </form>
      )}

      {view.actions && view.actions.length > 0 && (
        <div className="phone-view-actions">
          {view.actions.map((action) => (
            <button
              key={action.id}
              className={`phone-action is-${action.style ?? "muted"}`}
              disabled={action.disabled || view.waiting}
              onClick={() => choose(action.id)}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}

      {view.pad && <PhonePad pad={view.pad} send={send} disabled={view.waiting} />}
      </>
      )}
    </div>
  );
}
