// Coup, played for real: one TV, one /watch mirror and several mock phones,
// each phone making its own decisions from nothing but what its screen
// shows -- its own influences, its coins, and whatever buttons the host put
// in front of it. Nobody reads the game's state directly, so a pass means
// the whole chain works: phone tap -> room -> host rules -> every phone's
// view and the TV and the mirror.
//
//   node tools/mock-phone/coup.mjs [host] [players=4] [games=2]
//   SHOTS=<dir> node tools/mock-phone/coup.mjs   # also writes screenshots
import { closeAllTabs, openWindow, sleep } from "./cdp.mjs";
import { MockPhone } from "./phone.mjs";

const HOST = process.argv[2] ?? "http://localhost:5173";
const PLAYERS = Number(process.argv[3] ?? 4);
const GAMES = Number(process.argv[4] ?? 2);
const SHOTS = process.env.SHOTS;
// Same scaling as rules.ts: big tables get a bigger court deck.
const DECK = 5 * (PLAYERS >= 9 ? 5 : PLAYERS >= 7 ? 4 : 3);
let failures = 0;
const ok = (name, cond, extra = "") => {
  console.log(`  ${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` ${extra}`}`);
  if (!cond) failures += 1;
};
const shot = async (tab, name) => {
  if (!SHOTS) return;
  await tab.screenshot(`${SHOTS}/${name}.png`);
  console.log(`  [shot] ${name}.png`);
};
const taken = new Set();
const shotOnce = async (tab, name) => {
  if (taken.has(name)) return;
  taken.add(name);
  await shot(tab, name);
};

async function bigScreen(url) {
  const tab = await openWindow("about:blank");
  await tab.send("Page.enable");
  await tab.send("Runtime.enable");
  await tab.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await tab.goto(url);
  return tab;
}

/** Everything a player can see and touch on their phone right now. */
function read(phone) {
  return phone.tab.eval(`(() => {
    const v = document.querySelector('.phone-view'); if (!v) return null;
    const t = (sel) => (v.querySelector(sel) || {}).textContent || "";
    return {
      waiting: v.classList.contains('is-waiting'),
      title: t('.phone-view-title'), subtitle: t('.phone-view-subtitle'), note: t('.phone-view-note'),
      buttons: [...v.querySelectorAll('.phone-choice, .phone-action')].map((b, i) => ({ i, text: b.textContent, disabled: b.disabled, kind: b.className })),
      cards: [...v.querySelectorAll('.phone-card')].map((b, i) => ({ i, text: b.textContent, disabled: b.disabled })),
    };
  })()`);
}

async function clickNth(phone, selector, index) {
  const box = await phone.tab.locate(`document.querySelectorAll(${JSON.stringify(selector)})[${index}]`);
  if (!box) throw new Error(`no ${selector}[${index}]`);
  await phone.tab.clickAt(box.x, box.y);
}

/**
 * Point this phone's remote at an element on the TV and press A.
 *
 * Getting into Coup is the only pointing there is -- the game itself is all
 * taps -- and the real wrist-to-cursor path is what island.mjs and
 * fishing.mjs exist to prove. Five headless windows fight over which one
 * gets orientation events, so here the phone sends the absolute pointer
 * reading its motion stream would have computed, down its own room socket,
 * and then A is a real click on the remote.
 */
async function pointAndPress(phone, tv, selector, index) {
  const spot = await tv.eval(
    `(() => { const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: ((r.left + r.width / 2) / innerWidth) * 100, y: ((r.top + r.height / 2) / innerHeight) * 100 }; })()`,
  );
  if (!spot) throw new Error(`nothing matching ${selector}[${index}] on the TV`);
  const msg = JSON.stringify({ type: "pointer", ox: (spot.x - 50) / 100, oy: (spot.y - 50) / 100 });
  for (let i = 0; i < 5; i += 1) {
    const sent = await phone.tab.eval(`!!(window.__ws && window.__ws.readyState === 1 && (window.__send.call(window.__ws, ${JSON.stringify(msg)}), true))`);
    if (!sent) throw new Error("phone has no open room socket");
    await sleep(80);
  }
  await sleep(250);
  if (process.env.DEBUG) {
    console.log("   cursor", await tv.eval(`[...document.querySelectorAll('.wii-cursor')].map(c=>c.style.left+','+c.style.top).join('|')`), "want", spot);
  }
  // Input only lands on the front window when several are open.
  await phone.tab.bringToFront();
  await phone.press("a");
  await sleep(600);
}

const pick = (items) => items[Math.floor(Math.random() * items.length)];
const chance = (p) => Math.random() < p;

