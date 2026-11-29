import { useCallback, useMemo, useRef } from "react";
import { MIRROR_DELAY_MS } from "../../../../shared/protocol";
import { useSnapshotBuffer } from "../interpolate";
import { CopsTable } from "./CopsTable";
import { applyFrame, type FrameSnapshot, type FullSnapshot } from "./wire";

/**
 * Read-only mirror. The scoreboard comes from the latest full snapshot; the
 * people come from the movement frames, buffered a hair behind live and
 * interpolated so they glide rather than step.
 */
export function CopsSpectator({ full, frame }: { full: FullSnapshot; frame: FrameSnapshot | null }) {
  // 150 world units in one step is a teleport (into or out of jail): cut, don't slide.
  const sample = useSnapshotBuffer(frame, { delayMs: MIRROR_DELAY_MS, snapDistance: 150 });
  const fullRef = useRef(full);
  fullRef.current = full;
  const sampleRef = useRef(sample);
  sampleRef.current = sample;
  const draw = useCallback(() => {
    const base = fullRef.current.hud.view;
    const f = sampleRef.current(performance.now());
    return f ? applyFrame(base, f) : base;
  }, []);

  // The clock rides on the movement frames too, so it ticks with the TV
  // rather than only when the next full snapshot lands.
  const second = frame && full.hud.view.phase === "play" ? Math.ceil(frame.c) : null;
  const hud = useMemo(
    () => (second === null ? full.hud : { ...full.hud, view: { ...full.hud.view, clock: second } }),
    [full.hud, second],
  );

  return <CopsTable frame={draw} hud={hud} players={full.players} spectating />;
}
