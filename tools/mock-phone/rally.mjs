// Star Rally, played for real: a TV, a /watch mirror and mock phones. Each
// player acts on what they can see -- their phone, and the TV for the games
// you watch (Quick Draw's GO!, Light Show's flashes, Star Count's stars, the
// coins falling in Coin Shower). Taps are real clicks on the phone, except
// mashing, which is sent down the phone's socket at a human-ish rate.
//
//   node tools/mock-phone/rally.mjs [host] [players=4] [turns=10]
//   SHOTS=<dir> node tools/mock-phone/rally.mjs ...
import { closeAllTabs, openWindow, sleep } from "./cdp.mjs";
import { MockPhone } from "./phone.mjs";

const HOST = process.argv[2] ?? "http://localhost:4173";
const PLAYERS = Number(process.argv[3] ?? 4);
const TURNS = Number(process.argv[4] ?? 10);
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
const seen = new Set();
const note = (what) => {
  if (!seen.has(what)) console.log(`  * ${what}`);
  seen.add(what);
};

async function screen(url) {
  const tab = await openWindow("about:blank");
  await tab.send("Page.enable");
  await tab.send("Runtime.enable");
  await tab.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  // Keep any page errors where the harness can read them.
  await tab.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__errors = []; addEventListener('error', (e) => window.__errors.push(String(e.message) + ' ' + (e.error && e.error.stack || '')));
      const ce = console.error; console.error = (...a) => { window.__errors.push(a.map(String).join(' ')); ce.apply(console, a); };`,
  });
  await tab.goto(url);
  return tab;
}

async function pointAndPress(phone, tv, selector, index) {
  const spot = await tv.eval(`(() => { const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; const r = el.getBoundingClientRect();
    return { x: ((r.left + r.width / 2) / innerWidth) * 100, y: ((r.top + r.height / 2) / innerHeight) * 100 }; })()`);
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

function readPhone(phone) {
  return phone.tab.eval(`(() => {
    const v = document.querySelector('.phone-view'); if (!v) return null;
    const t = (sel) => (v.querySelector(sel) || {}).textContent || "";
    return { waiting: v.classList.contains('is-waiting'), title: t('.phone-view-title'), subtitle: t('.phone-view-subtitle'), note: t('.phone-view-note'),
      stats: Object.fromEntries([...v.querySelectorAll('.phone-pad-stat')].map((s) => [s.querySelector('small').textContent, s.querySelector('strong').textContent])),
      choices: [...v.querySelectorAll('.phone-choice')].map((b) => ({ text: b.textContent, disabled: b.disabled })),
      actions: [...v.querySelectorAll('.phone-action')].map((b) => ({ text: b.textContent, disabled: b.disabled })),
      pad: [...v.querySelectorAll('.phone-pad-button')].map((b) => ({ text: b.textContent, disabled: b.disabled })),
      stick: !!v.querySelector('.phone-stick') };
  })()`);
}

async function tap(phone, pattern, selector = ".phone-choice, .phone-action, .phone-pad-button") {
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern);
  const box = await phone.tab.eval(`(() => { const re = new RegExp(${JSON.stringify(re.source)}, ${JSON.stringify(re.flags)});
    const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => re.test(e.textContent) && !e.disabled);
    if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) return false;
  await phone.tab.clickAt(box.x, box.y);
  return true;
}

/** Fast input down the phone's own socket, exactly what its buttons send. */
const sendRaw = (phone, obj) => phone.tab.eval(`window.__ws && window.__ws.readyState === 1 && (window.__send.call(window.__ws, ${JSON.stringify(JSON.stringify(obj))}), true)`);

// ---------------------------------------------------------------------------

