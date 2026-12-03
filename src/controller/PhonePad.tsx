import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { PhonePad as PhonePadSpec } from "../../shared/protocol";

/** Don't flood the room: ~30 updates a second at most, and only on change. */
const SEND_EVERY_MS = 33;
/** Changes smaller than this are noise from a resting thumb. */
const DEADBAND = 0.06;

interface PhonePadProps {
  pad: PhonePadSpec;
  send: (msg: object) => void;
  disabled?: boolean;
}

/**
 * A thumbstick and a cluster of up to six face buttons. The stick is analog: it
 * reports how far and which way the thumb is from where it first touched
 * down, clamped to the ring, so a player can creep or sprint.
 */
export default function PhonePad({ pad, send, disabled }: PhonePadProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pointerRef = useRef<number | null>(null);
  const lastSentRef = useRef({ x: 0, y: 0, at: 0 });
  const pendingRef = useRef<{ x: number; y: number } | null>(null);
  const timerRef = useRef<number | null>(null);

  function flush() {
    timerRef.current = null;
    const next = pendingRef.current;
    if (!next) return;
    pendingRef.current = null;
    lastSentRef.current = { ...next, at: performance.now() };
    send({ type: "stick", x: next.x, y: next.y });
  }

  function report(x: number, y: number, force = false) {
    const last = lastSentRef.current;
    if (!force && Math.abs(x - last.x) < DEADBAND && Math.abs(y - last.y) < DEADBAND) return;
    pendingRef.current = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    const wait = SEND_EVERY_MS - (performance.now() - last.at);
    if (force || wait <= 0) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      flush();
    } else if (timerRef.current === null) {
      timerRef.current = window.setTimeout(flush, wait);
    }
  }

  function track(e: ReactPointerEvent<HTMLDivElement>) {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const radius = rect.width / 2;
    let x = (e.clientX - (rect.left + radius)) / radius;
    let y = (e.clientY - (rect.top + radius)) / radius;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    setKnob({ x, y });
    report(x, y);
  }

  function release() {
    pointerRef.current = null;
    setKnob({ x: 0, y: 0 });
    report(0, 0, true);
  }

  // A stick held when the view goes away must not leave the character running.
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (lastSentRef.current.x !== 0 || lastSentRef.current.y !== 0) send({ type: "stick", x: 0, y: 0 });
    };
  }, [send]);

  useEffect(() => {
    if (disabled && pointerRef.current !== null) release();
  }, [disabled]);

  return (
    <div className="phone-pad" style={pad.accent ? ({ "--pad-accent": pad.accent } as CSSProperties) : undefined}>
      {pad.progress && (
        <div className="phone-pad-progress">
          <span>{pad.progress.label}</span>
          <div className="phone-pad-progress-bar">
            <div style={{ width: `${Math.round(Math.max(0, Math.min(1, pad.progress.value)) * 100)}%` }} />
          </div>
        </div>
      )}
      <div className={`phone-pad-controls${pad.noStick ? " is-buttons-only" : ""}`}>
        {!pad.noStick && (
        <div
          ref={baseRef}
          className={`phone-stick${disabled ? " is-disabled" : ""}`}
          onPointerDown={(e) => {
            if (disabled) return;
            e.preventDefault();
            pointerRef.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            track(e);
          }}
          onPointerMove={(e) => {
            if (pointerRef.current === e.pointerId) track(e);
          }}
          onPointerUp={(e) => {
            if (pointerRef.current === e.pointerId) release();
          }}
          onPointerCancel={(e) => {
            if (pointerRef.current === e.pointerId) release();
          }}
        >
          <div
            className="phone-stick-knob"
            style={{ transform: `translate(calc(-50% + ${knob.x * 34}%), calc(-50% + ${knob.y * 34}%))` }}
          />
        </div>
        )}
        <div className={`phone-pad-buttons is-${Math.min(6, pad.buttons.length)}`}>
          {pad.buttons.slice(0, 6).map((button) => (
            <button
              key={button.id}
              className="phone-pad-button"
              style={button.color ? { background: button.color } : undefined}
              disabled={disabled || button.disabled}
              onPointerDown={(e) => {
                e.preventDefault();
                if (disabled || button.disabled) return;
                send({ type: "action", id: button.id });
                if (navigator.vibrate) navigator.vibrate(12);
              }}
            >
              <span className="phone-pad-button-label">{button.label}</span>
              {button.sub && <span className="phone-pad-button-sub">{button.sub}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
