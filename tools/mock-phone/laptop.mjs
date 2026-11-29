// A laptop as a controller, in a game of Coup: a TV, two mock phones, and a
// laptop-sized window with a mouse. The laptop should show the table beside
// its own controller, point with the mouse (it picks its Mii by moving over
// its own copy of the table and clicking), and never show anyone's hidden
// cards -- only its own, on its own panel.
//
//   node tools/mock-phone/laptop.mjs [host]
//   SHOTS=<dir> node tools/mock-phone/laptop.mjs
import { closeAllTabs, openWindow, sleep } from "./cdp.mjs";
import { MockPhone } from "./phone.mjs";

const HOST = process.argv[2] ?? "http://localhost:4173";
const SHOTS = process.env.SHOTS;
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

async function screenWindow(url, width, height) {
  const tab = await openWindow("about:blank");
  await tab.send("Page.enable");
  await tab.send("Runtime.enable");
  await tab.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await tab.goto(url);
  return tab;
}

async function phonePoint(phone, tv, selector, index) {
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

/** Where an element inside the laptop's table (an iframe) sits on the laptop's page. */
function inTable(laptop, selector, index = 0) {
  return laptop.eval(`(() => {
    const frame = document.querySelector('.laptop-frame iframe'); const doc = frame.contentDocument;
    const el = doc.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!el) return null;
    const box = document.querySelector('.laptop-frame').getBoundingClientRect();
    const scale = box.width / 1600; const r = el.getBoundingClientRect();
    return { x: box.left + (r.left + r.width / 2) * scale, y: box.top + (r.top + r.height / 2) * scale };
  })()`);
}

/** Mouse over the laptop's table and click: a real mouse, sweeping in. */
async function laptopPointAndClick(laptop, x, y) {
  await laptop.bringToFront();
  for (let k = 1; k <= 6; k++) {
    await laptop.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x - 60 + k * 10, y: y - 30 + k * 5, button: "none", buttons: 0 });
    await sleep(50);
  }
  await sleep(400);
  await laptop.clickAt(x, y);
  await sleep(700);
}

function panel(tab, root) {
  return tab.eval(`(() => {
    const v = document.querySelector(${JSON.stringify(root)} + ' .phone-view'); if (!v) return null;
    const t = (sel) => (v.querySelector(sel) || {}).textContent || "";
    return { waiting: v.classList.contains('is-waiting'), title: t('.phone-view-title'), subtitle: t('.phone-view-subtitle'),
      buttons: [...v.querySelectorAll('.phone-choice, .phone-action')].map((b, i) => ({ i, text: b.textContent, disabled: b.disabled })),
      cards: [...v.querySelectorAll('.phone-card')].map((b, i) => ({ i, text: b.textContent, disabled: b.disabled })) };
  })()`);
}

async function clickIn(tab, root, selector, index) {
  const box = await tab.locate(`document.querySelectorAll(${JSON.stringify(`${root} ${selector}`)})[${index}]`);
  if (box) await tab.clickAt(box.x, box.y);
}

/** A plain player: income, coup when rich, allow everything, lose/keep the first card. */
function decide(view) {
  if (!view || view.waiting) return null;
  const live = view.buttons.filter((b) => !b.disabled);
  const by = (re) => live.find((b) => re.test(b.text));
  if (/^Your turn/.test(view.title)) return { kind: "button", i: (by(/^Coup/) ?? by(/^Income/) ?? live[0]).i };
  if (/who\?$/.test(view.title)) return { kind: "button", i: live.find((b) => /phone-choice|·/.test(b.text))?.i ?? live[0].i };
  if (/^Lose an influence|^Keep \d+ more/.test(view.title)) return { kind: "card", i: view.cards.find((c) => !c.disabled).i };
  const allow = by(/^Allow/);
  if (allow) return { kind: "button", i: allow.i };
  return null;
}

// ---------------------------------------------------------------------------