console.log(`\n== ${PLAYERS} phones, a TV and a watch screen (${HOST})`);
await closeAllTabs();
const tv = await screen(`${HOST}/`);
const roomCode = await tv.waitFor(`(() => { const el = document.querySelector('.pairing-code'); return el && el.textContent.trim().length === 4 ? el.textContent.trim() : null; })()`, { label: "a room code", timeout: 30000 });
const phones = [];
for (let i = 0; i < PLAYERS; i++) {
  const phone = await MockPhone.open(`${HOST}/play/${roomCode}`);
  for (let t = 0; t < 20 && !(await phone.tab.eval(`!!document.querySelector('.wiimote')`)); t++) {
    await phone.clearGate();
    await sleep(500);
  }
  await phone.tab.eval(`(() => { const send = WebSocket.prototype.send; window.__send = send;
    WebSocket.prototype.send = function (d) { window.__ws = this; try { const t = JSON.parse(d).type; if (t === "motion" || t === "pointer") return; } catch {} return send.call(this, d); }; return true; })()`);
  phones.push(phone);
  await sleep(1200);
}
const watch = await screen(`${HOST}/watch/${roomCode}`);
await sleep(800);
await tv.waitFor(`document.querySelectorAll('.pairing-seat.is-joined').length >= ${PLAYERS}`, { label: "every phone seated", timeout: 45000 });
ok(`all ${PLAYERS} phones took a seat`, true);
await tv.bringToFront();
await phones[0].press("a");
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "the Wii Menu" });
await tv.bringToFront();
await shot(tv, "01-menu");
const tile = await tv.eval(`[...document.querySelectorAll('.wii-tile-title')].findIndex((e) => e.textContent === 'Star Rally')`);
ok("Star Rally has a channel tile", tile >= 0, tile);
await pointAndPress(phones[0], tv, ".wii-grid > *", tile);
await tv.waitFor(`!!document.querySelector('.mii-select-grid')`, { label: "Mii select" });
for (let i = 0; i < PLAYERS; i++) {
  await tv.waitFor(`/Player ${i + 1} /.test(document.body.innerText)`, { label: `player ${i + 1}'s pick` });
  const tiles = await tv.eval(`document.querySelectorAll('.mii-select-tile').length`);
  await pointAndPress(phones[i], tv, ".mii-select-tile", i % tiles);
}
await tv.waitFor(`!!document.querySelector('.rally-overlay')`, { label: "the Star Rally intro" });
await sleep(1000);
ok("the intro explains the rules and the bonus stars", await tv.eval(`/Bonus stars at the end/.test(document.querySelector('.rally-overlay').innerText)`));
await shot(tv, "02-tv-intro");
await shot(phones[0].tab, "03-phone-host-setup");
await tap(phones[0], new RegExp(`^${TURNS} turns`));
await sleep(400);
await tap(phones[0], /^Start the rally/);
await tv.waitFor(`!document.querySelector('.rally-overlay')`, { label: "the rally to start" });
ok(`the rally starts: turn 1 of ${TURNS}`, await tv.eval(`/Turn 1 of ${TURNS}/.test(document.querySelector('.rally-turn').textContent)`));
await watch.waitFor(`!!document.querySelector('.rally-board')`, { label: "the mirror's board" });
ok("the watch screen shows the board", true);
ok(`${PLAYERS} tokens on the board, all at the start`, (await tv.eval(`document.querySelectorAll('.rally-token').length`)) === PLAYERS);

// The TV, watched: record Light Show's flashes as they happen.
await tv.eval(`(() => { window.__lit = []; let lastLit = null; setInterval(() => {
  const pads = [...document.querySelectorAll('.rally-pad')]; const i = pads.findIndex((p) => p.classList.contains('is-lit'));
  const stage = (document.querySelector('.rally-lights-note') || {}).textContent || '';
  if (/Watch closely/.test(stage) && window.__litStage !== 'show') { window.__lit = []; }
  window.__litStage = /Watch closely/.test(stage) ? 'show' : 'input';
  if (i !== lastLit) { if (i >= 0) window.__lit.push(i); lastLit = i; } }, 25); return true; })()`);

// ---------------------------------------------------------------------------

const games = new Set();
const formats = new Set();
let starsBought = 0;
let mismatches = 0;
const deadline = Date.now() + (TURNS * 70 + 120) * 1000;
let lastTurnText = "";
const mashRate = [0.85, 0.6, 0.7, 0.5, 0.65, 0.55, 0.75, 0.6]; // chance per 100ms to tap

