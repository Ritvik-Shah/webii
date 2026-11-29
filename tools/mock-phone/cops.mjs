// Cops & Robbers, played for real: a TV, a /watch mirror and several mock
// phones. Each phone is steered by a bot that sees what a player sees -- the
// city as the mirror draws it -- and acts by touching its own phone: the
// thumbstick, the pad buttons, the shop list. Nobody reads the host's
// state, so a pass means the whole chain works: thumb -> phone -> room ->
// host simulation -> every phone's screen, the TV and the mirror.
//
//   node tools/mock-phone/cops.mjs [host] [players=4] [rounds=2] [minutes=3]
//   SHOTS=<dir> node tools/mock-phone/cops.mjs ...   # also writes screenshots
import { closeAllTabs, openWindow, sleep } from "./cdp.mjs";
import { MockPhone } from "./phone.mjs";
import { Bot } from "../cops/bot.mts";
import { copsFor } from "../../src/screen/games/cops/sim.ts";
import { applyFrame } from "../../src/screen/games/cops/wire.ts";

const HOST = process.argv[2] ?? "http://localhost:4173";
const PLAYERS = Number(process.argv[3] ?? 4);
const ROUNDS = Number(process.argv[4] ?? 2);
const MINUTES = Number(process.argv[5] ?? 3);
const SHOTS = process.env.SHOTS;
let failures = 0;
const ok = (name, cond, extra = "") => {
  console.log(`  ${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` ${extra}`}`);
  if (!cond) failures += 1;
};
const taken = new Set();
const shot = async (tab, name) => {
  if (!SHOTS || taken.has(name)) return;
  taken.add(name);
  await tab.screenshot(`${SHOTS}/${name}.png`);
  console.log(`  [shot] ${name}.png`);
};

async function bigScreen(url, { record = false } = {}) {
  const tab = await openWindow("about:blank");
  await tab.send("Page.enable");
  await tab.send("Runtime.enable");
  await tab.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  if (record) {
    // The mirror's own snapshots, kept where the harness can read them: this
    // is exactly what a person watching the TV knows, and nothing more.
    await tab.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => { const Real = window.WebSocket;
        window.WebSocket = function (...args) { const ws = new Real(...args);
          ws.addEventListener("message", (e) => { try { const m = JSON.parse(e.data);
            if (m.type !== "snapshot") return;
            if (m.view === "game:cops") { window.__copsFull = m.state; window.__copsFullAt = performance.now(); }
            if (m.view === "game:cops-frame") { const at = performance.now(); if (window.__copsFrameAt) window.__copsMaxGap = Math.max(window.__copsMaxGap || 0, at - window.__copsFrameAt); window.__copsFrame = m.state; window.__copsFrameAt = at; window.__copsFrames = (window.__copsFrames || 0) + 1; window.__copsBytes = (window.__copsBytes || 0) + e.data.length; }
          } catch {} });
          return ws; };
        window.WebSocket.prototype = Real.prototype; Object.assign(window.WebSocket, Real); })();`,
    });
  }
  await tab.goto(url);
  return tab;
}

/** The city as the mirror last heard it. */
async function seen(watch) {
  const raw = await watch.eval(`JSON.stringify({ full: window.__copsFull || null, frame: window.__copsFrame || null })`);
  const { full, frame } = JSON.parse(raw);
  if (!full) return null;
  return frame ? applyFrame(full.hud.view, frame) : full.hud.view;
}

function readPhone(phone) {
  return phone.tab.eval(`(() => {
    const v = document.querySelector('.phone-view'); if (!v) return null;
    const t = (sel) => (v.querySelector(sel) || {}).textContent || "";
    return {
      waiting: v.classList.contains('is-waiting'),
      title: t('.phone-view-title'), subtitle: t('.phone-view-subtitle'), note: t('.phone-view-note'),
      stats: Object.fromEntries([...v.querySelectorAll('.phone-pad-stat')].map((s) => [s.querySelector('small').textContent, s.querySelector('strong').textContent])),
      pad: [...v.querySelectorAll('.phone-pad-button')].map((b) => ({ text: b.textContent, disabled: b.disabled })),
      buttons: [...v.querySelectorAll('.phone-choice, .phone-action')].map((b) => ({ text: b.textContent, disabled: b.disabled })),
      progress: !!v.querySelector('.phone-pad-progress'),
      stick: !!v.querySelector('.phone-stick'),
    };
  })()`);
}

/** Point the remote at a TV element (via its socket, as in coup.mjs) and press A. */
async function pointAndPress(phone, tv, selector, index) {
  const spot = await tv.eval(
    `(() => { const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: ((r.left + r.width / 2) / innerWidth) * 100, y: ((r.top + r.height / 2) / innerHeight) * 100 }; })()`,
  );
  if (!spot) throw new Error(`nothing matching ${selector}[${index}] on the TV`);
  const msg = JSON.stringify({ type: "pointer", ox: (spot.x - 50) / 100, oy: (spot.y - 50) / 100 });
  for (let i = 0; i < 5; i += 1) {
    await phone.tab.eval(`window.__send.call(window.__ws, ${JSON.stringify(msg)})`);
    await sleep(80);
  }
  await sleep(250);
  await phone.tab.bringToFront();
  await phone.press("a");
  await sleep(600);
}

/** The stick, sent the way PhonePad sends it. Real drags are tested separately. */
function stick(phone, x, y) {
  const msg = JSON.stringify({ type: "stick", x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  return phone.tab.eval(`window.__ws && window.__ws.readyState === 1 && (window.__send.call(window.__ws, ${JSON.stringify(msg)}), true)`);
}

/** A real tap on a pad button (pointerdown is what the pad listens for). */
async function tapPad(phone, index) {
  const box = await phone.tab.eval(`(() => { const b = document.querySelectorAll('.phone-pad-button')[${index}];
    if (!b || b.disabled) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) return false;
  await phone.tab.clickAt(box.x, box.y);
  return true;
}