/** One player's mind: given their screen, what do they tap? */
function decide(view) {
  if (!view || view.waiting) return null;
  const live = view.buttons.filter((b) => !b.disabled);
  const byText = (re) => live.find((b) => re.test(b.text));

  if (/^Your turn/.test(view.title)) {
    const coup = byText(/^Coup/);
    if (coup && (live.length === 1 || chance(0.7))) return { what: "button", i: coup.i, label: coup.text };
    const honest = live.filter((b) => !/bluff/.test(b.text) && !/^Coup/.test(b.text));
    const bluffs = live.filter((b) => /bluff/.test(b.text));
    const choice = bluffs.length && chance(0.3) ? pick(bluffs) : pick(honest.length ? honest : live);
    return { what: "button", i: choice.i, label: choice.text };
  }
  if (/who\?$/.test(view.title)) {
    const targets = live.filter((b) => /phone-choice/.test(b.kind));
    const t = pick(targets);
    return { what: "button", i: t.i, label: t.text };
  }
  if (/^Lose an influence/.test(view.title) || /^Keep \d+ more/.test(view.title)) {
    const cards = view.cards.filter((c) => !c.disabled);
    const c = pick(cards);
    return { what: "card", i: c.i, label: c.text };
  }
  const challenge = byText(/^Challenge/);
  const allow = byText(/^Allow/);
  if (allow) {
    const honestBlock = live.find((b) => /^Block/.test(b.text) && !/bluff/.test(b.text));
    const bluffBlock = live.find((b) => /^Block/.test(b.text) && /bluff/.test(b.text));
    if (honestBlock && chance(0.85)) return { what: "button", i: honestBlock.i, label: honestBlock.text };
    if (bluffBlock && chance(0.2)) return { what: "button", i: bluffBlock.i, label: bluffBlock.text };
    if (challenge && chance(0.22)) return { what: "button", i: challenge.i, label: challenge.text };
    return { what: "button", i: allow.i, label: allow.text };
  }
  return null;
}

/** Coins on the TV: treasury plus every purse must always be 50. */
function tableCoins(tab) {
  return tab.eval(`(() => {
    const t = Number((document.querySelector('.coup-pile-label strong')||{}).textContent);
    const purses = [...document.querySelectorAll('.coup-seat .coup-coins')].reduce((a, e) => a + Number(e.textContent), 0);
    return { treasury: t, purses, total: t + purses,
      head: (document.querySelector('.coup-banner-head')||{}).textContent,
      revealed: document.querySelectorAll('.coup-discard .coup-card').length,
      hidden: document.querySelectorAll('.coup-seat .coup-card.is-back').length,
      deck: Number(document.querySelectorAll('.coup-pile-label strong')[1]?.textContent) };
  })()`);
}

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
  // A slow first load can render the motion gate after open() looked for it.
  for (let tries = 0; tries < 20; tries += 1) {
    if (await phone.tab.eval(`!!document.querySelector('.wiimote')`)) break;
    await phone.clearGate();
    await sleep(500);
  }
  // The local runtime can't keep up with several phones each streaming
  // pointer + motion at 30 Hz (production can): frames back up in the room
  // until even a button press takes seconds. Coup never reads motion, so
  // drop it, and the idle pointer stream too (see pointAndPress).
  await phone.tab.eval(`(() => { const send = WebSocket.prototype.send; window.__send = send;
    WebSocket.prototype.send = function (data) {
      window.__ws = this;
      try { const t = JSON.parse(data).type; if (t === "motion" || t === "pointer") return; } catch {}
      return send.call(this, data); }; return true; })()`);
  phones.push(phone);
  await sleep(1500);
}
// The watch screen joins before the seat check. Locally, a room's presence
// broadcast can miss the socket it is accepting (it isn't OPEN yet inside
// fetch()), so the last phone in only shows up on the next broadcast --
// which the spectator joining provides.
const watch = await bigScreen(`${HOST}/watch/${roomCode}`);
await sleep(800);
const seated = await tv.waitFor(
  `(() => { const n = document.querySelectorAll('.pairing-seat.is-joined').length; return n >= ${PLAYERS} ? n : 0; })()`,
  { label: "every phone to take a seat", timeout: 45000 },
);
ok(`all ${PLAYERS} phones took a seat`, seated === PLAYERS, seated);


// The watch window opened last and sits in front; the TV's cursor is drawn
// on animation frames, which only run in the front window.
await tv.bringToFront();
await phones[0].press("a");
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "the Wii Menu" });
await tv.bringToFront();
await shot(tv, "01-menu-with-coup");

