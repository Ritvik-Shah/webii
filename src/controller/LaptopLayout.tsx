import { useEffect, useRef, useState, type ReactNode } from "react";
import "./laptop.css";

/** The TV the mirror draws, in CSS pixels; scaled to fit the laptop's pane. */
const TV_W = 1600;
const TV_H = 900;
const POINTER_EVERY_MS = 33;

/**
 * Laptop mode: the same controller a phone gets, but beside a live copy of
 * the table.
 *
 * The table is the room's ordinary /watch mirror, so it shows exactly what
 * any spectator may see and never anyone's private cards; the only private
 * thing on this screen is this player's own controller on the right. A
 * laptop can't be pointed at the TV like a phone, so while the remote is up
 * the mouse over the table is the pointer and a click is A.
 */
export default function LaptopLayout({
  roomCode,
  send,
  pointing,
  onPhoneLayout,
  children,
}: {
  roomCode: string;
  send: (msg: object) => void;
  /** Mouse-as-pointer is on: menus and Mii Select, not a game's own screen. */
  pointing: boolean;
  onPhoneLayout: () => void;
  children: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const lastSent = useRef(0);
  const aDown = useRef(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => setScale(Math.max(0.1, Math.min(wrap.clientWidth / TV_W, wrap.clientHeight / TV_H)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  function aim(clientX: number, clientY: number, force = false) {
    const box = frameRef.current?.getBoundingClientRect();
    if (!box) return;
    const now = performance.now();
    if (!force && now - lastSent.current < POINTER_EVERY_MS) return;
    lastSent.current = now;
    // The screen maps an offset of 0 to the middle and 0.5 to the edge.
    const ox = (clientX - box.left) / box.width - 0.5;
    const oy = (clientY - box.top) / box.height - 0.5;
    send({ type: "pointer", ox: Math.round(ox * 1000) / 1000, oy: Math.round(oy * 1000) / 1000 });
  }

  function release() {
    if (!aDown.current) return;
    aDown.current = false;
    send({ type: "button", button: "A", state: "up" });
  }

  return (
    <div className="laptop">
      <section className="laptop-table" ref={wrapRef}>
        <div className="laptop-frame" ref={frameRef} style={{ width: TV_W * scale, height: TV_H * scale }}>
          <iframe
            title="The table"
            src={`/watch/${roomCode}`}
            style={{ width: TV_W, height: TV_H, transform: `scale(${scale})` }}
          />
          {pointing && (
            <div
              className="laptop-aim"
              onMouseMove={(e) => aim(e.clientX, e.clientY)}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                aim(e.clientX, e.clientY, true);
                aDown.current = true;
                send({ type: "button", button: "A", state: "down" });
              }}
              onMouseUp={release}
              onMouseLeave={release}
              onContextMenu={(e) => {
                // Right click is B, the Wii Remote's other trigger.
                e.preventDefault();
                send({ type: "button", button: "B", state: "down" });
                send({ type: "button", button: "B", state: "up" });
              }}
            />
          )}
        </div>
        <p className="laptop-hint">
          {pointing
            ? "Point with your mouse on the table · click = A · right-click = B"
            : "Your cards and choices are on the right. The table shows only what everyone can see."}
          <button type="button" onClick={onPhoneLayout}>
            Phone layout
          </button>
        </p>
      </section>
      <aside className="laptop-side">{children}</aside>
    </div>
  );
}