async function tapButton(phone, pattern) {
  const box = await phone.tab.eval(`(() => { const b = [...document.querySelectorAll('.phone-choice, .phone-action')].find((e) => new RegExp(${JSON.stringify(pattern)}).test(e.textContent) && !e.disabled);
    if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) return false;
  await phone.tab.clickAt(box.x, box.y);
  return true;
}

const PAD_INDEX = { act: 0, fire: 1, dash: 1, "use:sneakers": 2, "use:smoke": 3, "use:disguise": 4 };
const BUY = { "buy:sneakers": "^Buy Sneakers", "buy:smoke": "^Buy Smoke", "buy:disguise": "^Buy Disguise" };

// ---------------------------------------------------------------------------

console.log(`\n== ${PLAYERS} phones, a TV and a watch screen (${HOST})`);
await closeAllTabs();
const tv = await bigScreen(`${HOST}/`);
const roomCode = await tv.waitFor(
  `(() => { const el = document.querySelector('.pairing-code'); return el && el.textContent.trim().length === 4 ? el.textContent.trim() : null; })()`,
  { label: "a room code" },
);
ok("TV opened a room", /^[A-Z0-9]{4}$/.test(roomCode), roomCode);

const phones = [];
for (let i = 0; i < PLAYERS; i += 1) {
  const phone = await MockPhone.open(`${HOST}/play/${roomCode}`);
  for (let tries = 0; tries < 20; tries += 1) {
    if (await phone.tab.eval(`!!document.querySelector('.wiimote')`)) break;
    await phone.clearGate();
    await sleep(500);
  }
  // Out of the game the remote streams motion; the menu pointer is sent
  // directly (see pointAndPress), so drop the stream to keep the local
  // room quick. In the game the phone stops it by itself -- checked below.
  await phone.tab.eval(`(() => { const send = WebSocket.prototype.send; window.__send = send; window.__sent = {};
    WebSocket.prototype.send = function (data) {
      window.__ws = this;
      try { const t = JSON.parse(data).type; window.__sent[t] = (window.__sent[t] || 0) + 1;
        if (!window.__inGame && (t === "motion" || t === "pointer")) return; } catch {}
      return send.call(this, data); }; return true; })()`);
  phones.push(phone);
  await sleep(1200);
}
const watch = await bigScreen(`${HOST}/watch/${roomCode}`, { record: true });
await sleep(800);
const seated = await tv.waitFor(
  `(() => { const n = document.querySelectorAll('.pairing-seat.is-joined').length; return n >= ${PLAYERS} ? n : 0; })()`,
  { label: "every phone to take a seat", timeout: 45000 },
);
ok(`all ${PLAYERS} phones took a seat`, seated === PLAYERS, seated);

await tv.bringToFront();
await phones[0].press("a");
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "the Wii Menu" });
await tv.bringToFront();
await shot(tv, "01-menu-with-cops");

const tile = await tv.eval(`[...document.querySelectorAll('.wii-tile-title')].findIndex((e) => e.textContent === 'Cops & Robbers')`);
ok("Cops & Robbers has a channel tile", tile >= 0, tile);
await pointAndPress(phones[0], tv, ".wii-grid > *", tile);
await tv.waitFor(`!!document.querySelector('.mii-select-grid')`, { label: "Mii select" });
for (let i = 0; i < PLAYERS; i += 1) {
  await tv.waitFor(`/Player ${i + 1} /.test(document.body.innerText)`, { label: `player ${i + 1}'s pick` });
  const tiles = await tv.eval(`document.querySelectorAll('.mii-select-tile').length`);
  await pointAndPress(phones[i], tv, ".mii-select-tile", i % tiles);
}
await tv.waitFor(`!!document.querySelector('.cops-setup')`, { label: "the teams screen" });
for (const p of phones) await p.tab.eval(`window.__inGame = true; window.__sent = {}; true`);
ok("all Miis picked: the teams screen is up", true);

for (let round = 1; round <= ROUNDS; round += 1) {
  console.log(`\n== round ${round}`);
  await sleep(1200);
  let views = await Promise.all(phones.map(readPhone));
  const roles = views.map((v) => (/COP/.test(v?.title ?? "") ? "cop" : /ROBBER/.test(v?.title ?? "") ? "robber" : "?"));
  const copCount = roles.filter((r) => r === "cop").length;
  ok(`every phone is told its role (${roles.join(", ")})`, roles.every((r) => r !== "?"), JSON.stringify(views.map((v) => v?.title)));
  ok(`${copsFor(PLAYERS)} cop(s) for ${PLAYERS} players, the rest robbers`, copCount === copsFor(PLAYERS), copCount);
  const tvCops = await tv.eval(`document.querySelectorAll('.cops-teams .is-cop .cops-roster').length`);
  ok("the TV lists the same teams", tvCops === copCount, tvCops);
  ok("player 1's phone has the round settings and Start", views[0].buttons.some((b) => /Start the round/.test(b.text)) && views[0].buttons.some((b) => /3 minute/.test(b.text)));
  if (round === 1) {
    await shot(tv, "02-tv-teams");
    await shot(phones[0].tab, "03-phone-host-setup");
    const other = roles.findIndex((r, i) => i > 0 && r !== roles[0]);
    if (other > 0) await shot(phones[other].tab, `04-phone-${roles[other]}-setup`);
  }
  await watch.waitFor(`!!document.querySelector('.cops-setup')`, { label: "the mirror's teams screen" });
  ok("the watch screen shows the teams too", true);

  await tapButton(phones[0], `^${MINUTES} minute`);
  await sleep(500);
  ok(`round length set to ${MINUTES} minutes`, await tv.eval(`/${MINUTES}:00/.test(document.querySelector('.cops-clock').textContent)`));
  await tapButton(phones[0], "^Start the round");
  await tv.waitFor(`!!document.querySelector('.cops-countdown')`, { label: "the countdown" });
  ok("countdown on the TV", true);
  await sleep(3500);
  await tv.waitFor(`!document.querySelector('.cops-overlay')`, { label: "play to start" });

  views = await Promise.all(phones.map(readPhone));
  ok("every phone becomes a game pad with a stick", views.every((v) => v?.stick && v.pad.length >= 2), JSON.stringify(views.map((v) => v?.pad.length)));
  const copIdx = roles.indexOf("cop");
  const robIdx = roles.indexOf("robber");
  ok("cops get Cuff + Fire", /Cuff/.test(views[copIdx].pad[0].text) && /Fire/.test(views[copIdx].pad[1].text), JSON.stringify(views[copIdx].pad));
  ok("robbers get their action, Dash and three gear slots", views[robIdx].pad.length === 5 && /Dash/.test(views[robIdx].pad[1].text), JSON.stringify(views[robIdx].pad));
  ok("the cop starts with cuffs only (Fire locked)", views[copIdx].pad[1].disabled && views[copIdx].stats.Weapon === "Cuffs");

  // --- a real thumb on the stick: the robber should walk that way ---
  {
    const before = (await seen(watch)).agents[robIdx];
    const box = await phones[robIdx].tab.eval(`(() => { const r = document.querySelector('.phone-stick').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; })()`);
    const t = phones[robIdx].tab;
    await t.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x, y: box.y }] });
    for (let k = 1; k <= 6; k++) {
      await t.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: box.x - (box.w * 0.45 * k) / 6, y: box.y }] });
      await sleep(30);
    }
    await sleep(1000);
    await t.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(600);
    const after = (await seen(watch)).agents[robIdx];
    ok(`dragging the stick left walks the robber left (${Math.round(before.x)} -> ${Math.round(after.x)})`, after.x < before.x - 80, JSON.stringify({ before: before.x, after: after.x }));
    await sleep(400);
    const still = (await seen(watch)).agents[robIdx];
    ok("letting go stops them", Math.abs(still.x - after.x) < 6, `${after.x} -> ${still.x}`);
  }

  // --- latency: stick on the phone -> movement on the /watch mirror ---
  {
    const lat = [];
    for (let k = 0; k < 5; k++) {
      const base = (await seen(watch)).agents[copIdx];
      const t0 = Date.now();
      await stick(phones[copIdx], k % 2 ? -1 : 1, 0);
      for (;;) {
        const now = (await seen(watch)).agents[copIdx];
        if (Math.abs(now.x - base.x) > 4) break;
        if (Date.now() - t0 > 3000) break;
        await sleep(5);
      }
      lat.push(Date.now() - t0);
      await stick(phones[copIdx], 0, 0);
      await sleep(400);
    }
    lat.sort((a, b) => a - b);
    console.log(`  stick -> mirror latency (ms): ${lat.join(", ")}`);
    ok(`thumb to /watch in well under a quarter second (median ${lat[2]} ms)`, lat[2] < 250, lat);
  }

  // --- everyone plays ---
  const bots = phones.map((_, i) => new Bot(i + 1, Math.random, 0.75));
  const seenKinds = new Set();
  let lastFeed = "";
  let over = null;
  let mismatches = 0;
  let checks = 0;
  const deadline = Date.now() + (MINUTES * 60 + 60) * 1000;
  const startedAt = Date.now();
  let tick = 0;
  while (Date.now() < deadline) {
    const v = await seen(watch);
    if (!v) {
      await sleep(100);
      continue;
    }
    if (v.phase === "over") {
      over = v;
      break;
    }
    tick++;
    const now = Date.now() - startedAt;
    for (let i = 0; i < phones.length; i++) {
      const out = bots[i].think(v, now);
      await stick(phones[i], out.stick.x, out.stick.y);
      for (const id of out.press) {
        if (id in PAD_INDEX) await tapPad(phones[i], PAD_INDEX[id]);
        else if (id in BUY) await tapButton(phones[i], BUY[id]);
      }
    }
    const feed = v.feed.map((f) => f.text);
    if (feed[0] && feed[0] !== lastFeed) {
      lastFeed = feed[0];
      console.log(`  [${(v.clock / 60) | 0}:${String(Math.floor(v.clock % 60)).padStart(2, "0")}] ${feed[0]}`);
      if (/cuffed/.test(feed[0])) seenKinds.add("arrest");
      if (/stopped/.test(feed[0])) seenKinds.add("foil");
      if (/robbed the/.test(feed[0])) seenKinds.add("heist");
      if (/broke .* out/.test(feed[0])) seenKinds.add("rescue");
      if (/upgraded/.test(feed[0])) seenKinds.add("upgrade");
      if (/ALARM|JAILBREAK/.test(feed[0])) seenKinds.add("alarm");
      if (/served their time/.test(feed[0])) seenKinds.add("served");
      if (/smoke bomb/.test(feed[0])) seenKinds.add("smoke");
    }

    // Every few ticks: do the phones, the TV and the mirror all agree?
    if (tick % 15 === 0) {
      const pv = await Promise.all(phones.map(readPhone));
      for (let i = 0; i < phones.length; i++) {
        const a = v.agents[i];
        checks++;
        // The phone refreshes every 150 ms and the mirror's scoreboard every
        // 250 ms, so a sale or a job can land between two reads. Only a
        // disagreement that outlasts a few refreshes counts.
        const agrees = async () => {
          const w = (await seen(watch)).agents[i];
          const ph = await readPhone(phones[i]);
          if (w.role !== "robber") return { ok: true };
          if (w.jailed) return { ok: /jail/i.test(ph.title), what: `jailed on the mirror, phone says "${ph.title}"` };
          if (/jail/i.test(ph.title)) return { ok: false, what: "phone says jail, mirror says free" };
          return { ok: !ph.stats.Cash || ph.stats.Cash === `$${w.cash}`, what: `cash phone ${ph.stats.Cash} vs mirror $${w.cash}` };
        };
        let verdict = { ok: pv[i].stats.Cash === undefined || a.role !== "robber" || (a.jailed ? /jail/i.test(pv[i].title) : pv[i].stats.Cash === `$${a.cash}`) };
        for (let retry = 0; retry < 5 && !verdict.ok; retry++) {
          await sleep(200);
          verdict = await agrees();
        }
        if (!verdict.ok) {
          mismatches++;
          console.log(`  disagreement for P${i + 1}: ${verdict.what}`);
        }
        // Screenshots of the moments worth seeing.
        if (round === 1) {
          if (a.role === "robber" && a.jailed) await shot(phones[i].tab, "10-phone-in-jail");
          if (a.role === "robber" && a.task?.kind === "rob") {
            await shot(phones[i].tab, "07-phone-robbing");
            await shot(tv, "08-tv-robbery-in-progress");
          }
          if (a.role === "robber" && pv[i].buttons.some((b) => /^Buy/.test(b.text))) await shot(phones[i].tab, "09-phone-at-the-shop");
          if (a.role === "cop" && a.tier >= 1) await shot(phones[i].tab, "11-phone-cop-with-taser");
        }
      }
      const tvClock = await tv.eval(`document.querySelector('.cops-clock')?.textContent`);
      const wClock = await watch.eval(`document.querySelector('.cops-clock')?.textContent`);
      const secs = (s) => (s ? Number(s.split(":")[0]) * 60 + Number(s.split(":")[1]) : NaN);
      const gapNow = await watch.eval(`Math.round(performance.now() - (window.__copsFrameAt || 0))`);
      if (Math.abs(secs(tvClock) - secs(wClock)) > 1) {
        console.log(`  (mirror's last movement frame arrived ${gapNow} ms ago)`);
        mismatches++;
        console.log(`  clock drift: TV ${tvClock} vs mirror ${wClock}`);
      }
      if (round === 1 && tick === 30) {
        await shot(tv, "05-tv-city");
        await shot(watch, "06-watch-city");
      }
      if (round === 1 && v.sites.some((s) => s.alarm > 0)) await shot(watch, "12-watch-alarm");
      if (round === 1 && v.agents.some((a) => a.jailed)) await shot(tv, "13-tv-someone-in-jail");
    }
    await sleep(60);
  }

  ok(`round ${round} ended`, !!over, "");
  if (!over) break;
  for (const p of phones) await stick(p, 0, 0);
  console.log(`  winner: ${over.winner}s · seen: ${[...seenKinds].join(", ")}`);
  ok("heists, arrests or stopped crimes happened along the way", seenKinds.has("heist") || seenKinds.has("arrest") || seenKinds.has("foil"), [...seenKinds]);
  ok(`phones, TV and mirror agreed (${mismatches} lasting disagreements in ${checks} spot checks)`, mismatches === 0, mismatches);
  if (over.winner === "robber") ok("robbers won on time: the clock ran out", over.clock <= 0.5, over.clock);
  else ok("cops won: every robber in jail at once", over.agents.filter((a) => a.role === "robber").every((a) => a.jailed));

  await tv.waitFor(`!!document.querySelector('.cops-final')`, { label: "the results" });
  await sleep(1500);
  const tvWin = await tv.eval(`document.querySelector('.cops-final h1').textContent`);
  const wWin = await watch.eval(`document.querySelector('.cops-final h1')?.textContent`);
  ok("TV and mirror show the same result", tvWin === wWin, `${tvWin} vs ${wWin}`);
  const results = await Promise.all(phones.map(readPhone));
  const winners = results.filter((r) => /You win/.test(r.title)).length;
  const expected = over.agents.filter((a) => a.role === over.winner).length;
  ok(`the ${expected} winner phone(s) say so`, winners === expected, results.map((r) => r.title));
  const motion = await Promise.all(phones.map((p) => p.tab.eval(`JSON.stringify(window.__sent)`)));
  const streamed = motion.map((m) => JSON.parse(m)).reduce((n, m) => n + (m.motion || 0) + (m.pointer || 0), 0);
  ok(`phones stopped streaming motion during the game (${streamed} motion/pointer messages from ${PLAYERS} phones)`, streamed === 0, motion);
  const traffic = await watch.eval(`JSON.stringify({ frames: window.__copsFrames, bytes: window.__copsBytes, gap: window.__copsMaxGap })`);
  const tr = JSON.parse(traffic);
  console.log(`  mirror got ${tr.frames} movement frames, avg ${Math.round(tr.bytes / tr.frames)} bytes each, longest gap ${Math.round(tr.gap)} ms`);
  if (round === 1) {
    await shot(tv, "14-tv-results");
    await shot(watch, "15-watch-results");
    await shot(phones[results.findIndex((r) => /You win/.test(r.title))].tab, "16-phone-you-win");
    const loser = results.findIndex((r) => /You lose/.test(r.title));
    if (loser >= 0) await shot(phones[loser].tab, "17-phone-you-lose");
  }

  if (round < ROUNDS) {
    const copsBefore = over.agents.filter((a) => a.role === "cop").map((a) => a.player);
    ok("player 1 can start a rematch", await tapButton(phones[0], "^Play again"));
    await tv.waitFor(`!!document.querySelector('.cops-setup')`, { label: "teams again" });
    await sleep(1000);
    const v2 = await seen(watch);
    const copsAfter = v2.agents.filter((a) => a.role === "cop").map((a) => a.player);
    ok(`teams swap on a rematch (cops ${copsBefore} -> ${copsAfter})`, copsAfter.every((p) => !copsBefore.includes(p)) || PLAYERS < 2 * copsFor(PLAYERS), "");
  }
}

await tapButton(phones[0], "^Back to the Wii Menu");
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "back at the Wii Menu" });
ok("Back on a phone returns everyone to the Wii Menu", true);
await phones[1].tab.waitFor(`!document.querySelector('.phone-view')`, { label: "phones back to remotes" });
ok("...and the phones become remotes again", true);

console.log(`\n${failures === 0 ? "All Cops & Robbers checks passed." : `${failures} FAILURES`}`);
await sleep(300);
await closeAllTabs();
process.exit(failures === 0 ? 0 : 1);