console.log(`\n== a TV, two phones and a laptop (${HOST})`);
await closeAllTabs();
const tv = await screenWindow(`${HOST}/`, 1600, 900);
const roomCode = await tv.waitFor(`(() => { const el = document.querySelector('.pairing-code'); return el && el.textContent.trim().length === 4 ? el.textContent.trim() : null; })()`, { label: "a room code" });
const phones = [];
for (let i = 0; i < 2; i++) {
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

const laptop = await screenWindow(`${HOST}/play/${roomCode}`, 1440, 900);
await sleep(1500);
const gate = await laptop.eval(`document.querySelector('.permission-button')?.textContent`);
ok("the laptop's join screen speaks to laptops", /join the game/i.test(gate ?? ""), gate);
await laptop.clickText("join the game");
await laptop.waitFor(`!!document.querySelector('.laptop-frame iframe')`, { label: "laptop mode" });
ok("a laptop gets laptop mode: the table plus its controller", await laptop.eval(`!!document.querySelector('.laptop-side .wiimote')`));
ok("phones stay phones", await phones[0].tab.eval(`!document.querySelector('.laptop')`));
await tv.waitFor(`document.querySelectorAll('.pairing-seat.is-joined').length >= 3`, { label: "three seats", timeout: 30000 });
ok("the laptop took a seat as player 3", true);

await tv.bringToFront();
await phones[0].press("a");
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "the menu" });
await laptop.waitFor(`!!document.querySelector('.laptop-frame iframe')?.contentDocument?.querySelector('.wii-grid')`, { label: "the menu on the laptop's table", timeout: 15000 });
ok("the laptop's table shows the Wii Menu", true);
await shot(laptop, "laptop-01-menu");

const tile = await tv.eval(`[...document.querySelectorAll('.wii-tile-title')].findIndex((e) => e.textContent === 'Coup')`);
await phonePoint(phones[0], tv, ".wii-grid > *", tile);
await tv.waitFor(`!!document.querySelector('.mii-select-grid')`, { label: "Mii select" });
for (let i = 0; i < 2; i++) {
  await tv.waitFor(`/Player ${i + 1} /.test(document.body.innerText)`, { label: `player ${i + 1}'s pick` });
  await phonePoint(phones[i], tv, ".mii-select-tile", i);
}
// The laptop picks with its mouse, on its own copy of the table.
await tv.waitFor(`/Player 3 /.test(document.body.innerText)`, { label: "the laptop's turn to pick" });
await laptop.waitFor(`!!document.querySelector('.laptop-frame iframe')?.contentDocument?.querySelector('.mii-select-tile')`, { label: "Mii select on the laptop", timeout: 15000 });
await sleep(800);
const pick = await inTable(laptop, ".mii-select-tile", 2);
await laptopPointAndClick(laptop, pick.x, pick.y);
await shot(laptop, "laptop-02-mii-select");
await tv.waitFor(`!!document.querySelector('.coup-root')`, { label: "the Coup table", timeout: 15000 });
ok("the laptop picked its Mii with the mouse, and Coup started", true);

await laptop.waitFor(`!!document.querySelector('.laptop-side .phone-view')`, { label: "the laptop's own cards" });
await laptop.waitFor(`!!document.querySelector('.laptop-frame iframe')?.contentDocument?.querySelector('.coup-root')`, { label: "the table on the laptop", timeout: 15000 });
await sleep(1500);
const mine = await panel(laptop, ".laptop-side");
ok("the laptop's panel holds its own two influences", mine.cards.length === 2, mine.cards.map((c) => c.text));
const hiddenLeak = () =>
  laptop.eval(`(() => { const d = document.querySelector('.laptop-frame iframe').contentDocument;
    return { faceUp: d.querySelectorAll('.coup-seat .coup-card.is-face').length, lost: d.querySelectorAll('.coup-lost').length, backs: d.querySelectorAll('.coup-seat .coup-card.is-back').length }; })()`);
const start = await hiddenLeak();
ok("the laptop's table shows every influence face down", start.faceUp === start.lost && start.backs === 6, JSON.stringify(start));
ok("no pointer surface over the table once the game has its own screen", await laptop.eval(`!document.querySelector('.laptop-aim')`));
await shot(laptop, "laptop-03-coup");

