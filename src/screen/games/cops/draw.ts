// Draws the city and everyone in it. Shared by the host TV and every /watch
// mirror, so both show exactly the same picture from the same MatchView.
import {
  BUILDINGS,
  BUILDING_BY_ID,
  CHAR_R,
  FENCES,
  HEISTS,
  ROADS_H,
  ROADS_V,
  ROAD_W,
  WORLD_H,
  WORLD_W,
  ZONE_RADIUS,
  jailCell,
  type AgentView,
  type BuildingKind,
  type MatchView,
} from "./sim";

export const COP_BLUE = "#2f6fe0";
export const ROBBER_RED = "#d8402f";

const LOOK: Record<BuildingKind, { wall: string; roof: string; sign: string; icon: string }> = {
  gas: { wall: "#c9c2b2", roof: "#e0563f", sign: "#fff", icon: "⛽" },
  donut: { wall: "#f3c6d6", roof: "#e4689a", sign: "#fff", icon: "🍩" },
  jewelry: { wall: "#d9d2f0", roof: "#7a5ad6", sign: "#fff", icon: "💎" },
  gear: { wall: "#c7d6b0", roof: "#4f7a2f", sign: "#fff", icon: "🎒" },
  police: { wall: "#c4d2e8", roof: "#2b4f8f", sign: "#fff", icon: "🚓" },
  bank: { wall: "#efe6c8", roof: "#b08a2e", sign: "#fff", icon: "🏦" },
  apartments: { wall: "#b9a596", roof: "#7d5c49", sign: "#fff", icon: "🏢" },
  mart: { wall: "#cfe6e2", roof: "#2f9a8a", sign: "#fff", icon: "🛒" },
  arcade: { wall: "#30285a", roof: "#5a3fb0", sign: "#ffd84a", icon: "🕹️" },
  electronics: { wall: "#c8d0d8", roof: "#3f5f7a", sign: "#fff", icon: "📺" },
  hideout: { wall: "#5a4a3a", roof: "#2e2620", sign: "#ffcf6b", icon: "🕶️" },
  fountain: { wall: "#9fc7e8", roof: "#bfe0f7", sign: "#fff", icon: "⛲" },
};

// ---------------------------------------------------------------------------
// The static city, drawn once into an offscreen canvas per size.
// ---------------------------------------------------------------------------

let cache: { key: string; canvas: HTMLCanvasElement } | null = null;