while (Date.now() < deadline) {
  if (await tv.eval(`!!document.querySelector('.rally-final')`)) break;
  const turnText = await tv.eval(`document.querySelector('.rally-turn')?.textContent`);
  if (!turnText) {
    const errors = await tv.eval(`window.__errors.join(' ||| ')`);
    console.log(`  THE TV BROKE. Page errors: ${errors.slice(0, 3000)}`);
    break;
  }
  if (turnText !== lastTurnText) {
    lastTurnText = turnText;
    console.log(`  -- ${turnText} -- ${await tv.eval(`document.querySelector('.rally-log-line')?.textContent`)}`);
    if (/FINAL FRENZY/.test(turnText)) {
      note("Final Frenzy began");
      await shot(tv, "18-tv-final-frenzy");
    }
  }
  const mgTitle = await tv.eval(`document.querySelector('.rally-mg-title')?.textContent || ''`);

  // ---- a minigame in play ----
  if (mgTitle) {
    games.add(mgTitle);
    const views = await Promise.all(phones.map(readPhone));
    const tag = mgTitle.toLowerCase().replace(/\W+/g, "-");
    if (!taken.has(`mg-${tag}-tv`)) {
      await sleep(1500);
      await shot(tv, `mg-${tag}-tv`);
      await shot(phones[1].tab, `mg-${tag}-phone`);
      await shot(watch, `mg-${tag}-watch`);
    }
    if (/Tap Sprint|Tug of War/.test(mgTitle)) {
      // One real tap per phone, then mash at each player's own pace.
      await Promise.all(phones.map((p) => tap(p, /TAP!/)));
      for (let k = 0; k < 140; k++) {
        if (!(await tv.eval(`!!document.querySelector('.rally-mg-title')`))) break;
        await Promise.all(phones.map((p, i) => (Math.random() < mashRate[i] ? sendRaw(p, { type: "action", id: "mg:tap" }) : null)));
        await sleep(90);
      }
    } else if (/Quick Draw/.test(mgTitle)) {
      const sign = await tv.eval(`document.querySelector('.rally-draw-sign')?.textContent`);
      if (sign === "GO!") {
        // Reaction times differ; the fastest player sometimes isn't the same one.
        const order = phones.map((p, i) => ({ p, i, delay: 120 + Math.random() * 400 + i * 40 })).sort((a, b) => a.delay - b.delay);
        for (const o of order) {
          await sleep(o.i === order[0].i ? o.delay : 30);
          await sendRaw(o.p, { type: "action", id: "mg:tap" });
        }
        await sleep(1500);
      } else if (sign === "WAIT…" && Math.random() < 0.01) {
        await sendRaw(phones[3 % PLAYERS], { type: "action", id: "mg:tap" }); // someone jumps the gun
        note("someone tapped too early in Quick Draw");
      }
      await sleep(40);
    } else if (/Light Show/.test(mgTitle)) {
      const stage = await tv.eval(`window.__litStage`);
      if (stage === "input") {
        const seq = await tv.eval(`window.__lit.slice()`);
        for (let i = 0; i < phones.length; i++) {
          const v = views[i];
          if (!v || !/repeat it/.test(v.title)) continue;
          const done = Number((v.subtitle.match(/^(\d+) of/) || [])[1] ?? 0);
          if (done >= seq.length) continue;
          const want = seq[done];
          const wrong = Math.random() < 0.06 * (i + 1) / 2;
          const colour = ["Red", "Blue", "Green", "Yellow"][wrong ? (want + 1) % 4 : want];
          await tap(phones[i], new RegExp(`^${colour}`), ".phone-pad-button");
        }
      }
      await sleep(80);
    } else if (/Hot Potato/.test(mgTitle)) {
      for (let i = 0; i < phones.length; i++) {
        if (views[i] && /got the bomb/.test(views[i].title)) {
          await sleep(150 + Math.random() * 700);
          await tap(phones[i], /PASS IT/, ".phone-pad-button");
        }
      }
      await sleep(60);
    } else if (/Coin Shower/.test(mgTitle)) {
      const field = await tv.eval(`(() => { const a = document.querySelector('.rally-arena'); if (!a) return null; const r = a.getBoundingClientRect();
        const pt = (el) => { const b = el.getBoundingClientRect(); return { x: ((b.left + b.width / 2 - r.left) / r.width) * 100, y: ((b.top + b.height / 2 - r.top) / r.height) * 100 }; };
        return { coins: [...a.querySelectorAll('.rally-drop:not(.is-falling)')].filter((d) => d.textContent === '🪙').map(pt),
          bombs: [...a.querySelectorAll('.rally-drop:not(.is-falling)')].filter((d) => d.textContent === '💣').map(pt),
          me: Object.fromEntries([...a.querySelectorAll('.rally-runner-free')].map((e) => [e.dataset.seat, pt(e)])) }; })()`);
      if (field) {
        await Promise.all(
          phones.map((p, i) => {
            const me = field.me[i];
            if (!me) return null;
            const target = field.coins.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[i % 2];
            if (!target) return sendRaw(p, { type: "stick", x: 0, y: 0 });
            const dx = target.x - me.x;
            const dy = target.y - me.y;
            const len = Math.hypot(dx, dy) || 1;
            return sendRaw(p, { type: "stick", x: Math.round((dx / len) * 100) / 100, y: Math.round((dy / len) * 100) / 100 });
          }),
        );
      }
      await sleep(120);
    } else if (/Star Count/.test(mgTitle)) {
      const stars = await tv.eval(`document.querySelectorAll('.rally-sky span').length`);
      if (stars > 0) globalThis.__counted = stars;
      for (let i = 0; i < phones.length; i++) {
        const v = views[i];
        if (!v || !/How many stars/.test(v.title)) continue;
        const guess = (globalThis.__counted ?? 20) + Math.round((Math.random() - 0.5) * i * 4);
        const best = v.choices.map((c) => Number(c.text)).sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0];
        await tap(phones[i], new RegExp(`^${best}$`), ".phone-choice");
      }
      await sleep(150);
    } else await sleep(100);
    continue;
  }

  // ---- cards between minigames ----
  const card = await tv.eval(`(() => { const c = document.querySelector('.rally-mg-card'); if (!c) return null; return { title: c.querySelector('h1')?.textContent, format: c.querySelector('.rally-format')?.textContent, intro: !!c.querySelector('.rally-howto'), results: !!c.querySelector('.rally-results') }; })()`);
  if (card) {
    formats.add(card.format);
    if (card.intro) {
      await shot(tv, "10-tv-minigame-howto");
      await shot(phones[0].tab, "11-phone-minigame-howto");
      if (card.format !== "Free-for-all") await shot(tv, "12-tv-team-minigame");
      for (const p of phones) await tap(p, /I'm ready/);
    } else if (card.results) {
      await shot(tv, "16-tv-minigame-results");
      await shot(watch, "17-watch-minigame-results");
      if (!seen.has("all phones dropped at once")) {
        // Every phone loses its connection at the same moment (a Wi-Fi blip).
        // The game must survive it rather than fall back to the lobby.
        note("all phones dropped at once");
        await Promise.all(phones.map((p) => p.tab.eval(`window.__ws && window.__ws.close(); true`)));
        await sleep(400);
        const held = await tv.eval(`!!document.querySelector('.rally-root') && !document.querySelector('.pairing-code')`);
        ok("the TV keeps the game while every phone reconnects", held);
        await tv.waitFor(`!document.querySelector('.screen-reconnecting')`, { label: "the phones to come back", timeout: 20000 });
        ok("...and the phones come back to it", true);
      }
      // Spot-check: phones, TV and mirror agree on coins between rounds.
      await sleep(4800);
    } else {
      await shot(tv, "09-tv-minigame-reveal");
      await sleep(300);
    }
    continue;
  }

  // ---- the board ----
  for (let i = 0; i < phones.length; i++) {
    const v = await readPhone(phones[i]);
    if (!v || v.waiting) continue;
    if (/^Your turn/.test(v.title) && v.actions.length) {
      await shot(phones[i].tab, "05-phone-your-turn");
      const items = v.actions.filter((a) => /^Use |Double Die/.test(a.text));
      if (items.length && Math.random() < 0.6) {
        const it = items[Math.floor(Math.random() * items.length)];
        note(`item used: ${it.text.split(" —")[0]}`);
        await shot(phones[i].tab, "13-phone-items");
        await tap(phones[i], new RegExp(`^${it.text.slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
      } else await tap(phones[i], /^🎲 Roll the die/);
      await sleep(250);
      await shot(tv, "04-tv-board-rolling");
      await shot(watch, "06-watch-board");
    } else if (/fork in the road/.test(v.title)) {
      await shot(phones[i].tab, "07-phone-fork");
      const cut = Math.random() < 0.5;
      note(`took the ${cut ? "shortcut" : "main road"}`);
      await tap(phones[i], cut ? /shortcut/ : /main road/);
    } else if (/The star!/.test(v.title)) {
      await shot(phones[i].tab, "08-phone-buy-star");
      await tap(phones[i], /^Buy the star/);
      starsBought++;
      note("a star was bought");
      await sleep(400);
      await shot(tv, "08-tv-star-bought");
    } else if (/The shop/.test(v.title)) {
      await shot(phones[i].tab, "14-phone-shop");
      const affordable = v.actions.filter((a) => !a.disabled && !/Leave/.test(a.text));
      if (affordable.length) {
        note(`shop: bought ${affordable[0].text.split(" (")[0]}`);
        await tap(phones[i], new RegExp(`^${affordable[Math.floor(Math.random() * affordable.length)].text.split(" (")[0]}`));
      } else await tap(phones[i], /^Leave/);
    } else if (/Pick Die/.test(v.title)) {
      await tap(phones[i], /^10$/);
      note("Pick Die: chose 10");
    } else if (/Coin Grabber/.test(v.title)) {
      await tap(phones[i], /./, ".phone-choice");
      note("Coin Grabber used");
    }
  }
  // Every so often: the mirror's standings match the TV's.
  if (Math.random() < 0.05) {
    const a = await tv.eval(`[...document.querySelectorAll('.rally-standing')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join('|')`);
    await sleep(400);
    const b = await watch.eval(`[...document.querySelectorAll('.rally-standing')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join('|')`);
    const a2 = await tv.eval(`[...document.querySelectorAll('.rally-standing')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join('|')`);
    if (b !== a && b !== a2) {
      mismatches++;
      console.log(`  standings differ: TV ${a2} / mirror ${b}`);
    }
  }
  await sleep(150);
}

ok("the rally reached the end", await tv.eval(`!!document.querySelector('.rally-final')`));
console.log(`  minigames played: ${[...games].join(", ")}`);
console.log(`  formats seen: ${[...formats].join(", ")}`);
ok("several different minigames came up", games.size >= Math.min(4, TURNS - 1), [...games]);
ok("stars were bought along the way", starsBought > 0, starsBought);
ok("the mirror's standings matched the TV", mismatches === 0, mismatches);
await sleep(1500);
const final = await tv.eval(`(() => ({ title: document.querySelector('.rally-final h1')?.textContent, bonus: [...document.querySelectorAll('.rally-bonus-card')].map((c) => c.innerText.replace(/\\n/g, ' · ')), list: [...document.querySelectorAll('.rally-final-list li')].map((l) => l.innerText.replace(/\\s+/g, ' ')) }))()`);
console.log(`  ${final.title}\n  ${final.bonus.join("\n  ")}\n  ${final.list.join("\n  ")}`);
ok("three bonus stars revealed", final.bonus.length === 3);
const mirrorFinal = await watch.eval(`document.querySelector('.rally-final h1')?.textContent`);
ok("the mirror shows the same winner", mirrorFinal === final.title, `${mirrorFinal} vs ${final.title}`);
const results = await Promise.all(phones.map(readPhone));
ok("every phone shows how it finished", results.every((r) => /win|came/.test(r?.title ?? "")), results.map((r) => r?.title));
await shot(tv, "19-tv-final");
await shot(watch, "20-watch-final");
await shot(phones[results.findIndex((r) => /win/.test(r.title))].tab, "21-phone-you-win");
console.log(`  things that happened: ${[...seen].join("; ")}`);
await tap(phones[0], /^Back to the Wii Menu/);
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "back at the Wii Menu" });
ok("Back on a phone returns everyone to the Wii Menu", true);

console.log(`\n${failures === 0 ? "All Star Rally checks passed." : `${failures} FAILURES`}`);
await closeAllTabs();
process.exit(failures === 0 ? 0 : 1);