// Phones get the table and the cheat sheet too, as tabs beside their cards.
{
  const p = phones[0].tab;
  const tabs = await p.eval(`[...document.querySelectorAll('.phone-tab')].map((t) => t.textContent)`);
  ok("a phone has tabs: Your cards, Table, Cheat sheet", JSON.stringify(tabs) === JSON.stringify(["Your cards", "Table", "Cheat sheet"]), JSON.stringify(tabs));
  await p.clickText("^Table$", ".phone-tab");
  await sleep(2500);
  const table = await p.eval(`(() => ({ rows: [...document.querySelectorAll('.phone-tab-table tr')].map((r) => r.innerText.replace(/\\s+/g, ' ')),
    note: document.querySelector('.phone-tab-page .phone-view-note')?.textContent, mirror: !!document.querySelector('.phone-mirror iframe')?.contentDocument?.querySelector('.coup-root') }))()`);
  ok("the Table tab lists every player with coins and face-down influence", table.rows.length === 4 && table.rows.slice(1).every((r) => /🂠/.test(r)), JSON.stringify(table.rows));
  ok("...says what's going on", /turn|Treasury/.test(table.note ?? ""), table.note);
  ok("...and shows the live table itself", table.mirror);
  const mirrorLeak = await p.eval(`(() => { const d = document.querySelector('.phone-mirror iframe').contentDocument; return d.querySelectorAll('.coup-seat .coup-card.is-face').length - d.querySelectorAll('.coup-lost').length; })()`);
  ok("the phone's mini table shows no hidden cards", mirrorLeak === 0, mirrorLeak);
  await shot(p, "phone-01-table-tab");
  await p.clickText("^Cheat sheet$", ".phone-tab");
  await sleep(500);
  const sheet = await p.eval(`[...document.querySelectorAll('.phone-tab-table tr')].map((r) => r.innerText.replace(/\\s+/g, ' '))`);
  ok("the Cheat sheet tab has every character's action and counter", ["Duke", "Assassin", "Captain", "Ambassador", "Contessa"].every((c) => sheet.some((r) => r.startsWith(c))), JSON.stringify(sheet));
  await shot(p, "phone-02-cheat-sheet");
  // Someone's turn: if it's this phone's, its own tab should call for attention.
  const calling = await p.eval(`!!document.querySelector('.phone-tab.is-calling')`);
  const needsMe = /Your turn|Challenge|Allow/.test(await p.eval(`JSON.stringify(document.body.innerText)`)) || calling;
  console.log(`  (phone 1 ${calling ? "is" : "isn't"} being called back to its cards)`);
  await p.clickText("^Your cards$", ".phone-tab");
  await sleep(300);
  ok("back on Your cards: the hand is there", (await p.eval(`document.querySelectorAll('.phone-card').length`)) === 2);
  void needsMe;
  const laptopTabs = await laptop.eval(`[...document.querySelectorAll('.laptop-side .phone-tab')].map((t) => t.textContent)`);
  ok("the laptop skips the Table tab (its table is already on screen)", JSON.stringify(laptopTabs) === JSON.stringify(["Your cards", "Cheat sheet"]), JSON.stringify(laptopTabs));
  // Leave phone 2 reading the table while the game goes on, to see it called back.
  await phones[1].tab.clickText("^Table$", ".phone-tab");
  const opened = Date.now();
  let shown = false;
  try {
    await phones[1].tab.waitFor(`!!document.querySelector('.phone-mirror iframe')?.contentDocument?.querySelector('.coup-root')`, { timeout: 1500, label: "the mini table" });
    shown = true;
  } catch {}
  ok(`a freshly opened Table tab shows the live table at once (${Date.now() - opened} ms)`, shown);
}

// Play the game out, the laptop clicking its own panel.
const players = [
  { tab: phones[0].tab, root: "" },
  { tab: phones[1].tab, root: "" },
  { tab: laptop, root: ".laptop-side" },
];
let leaks = 0;
let laptopMoves = 0;
for (let step = 0; step < 400; step++) {
  const views = await Promise.all(players.map((p) => panel(p.tab, p.root)));
  if (views.some((v) => v && /win/i.test(v.title) && v.buttons.some((b) => /Back to the Wii Menu/.test(b.text)))) break;
  let acted = false;
  // Phone 2 is off reading the table: does its own tab call it back?
  if (views[1] && !views[1].title && (await phones[1].tab.eval(`!!document.querySelector('.phone-tab.is-calling')`))) {
    await shot(phones[1].tab, "phone-03-called-back");
    ok("a phone reading the table is called back when it has to answer", true);
    await phones[1].tab.clickText("^Your cards$", ".phone-tab");
    await sleep(300);
    continue;
  }
  for (let i = 0; i < players.length; i++) {
    const move = decide(views[i]);
    if (!move) continue;
    if (i === 2) {
      laptopMoves++;
      if (laptopMoves === 1) await shot(laptop, "laptop-04-your-turn");
    }
    await clickIn(players[i].tab, players[i].root, move.kind === "card" ? ".phone-card" : ".phone-choice, .phone-action", move.i);
    acted = true;
    await sleep(350);
    break;
  }
  const t = await hiddenLeak();
  if (t.faceUp !== t.lost) leaks++;
  if (!acted) await sleep(300);
}
ok(`the laptop played its own turns from its panel (${laptopMoves} moves)`, laptopMoves > 0);
ok("the laptop's table never showed a hidden card", leaks === 0, leaks);
await laptop.waitFor(`!!document.querySelector('.laptop-frame iframe')?.contentDocument?.querySelector('.coup-final')`, { label: "the winner on the laptop", timeout: 15000 });
ok("the game finished and the laptop's table crowns the winner", true);
await shot(laptop, "laptop-05-game-over");

console.log(`\n${failures === 0 ? "All laptop checks passed." : `${failures} FAILURES`}`);
await closeAllTabs();
process.exit(failures === 0 ? 0 : 1);