function cityLayer(scale: number): HTMLCanvasElement {
  const dpr = window.devicePixelRatio || 1;
  const key = `${scale.toFixed(4)}@${dpr}`;
  if (cache?.key === key) return cache.canvas;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(WORLD_W * scale * dpr);
  canvas.height = Math.ceil(WORLD_H * scale * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);

  // Grass and lots.
  ctx.fillStyle = "#7fae5a";
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // Sidewalk blocks.
  ctx.fillStyle = "#cfc8ba";
  for (const [x0, x1] of [[40, 430], [530, 910], [1010, 1390], [1490, 1880]]) {
    for (const [y0, y1] of [[40, 280], [380, 680], [780, 1040]]) {
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
  // The park and the back lot stay green.
  ctx.fillStyle = "#6fa64a";
  ctx.fillRect(48, 392, 374, 276);
  ctx.fillStyle = "#8c8a76";
  ctx.fillRect(1712, 392, 166, 280);

  // Roads.
  ctx.fillStyle = "#4a4d55";
  for (const y of ROADS_H) ctx.fillRect(0, y - ROAD_W / 2, WORLD_W, ROAD_W);
  for (const x of ROADS_V) ctx.fillRect(x - ROAD_W / 2, 0, ROAD_W, WORLD_H);
  ctx.fillRect(0, 0, WORLD_W, 40);
  ctx.fillRect(0, 1040, WORLD_W, 40);
  ctx.fillRect(0, 0, 40, WORLD_H);
  ctx.fillRect(1880, 0, 40, WORLD_H);
  // Lane markings.
  ctx.strokeStyle = "rgba(255, 220, 90, 0.75)";
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 22]);
  for (const y of ROADS_H) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_W, y);
    ctx.stroke();
  }
  for (const x of ROADS_V) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, WORLD_H);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Crosswalks at each junction.
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  for (const x of ROADS_V) {
    for (const y of ROADS_H) {
      for (let i = -3; i <= 3; i++) {
        ctx.fillRect(x - 46, y + i * 13 - 4, 10, 8);
        ctx.fillRect(x + 36, y + i * 13 - 4, 10, 8);
        ctx.fillRect(x + i * 13 - 4, y - 46, 8, 10);
        ctx.fillRect(x + i * 13 - 4, y + 36, 8, 10);
      }
    }
  }

  // Park trees.
  for (const [x, y] of [[90, 430], [380, 440], [90, 630], [380, 630], [340, 530], [1760, 640], [1850, 430]]) {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.ellipse(x + 6, y + 8, 26, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3f7f32";
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#4f9a3e";
    ctx.beginPath();
    ctx.arc(x - 6, y - 6, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Buildings.
  for (const b of BUILDINGS) {
    const look = LOOK[b.kind];
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(b.x + 8, b.y + 10, b.w, b.h);
    if (b.kind === "fountain") {
      ctx.fillStyle = "#d8d2c4";
      ctx.beginPath();
      ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#6fb4ea";
      ctx.beginPath();
      ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - 12, b.h / 2 - 12, 0, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.fillStyle = look.wall;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = look.roof;
    ctx.fillRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(b.x + 8, b.y + 8 + ((b.h - 16) * i) / 4);
      ctx.lineTo(b.x + b.w - 8, b.y + 8 + ((b.h - 16) * i) / 4);
      ctx.stroke();
    }
    // Name and icon.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "44px 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif";
    const cx = b.kind === "police" ? b.x + 92 : b.x + b.w / 2;
    ctx.fillText(look.icon, cx, b.y + b.h / 2 - 16);
    ctx.font = "800 22px 'Trebuchet MS', 'Segoe UI', sans-serif";
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    const label = b.kind === "police" ? "POLICE HQ" : b.name.toUpperCase();
    ctx.fillText(label, cx + 1, b.y + b.h / 2 + 30);
    ctx.fillStyle = look.sign;
    ctx.fillText(label, cx, b.y + b.h / 2 + 28);
    const heist = HEISTS[b.id];
    if (heist) {
      ctx.font = "800 18px 'Trebuchet MS', sans-serif";
      ctx.fillStyle = "#ffe27a";
      ctx.fillText(`$${heist.payout}`, cx, b.y + b.h / 2 + 54);
    }
  }

  // The cell block inside HQ.
  const police = BUILDING_BY_ID.police;
  ctx.fillStyle = "#30343d";
  ctx.fillRect(police.x + 158, police.y + 22, 128, 176);
  ctx.fillStyle = "#454a55";
  ctx.fillRect(police.x + 162, police.y + 26, 120, 168);
  ctx.font = "800 15px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#ffcf6b";
  ctx.fillText("JAIL", police.x + 222, police.y + 14);

  // Doors.
  for (const b of BUILDINGS) {
    if (!b.door) continue;
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.arc(b.door.x, b.door.y, ZONE_RADIUS * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Fences: robbers hop them, cops go round.
  for (const f of FENCES) {
    ctx.fillStyle = "#a9b0b8";
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.strokeStyle = "#5d646c";
    ctx.lineWidth = 1.5;
    const horizontal = f.w > f.h;
    const len = horizontal ? f.w : f.h;
    for (let i = 0; i < len; i += 10) {
      ctx.beginPath();
      if (horizontal) {
        ctx.moveTo(f.x + i, f.y);
        ctx.lineTo(f.x + i + 8, f.y + f.h);
      } else {
        ctx.moveTo(f.x, f.y + i);
        ctx.lineTo(f.x + f.w, f.y + i + 8);
      }
      ctx.stroke();
    }
    ctx.fillStyle = "#5d646c";
    for (let i = 0; i <= len; i += 40) {
      const px = horizontal ? f.x + i : f.x + f.w / 2;
      const py = horizontal ? f.y + f.h / 2 : f.y + i;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  cache = { key, canvas };
  return canvas;
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

function person(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  shirt: string,
  skin: string,
  hair: string,
  facing: number,
  t: number,
  moving: boolean,
  r = CHAR_R,
) {
  const bob = moving ? Math.sin(t * 16) * 2 : 0;
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x + 3, y + r * 0.8, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  // Feet.
  if (moving) {
    const step = Math.sin(t * 16) * 5;
    ctx.fillStyle = "#2a2a2a";
    ctx.beginPath();
    ctx.arc(x - 6, y + r * 0.6 + step * 0.3, 4, 0, Math.PI * 2);
    ctx.arc(x + 6, y + r * 0.6 - step * 0.3, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Body.
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.ellipse(x, y + 4 + bob, r * 0.85, r * 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
  // Head, turned a touch towards where they're heading.
  const hx = x + Math.cos(facing) * 2;
  const hy = y - r * 0.55 + bob + Math.sin(facing) * 1.5;
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(hx, hy, r * 0.58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(hx, hy - 2, r * 0.58, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  return { hx, hy };
}

function drawAgent(ctx: CanvasRenderingContext2D, a: AgentView, t: number) {
  if (a.disguised > 0) {
    // Looks like anyone else on the street -- a faint ring gives it away to
    // people who know what to look for.
    person(ctx, a.x, a.y, "#8f8f8f", a.skin, a.hair, a.facing, t, a.moving);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, CHAR_R + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    label(ctx, a.x, a.y - CHAR_R - 22, "?", "rgba(0,0,0,0.5)");
    return;
  }
  const team = a.role === "cop" ? COP_BLUE : ROBBER_RED;
  // Team ring under their feet.
  ctx.strokeStyle = team;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(a.x, a.y + CHAR_R * 0.7, CHAR_R + 2, CHAR_R * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (a.sneakers > 0 || a.dash > 0 || a.sugar > 0) {
    // Speed lines.
    ctx.strokeStyle = a.sugar > 0 ? "rgba(255,130,190,0.8)" : "rgba(255,255,255,0.8)";
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i++) {
      const bx = a.x - Math.cos(a.facing) * (CHAR_R + 6);
      const by = a.y - Math.sin(a.facing) * (CHAR_R + 6) + i * 8;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - Math.cos(a.facing) * 18, by - Math.sin(a.facing) * 18);
      ctx.stroke();
    }
  }

  const shirt = a.role === "cop" ? "#1f3f8a" : a.shirt;
  const { hx, hy } = person(ctx, a.x, a.y, shirt, a.skin, a.hair, a.facing, t, a.moving);
  if (a.role === "cop") {
    // Cap and badge.
    ctx.fillStyle = "#16244a";
    ctx.beginPath();
    ctx.arc(hx, hy - 3, CHAR_R * 0.62, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(hx - CHAR_R * 0.7, hy - 4, CHAR_R * 1.4, 4);
    ctx.fillStyle = "#ffd24a";
    ctx.beginPath();
    ctx.arc(hx, hy - 7, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(a.x - 5, a.y + 2, 3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Stripes and a mask.
    ctx.strokeStyle = "rgba(20,20,20,0.55)";
    ctx.lineWidth = 3;
    for (const dy of [0, 7]) {
      ctx.beginPath();
      ctx.moveTo(a.x - CHAR_R * 0.7, a.y + dy);
      ctx.lineTo(a.x + CHAR_R * 0.7, a.y + dy);
      ctx.stroke();
    }
    ctx.fillStyle = "#141414";
    ctx.fillRect(hx - CHAR_R * 0.6, hy - 2, CHAR_R * 1.2, 6);
    ctx.fillStyle = "#fff";
    ctx.fillRect(hx - 6, hy - 1, 3, 3);
    ctx.fillRect(hx + 3, hy - 1, 3, 3);
    // Loot bag.
    if (a.cash > 0) {
      const big = Math.min(1, a.cash / 600);
      ctx.fillStyle = "#c9a54a";
      ctx.beginPath();
      ctx.arc(a.x + CHAR_R * 0.85, a.y + 6, 6 + big * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3b2d0d";
      ctx.font = "800 10px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("$", a.x + CHAR_R * 0.85, a.y + 6);
    }
  }

  if (a.protectedFor > 0 && Math.floor(t * 8) % 2 === 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(a.x, a.y, CHAR_R + 9, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (a.stunned > 0) {
    // Net over them.
    ctx.strokeStyle = "rgba(240,240,240,0.9)";
    ctx.lineWidth = 1.5;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(a.x - CHAR_R, a.y + i * 7 - 4);
      ctx.lineTo(a.x + CHAR_R, a.y + i * 7 - 4);
      ctx.moveTo(a.x + i * 7, a.y - CHAR_R - 4);
      ctx.lineTo(a.x + i * 7, a.y + CHAR_R - 4);
      ctx.stroke();
    }
  }
  if (a.slowed > 0) {
    ctx.strokeStyle = "#ffe24a";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const ang = t * 9 + i * 2.1;
      ctx.beginPath();
      ctx.moveTo(a.x + Math.cos(ang) * 10, a.y + Math.sin(ang) * 10);
      ctx.lineTo(a.x + Math.cos(ang + 0.5) * 22, a.y + Math.sin(ang + 0.5) * 22);
      ctx.stroke();
    }
  }

  // Progress ring for a job.
  if (a.task) {
    const p = Math.min(1, a.task.progress / a.task.duration);
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(a.x, a.y - CHAR_R - 30, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = a.task.kind === "rob" ? "#ffd24a" : "#7af07a";
    ctx.beginPath();
    ctx.arc(a.x, a.y - CHAR_R - 30, 12, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();
  }

  // Name tag, with stars or the weapon.
  const tag = a.role === "cop" ? `${a.name}` : `${a.name}${a.heat > 0 ? " " + "★".repeat(a.heat) : ""}`;
  label(ctx, a.x, a.y - CHAR_R - 14, tag, team);
}

function label(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string) {
  ctx.font = "800 15px 'Trebuchet MS', 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 10, w, 20, 10);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(text, x, y + 1);
}

// ---------------------------------------------------------------------------
// One frame
// ---------------------------------------------------------------------------

/** Fit the world into the canvas, centred. */
export function worldTransform(width: number, height: number) {
  const scale = Math.min(width / WORLD_W, height / WORLD_H);
  return { scale, ox: (width - WORLD_W * scale) / 2, oy: (height - WORLD_H * scale) / 2 };
}

export function drawCity(ctx: CanvasRenderingContext2D, width: number, height: number, v: MatchView, t: number) {
  const { scale, ox, oy } = worldTransform(width, height);
  ctx.fillStyle = "#1c2a1a";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(cityLayer(scale), ox, oy, WORLD_W * scale, WORLD_H * scale);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // Store states: closed signs and alarms.
  for (const s of v.sites) {
    const b = BUILDING_BY_ID[s.id];
    if (!b?.door) continue;
    if (s.closed > 0) {
      ctx.fillStyle = "rgba(20,20,20,0.55)";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.font = "800 22px 'Trebuchet MS', sans-serif";
      ctx.fillStyle = "#ff8a7a";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`CLOSED ${Math.ceil(s.closed)}s`, b.x + b.w / 2, b.y + b.h / 2);
    }
    if (s.alarm > 0) {
      const pulse = (t * 2) % 1;
      ctx.strokeStyle = `rgba(255, 60, 40, ${1 - pulse})`;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(b.door.x, b.door.y, 40 + pulse * 120, 0, Math.PI * 2);
      ctx.stroke();
      if (Math.floor(t * 4) % 2 === 0) {
        ctx.strokeStyle = "rgba(255, 60, 40, 0.9)";
        ctx.lineWidth = 6;
        ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
      }
    }
  }

  // Pedestrians.
  for (const p of v.peds) {
    person(ctx, p.x, p.y, p.shirt, p.skin, "#3b2a1f", 0, t + p.id, true, CHAR_R * 0.8);
    if (p.flee > 0) {
      ctx.font = "800 18px sans-serif";
      ctx.fillStyle = "#ffef5a";
      ctx.textAlign = "center";
      ctx.fillText("!", p.x, p.y - 26);
    }
  }

  // Prisoners in their cells.
  for (const a of v.agents) {
    if (!a.jailed) continue;
    const cell = jailCell(Math.max(0, v.agents.filter((o) => o.jailed && o.player < a.player).length));
    person(ctx, cell.x, cell.y, "#ff8a2a", a.skin, a.hair, Math.PI / 2, t, false, CHAR_R * 0.8);
    ctx.font = "800 12px 'Trebuchet MS', sans-serif";
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.fillText(`${a.name.slice(0, 7)} ${Math.ceil(a.sentence)}`, cell.x, cell.y + 22);
  }
  // Cell bars over them.
  const police = BUILDING_BY_ID.police;
  ctx.strokeStyle = "#1a1c22";
  ctx.lineWidth = 3;
  for (let x = police.x + 166; x < police.x + 282; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x, police.y + 26);
    ctx.lineTo(x, police.y + 194);
    ctx.stroke();
  }

  // Everyone on the street, back to front.
  const out = v.agents.filter((a) => !a.jailed).sort((a, b) => a.y - b.y);
  for (const a of out) drawAgent(ctx, a, t);

  // Darts.
  for (const d of v.darts) {
    const ang = Math.atan2(d.vy, d.vx);
    if (d.tier === 1) {
      ctx.strokeStyle = "#ffe24a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - Math.cos(ang) * 22, d.y - Math.sin(ang) * 22);
      ctx.stroke();
    } else if (d.tier === 2) {
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 16, 0, Math.PI * 2);
      ctx.moveTo(d.x - 16, d.y);
      ctx.lineTo(d.x + 16, d.y);
      ctx.moveTo(d.x, d.y - 16);
      ctx.lineTo(d.x, d.y + 16);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#7ad0ff";
      ctx.beginPath();
      ctx.arc(d.x, d.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(122,208,255,0.35)";
      ctx.beginPath();
      ctx.arc(d.x, d.y, 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Smoke on top of everything.
  for (const s of v.smokes) {
    const fade = Math.min(1, s.life / 1.2);
    for (let i = 0; i < 7; i++) {
      const ang = i * 0.9 + t * 0.4;
      const rr = 50 + (i % 3) * 18;
      ctx.fillStyle = `rgba(200, 200, 210, ${0.42 * fade})`;
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(ang) * 55, s.y + Math.sin(ang) * 45, rr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