for (let game = 1; game <= GAMES; game += 1) {
  console.log(`\n== game ${game}: launch from the Wii Menu`);
  await tv.bringToFront();
  const tile = await tv.eval(`[...document.querySelectorAll('.wii-tile-title')].findIndex((e) => e.textContent === 'Coup')`);
  ok("Coup has a channel tile", tile >= 0, tile);
  await pointAndPress(phones[0], tv, ".wii-grid > *", tile);
  await tv.waitFor(`!!document.querySelector('.mii-select-grid')`, { label: "Mii select" });
  for (let i = 0; i < PLAYERS; i += 1) {
    await tv.waitFor(`/Player ${i + 1} /.test(document.body.innerText)`, { label: `player ${i + 1}'s pick` });
    const tiles = await tv.eval(`document.querySelectorAll('.mii-select-tile').length`);
    await pointAndPress(phones[i], tv, ".mii-select-tile", (i + game - 1) % tiles);
  }
  await tv.waitFor(`!!document.querySelector('.coup-root')`, { label: "the Coup table" });
  ok("all Miis picked: the Coup table is up", true);
  await sleep(1200);

  const start = await tableCoins(tv);
  ok("treasury + purses = 50 at the deal", start.total === 50, JSON.stringify(start));
  ok(`${PLAYERS * 2} face-down influences on the table`, start.hidden === PLAYERS * 2, start.hidden);
  ok(`court deck holds ${DECK - PLAYERS * 2}`, start.deck === DECK - PLAYERS * 2, start.deck);

  const first = await Promise.all(phones.map(read));
  ok("every phone shows its own two influences", first.every((v) => v && v.cards.length === 2), first.map((v) => v?.cards.length));
  ok("exactly one phone has the action menu", first.filter((v) => /^Your turn/.test(v.title)).length === 1);
  ok("every phone shows its coins", first.every((v) => /coins? · 2 influence/.test(v.subtitle)), first.map((v) => v.subtitle));

  await watch.waitFor(`!!document.querySelector('.coup-root')`, { label: "the mirror drawing Coup" });
  ok("the watch screen draws the Coup table", true);
  if (game === 1) {
    await shot(tv, "02-tv-deal");
    await shot(watch, "03-watch-deal");
    const actor = phones[first.findIndex((v) => /^Your turn/.test(v.title))];
    await shot(actor.tab, "04-phone-your-turn");
    await shot(phones[first.findIndex((v) => !/^Your turn/.test(v.title))].tab, "05-phone-waiting");
  }

  // Game 2 starts with a deliberate test of the clock: an action nobody
  // answers must go through on its own when the window closes.
  let clockTested = game !== 2;

  const stats = { inputs: 0, challenges: 0, blocks: 0, losses: 0, turns: 0, bluffs: 0, exchanges: 0, coups: 0 };
  let stuck = 0;
  let lastLog = "";
  const deadline = Date.now() + 8 * 60_000;
  let winner = null;

  while (Date.now() < deadline) {
    const views = await Promise.all(phones.map(read));
    const over = views.find((v) => v && /win/i.test(v.title) && v.buttons.some((b) => /Back to the Wii Menu/.test(b.text)));
    if (over) {
      winner = views.findIndex((v) => /^You win/.test(v.title));
      break;
    }

    if (!clockTested) {
      const turn = views.findIndex((v) => v && /^Your turn/.test(v.title));
      if (turn >= 0) {
        const fa = views[turn].buttons.find((b) => /^Foreign Aid/.test(b.text) && !b.disabled);
        if (fa) {
          const before = (await read(phones[turn])).subtitle;
          await clickNth(phones[turn], ".phone-choice, .phone-action", fa.i);
          await sleep(1500);
          const others = await Promise.all(phones.map(read));
          ok("foreign aid lights up every other phone with a Block option",
            others.filter((v, i) => i !== turn && v.buttons.some((b) => /^Block with Duke/.test(b.text))).length === PLAYERS - 1);
          const timer = await tv.eval(`(document.querySelector('.coup-timer')||{}).textContent`);
          ok("the TV is counting down the response window", /\d+s/.test(timer || ""), timer);
          await shot(tv, "10-tv-response-clock");
          console.log("  (letting the window run out: ~20s)");
          await sleep(21_500);
          const after = (await read(phones[turn])).subtitle;
          const coins = (s) => Number(s.match(/^(\d+)/)[1]);
          ok("silence counts as allow: +2 coins when the clock ran out", coins(after) === coins(before) + 2, `${before} -> ${after}`);
          clockTested = true;
          continue;
        }
      }
    }

    let acted = false;
    for (let i = 0; i < phones.length; i += 1) {
      const view = views[i];
      const move = decide(view);
      if (!move) continue;

      // Screens worth keeping, the first time each comes up.
      if (game === 1) {
        if (/^Challenge/.test(view.buttons.map((b) => b.text).join("|")) || view.buttons.some((b) => /^Challenge/.test(b.text))) {
          if (view.buttons.some((b) => /^Block/.test(b.text))) await shotOnce(phones[i].tab, "07-phone-challenge-or-block");
          else await shotOnce(phones[i].tab, "06-phone-challenge");
          await shotOnce(tv, "08-tv-waiting-on-responses");
        }
        if (/who\?$/.test(view.title)) await shotOnce(phones[i].tab, "09-phone-pick-target");
        if (/^Lose an influence/.test(view.title)) {
          await shotOnce(phones[i].tab, "11-phone-lose-influence");
          await shotOnce(tv, "12-tv-losing-influence");
        }
        if (/^Keep/.test(view.title)) await shotOnce(phones[i].tab, "13-phone-exchange");
      }

      if (move.what === "card") await clickNth(phones[i], ".phone-card", move.i);
      else await clickNth(phones[i], ".phone-choice, .phone-action", move.i);
      stats.inputs += 1;
      if (/^Your turn/.test(view.title)) {
        stats.turns += 1;
        if (/bluff/.test(move.label)) stats.bluffs += 1;
        if (/^Coup/.test(move.label)) stats.coups += 1;
        if (/^Exchange/.test(move.label)) stats.exchanges += 1;
      }
      if (/^Challenge/.test(move.label)) stats.challenges += 1;
      if (/^Block/.test(move.label)) stats.blocks += 1;
      if (/^Lose/.test(view.title)) stats.losses += 1;
      console.log(`  P${i + 1}: ${view.title.slice(0, 48).padEnd(48)} -> ${move.label.replace(/\n/g, " ").slice(0, 60)}`);
      acted = true;
      await sleep(450);
      break; // re-read everyone: one tap can change every screen
    }

    if (acted) {
      stuck = 0;
      const coins = await tableCoins(tv);
      if (coins.total !== 50) ok("coins conserved after every move", false, JSON.stringify(coins));
      const cards = coins.hidden + coins.revealed + coins.deck;
      if (cards !== DECK && !/exchang/i.test(coins.head || "")) {
        // an exchange in progress briefly holds 2 cards outside both piles
        const ex = await tv.eval(`/choosing which cards/.test(document.querySelector('.coup-banner')?.textContent||'')`);
        if (!ex) ok(`all ${DECK} court cards always accounted for`, false, JSON.stringify(coins));
      }
      if (game === 1 && !taken.has("14-tv-challenge-result")) {
        const ch = await tv.eval(`(document.querySelector('.coup-banner-challenge')||{}).textContent || ''`);
        if (ch) {
          await shotOnce(tv, "14-tv-challenge-result");
          await shotOnce(watch, "15-watch-challenge-result");
        }
      }
    } else {
      stuck += 1;
      if (stuck > 60) {
        ok("the game never stalls with nobody able to act", false, JSON.stringify(views.map((v) => v?.title)));
        break;
      }
      await sleep(300);
    }
    const log = await tv.eval(`(document.querySelector('.coup-log li')||{}).textContent`);
    if (log !== lastLog) lastLog = log;
  }

  ok(`game ${game} finished with a winner`, winner !== null && winner >= 0, winner);
  console.log(`  ${JSON.stringify(stats)}`);
  ok("some influences were lost along the way", stats.losses > 0 || stats.coups > 0);

  const end = await tableCoins(tv);
  ok("coins still total 50 at the end", end.total === 50, JSON.stringify(end));
  ok("the TV crowns the winner", await tv.eval(`!!document.querySelector('.coup-final')`));
  await sleep(2500);
  const mirrorWinner = await watch.eval(`(document.querySelector('.coup-final h2')||{}).textContent`);
  const tvWinner = await tv.eval(`(document.querySelector('.coup-final h2')||{}).textContent`);
  ok("the watch screen shows the same winner", mirrorWinner && mirrorWinner === tvWinner, `${mirrorWinner} vs ${tvWinner}`);
  const tvLog = await tv.eval(`[...document.querySelectorAll('.coup-log li')].map(e=>e.textContent).join(' | ')`);
  const mirrorLog = await watch.eval(`[...document.querySelectorAll('.coup-log li')].map(e=>e.textContent).join(' | ')`);
  ok("...and the same table talk", tvLog === mirrorLog);
  const leaks = await watch.eval(`document.querySelectorAll('.coup-seat .coup-card.is-face').length === document.querySelectorAll('.coup-lost').length`);
  ok("the mirror only shows face-up (lost) influences", leaks);
  if (game === 1) {
    await shot(tv, "16-tv-winner");
    await shot(watch, "17-watch-winner");
    await shot(phones[winner].tab, "18-phone-you-win");
  }

  await phones[winner].tap("Back to the Wii Menu");
  await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "back at the Wii Menu" });
  ok("Back on a phone returns everyone to the Wii Menu", true);
  await phones[1].tab.waitFor(`!document.querySelector('.phone-view')`, { label: "phones back to remotes" });
  ok("...and the phones become remotes again", true);
}

console.log(`\n${failures === 0 ? "All Coup checks passed." : `${failures} FAILURES`}`);
await sleep(300);
await closeAllTabs();
process.exit(failures === 0 ? 0 : 1);
