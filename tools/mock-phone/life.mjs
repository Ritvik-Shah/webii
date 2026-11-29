// Lifetimes, played for real: a TV, a /watch mirror and several mock phones.
// Each phone is a player with a plan -- a romantic, a would-be lawyer, a
// criminal, a cop -- who reads nothing but their own phone screen and taps
// through the real menus. Then everyone keeps aging up until the last life
// ends, and the TV reads out how it all went.
//
//   node tools/mock-phone/life.mjs [host] [players=4] [playedYears=25]
//   SHOTS=<dir> node tools/mock-phone/life.mjs ...
import { closeAllTabs, openWindow, sleep } from "./cdp.mjs";
import { MockPhone } from "./phone.mjs";

const HOST = process.argv[2] ?? "http://localhost:4173";
const PLAYERS = Math.max(4, Number(process.argv[3] ?? 4));
const YEARS = Number(process.argv[4] ?? 25);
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
  if (!seen.has(what)) console.log(`  * first: ${what}`);
  seen.add(what);
};

async function bigScreen(url) {
  const tab = await openWindow("about:blank");
  await tab.send("Page.enable");
  await tab.send("Runtime.enable");
  await tab.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await tab.goto(url);
  return tab;
}

function readPhone(phone) {
  return phone.tab.eval(`(() => {
    const v = document.querySelector('.phone-view'); if (!v) return null;
    const t = (sel) => (v.querySelector(sel) || {}).textContent || "";
    return {
      waiting: v.classList.contains('is-waiting'),
      title: t('.phone-view-title'), subtitle: t('.phone-view-subtitle'), note: t('.phone-view-note'),
      stats: Object.fromEntries([...v.querySelectorAll('.phone-pad-stat')].map((s) => [s.querySelector('small').textContent, s.querySelector('strong').textContent])),
      choices: [...v.querySelectorAll('.phone-choice')].map((b) => b.textContent),
      actions: [...v.querySelectorAll('.phone-action')].map((b) => ({ text: b.textContent, disabled: b.disabled })),
    };
  })()`);
}

/** Tap the first enabled choice or action whose text matches. */
async function tap(phone, pattern) {
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern);
  const box = await phone.tab.eval(`(() => {
    const re = new RegExp(${JSON.stringify(re.source)}, ${JSON.stringify(re.flags)});
    const b = [...document.querySelectorAll('.phone-choice, .phone-action')].find((e) => re.test(e.textContent) && !e.disabled);
    if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.textContent };
  })()`);
  if (!box) return null;
  await phone.tab.clickAt(box.x, box.y);
  await sleep(220);
  return box.text;
}

async function home(phone) {
  for (let i = 0; i < 4; i++) {
    const v = await readPhone(phone);
    if (!v || v.actions.some((a) => /^Age up|^✓ Ready/.test(a.text)) || !v.actions.some((a) => /Back/.test(a.text))) return v;
    await tap(phone, /← Back/);
  }
  return readPhone(phone);
}

async function pointAndPress(phone, tv, selector, index) {
  const spot = await tv.eval(
    `(() => { const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: ((r.left + r.width / 2) / innerWidth) * 100, y: ((r.top + r.height / 2) / innerHeight) * 100 }; })()`,
  );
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

const tvYear = (tv) => tv.eval(`Number(document.querySelector('.life-year')?.textContent)`);
const tvLog = (tab) => tab.eval(`[...document.querySelectorAll('.life-log li')].map((e) => e.textContent)`);
const tvCards = (tab) =>
  tab.eval(`[...document.querySelectorAll('.life-card')].map((c) => ({ name: c.querySelector('h2').childNodes[0].textContent.trim(), age: c.querySelector('.life-age').textContent, status: c.querySelector('.life-status').textContent, money: c.querySelector('.life-money span').textContent, ready: c.classList.contains('is-ready') }))`);

// ---------------------------------------------------------------------------

console.log(`\n== ${PLAYERS} phones, a TV and a watch screen (${HOST})`);
await closeAllTabs();
const tv = await bigScreen(`${HOST}/`);
const roomCode = await tv.waitFor(
  `(() => { const el = document.querySelector('.pairing-code'); return el && el.textContent.trim().length === 4 ? el.textContent.trim() : null; })()`,
  { label: "a room code", timeout: 30000 },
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
  await phone.tab.eval(`(() => { const send = WebSocket.prototype.send; window.__send = send;
    WebSocket.prototype.send = function (data) { window.__ws = this;
      try { const t = JSON.parse(data).type; if (t === "motion" || t === "pointer") return; } catch {}
      return send.call(this, data); }; return true; })()`);
  phones.push(phone);
  await sleep(1200);
}
const watch = await bigScreen(`${HOST}/watch/${roomCode}`);
await sleep(800);
await tv.waitFor(`document.querySelectorAll('.pairing-seat.is-joined').length >= ${PLAYERS}`, { label: "every phone seated", timeout: 45000 });
ok(`all ${PLAYERS} phones took a seat`, true);
await tv.bringToFront();
await phones[0].press("a");
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "the Wii Menu" });
await tv.bringToFront();
await shot(tv, "01-menu");
const tile = await tv.eval(`[...document.querySelectorAll('.wii-tile-title')].findIndex((e) => e.textContent === 'Lifetimes')`);
ok("Lifetimes has a channel tile", tile >= 0, tile);
await pointAndPress(phones[0], tv, ".wii-grid > *", tile);
await tv.waitFor(`!!document.querySelector('.mii-select-grid')`, { label: "Mii select" });
for (let i = 0; i < PLAYERS; i += 1) {
  await tv.waitFor(`/Player ${i + 1} /.test(document.body.innerText)`, { label: `player ${i + 1}'s pick` });
  const tiles = await tv.eval(`document.querySelectorAll('.mii-select-tile').length`);
  await pointAndPress(phones[i], tv, ".mii-select-tile", i % tiles);
}
await tv.waitFor(`!!document.querySelector('.life-overlay')`, { label: "the Lifetimes intro" });
ok("the intro is up on the TV", true);
await sleep(1000);

// --- setup ---
const names = (await tvCards(tv)).map((c) => c.name);
console.log(`  players: ${names.join(", ")}`);
const v0 = await readPhone(phones[0]);
ok("player 1 can choose the starting age and begin", v0.choices.some((c) => /Start from birth/.test(c)) && v0.actions.some((a) => /Begin/.test(a.text)));
await shot(tv, "02-tv-intro");
await shot(phones[0].tab, "03-phone-host-setup");
await tap(phones[0], /^Begin our lives/);
await tv.waitFor(`!document.querySelector('.life-overlay')`, { label: "the lives to begin" });
ok("lives begin: everyone 18 in 2026", (await tvYear(tv)) === 2026 && (await tvCards(tv)).every((c) => c.age === "18"));
await watch.waitFor(`!!document.querySelector('.life-card')`, { label: "the mirror's cards" });
ok("the watch screen shows every life", (await watch.eval(`document.querySelectorAll('.life-card').length`)) === PLAYERS);
const home0 = await readPhone(phones[0]);
ok("each phone's home has the menus and an Age up button", home0.choices.some((c) => /People/.test(c)) && home0.actions.some((a) => /^Age up/.test(a.text)));
ok("...and stats at a glance", "Health" in home0.stats && "Money" in home0.stats && "Energy" in home0.stats, JSON.stringify(home0.stats));
await shot(phones[0].tab, "04-phone-home");

// --- majority rules ---
{
  const y = await tvYear(tv);
  await tap(phones[0], /^Age up/);
  const need = Math.floor(PLAYERS / 2) + 1;
  for (let i = 1; i < need - 1; i++) await tap(phones[i], /^Age up/);
  await sleep(600);
  ok(`${need - 1} of ${PLAYERS} ready: the year waits`, (await tvYear(tv)) === y);
  await shot(tv, "05-tv-waiting-on-ready");
  const p0 = await readPhone(phones[0]);
  ok("a ready phone shows it and can take it back", p0.actions.some((a) => /^✓ Ready/.test(a.text)));
  await tap(phones[need - 1], /^Age up/);
  await tv.waitFor(`Number(document.querySelector('.life-year')?.textContent) === ${y + 1}`, { label: "the year to turn" });
  ok(`a majority (${need}) ready: the year turns`, true);
  ok("everyone aged", (await tvCards(tv)).every((c) => c.age === "19"));
  await sleep(500);
  ok("the mirror turned the year too", (await watch.eval(`Number(document.querySelector('.life-year')?.textContent)`)) === y + 1);
}

// --- the players ---
const [ROMEO, LAWYER, CROOK, COP] = [0, 1, 2, 3];
const roles = { [ROMEO]: "romantic", [LAWYER]: "lawyer", [CROOK]: "criminal", [COP]: "cop" };
console.log(`  ${names[ROMEO]} is the romantic, ${names[LAWYER]} wants to be a lawyer, ${names[CROOK]} is the crook, ${names[COP]} wants to be a cop`);

/** Open a person's menu group from home. */
async function toPerson(phone, target, group) {
  await home(phone);
  if (!(await tap(phone, /^👥 People/))) return false;
  if (!(await tap(phone, new RegExp(`^${names[target]} ·`)))) return false;
  if (!(await tap(phone, group))) return false;
  return true;
}

async function interact(phone, target, group, what) {
  if (!(await toPerson(phone, target, group))) return null;
  const did = await tap(phone, what);
  await home(phone);
  return did;
}

async function inMenu(phone, menu, what) {
  await home(phone);
  if (!(await tap(phone, menu))) return null;
  const did = await tap(phone, what);
  await home(phone);
  return did;
}

/** Answer events and invites. Most invites get a yes. */
async function answerAll(i) {
  const phone = phones[i];
  for (let guard = 0; guard < 8; guard++) {
    const v = await readPhone(phone);
    if (!v) return;
    const isEvent = v.choices.length > 0 && !v.actions.length;
    if (isEvent) {
      if (!taken.has("08-phone-life-event")) await shot(phone.tab, "08-phone-life-event");
      note(`event "${v.title}"`);
      // Judges have a docket to clear.
      if (/^Your court/.test(v.title)) {
        const verdict = roles[i] === "lawyer" ? 1 : 0;
        await shot(phone.tab, "14-phone-judge");
        await tap(phone, verdict ? /^Not guilty/ : /^Guilty/);
        note(`judge ruled ${verdict ? "not guilty" : "guilty"}`);
        continue;
      }
      if (/Press charges/.test(v.title)) {
        await tap(phone, /^Press charges/);
        note("pressed charges");
        continue;
      }
      const pickIdx = Math.floor(Math.random() * v.choices.length);
      await tap(phone, new RegExp(`^${v.choices[pickIdx].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
      continue;
    }
    const invite = v.choices.find((c) => c.startsWith("✉️"));
    if (!invite) return;
    await tap(phone, /^✉️/);
    const inv = await readPhone(phone);
    note(`invite: ${inv.title}`);
    if (/asking you out|proposing|wedding/.test(inv.title)) await shot(phone.tab, "09-phone-invite-romance");
    else await shot(phone.tab, "07-phone-invite");
    const no = /bets you/.test(inv.title) ? Math.random() < 0.3 : Math.random() < 0.1;
    await tap(phone, no ? /^No thanks/ : /^Yes!/);
  }
}

async function spend(i, year) {
  const phone = phones[i];
  const v = await home(phone);
  if (!v || !v.actions.some((a) => /^Age up|^✓ Ready/.test(a.text))) return;
  const role = roles[i] ?? "anyone";
  const locked = v.choices.some((c) => /^🔒/.test(c));
  const energy = () => readPhone(phone).then((x) => Number((x?.stats.Energy ?? "0/4").split("/")[0]));
  const money = () => readPhone(phone).then((x) => Number((x?.stats.Money ?? "$0").replace(/[$,]/g, "")));

  if (locked) {
    note(`${role} in custody`);
    await shot(phone.tab, "12-phone-in-jail");
    // A fellow inmate? Break out together. Else maybe go alone.
    const mates = (await tvCards(tv)).map((c, k) => ({ ...c, k })).filter((c) => c.k !== i && /jail|prison/i.test(c.status));
    if (mates.length && (await interact(phone, mates[0].k, /Crime together/, /^Break out together/))) note("asked to break out together");
    else if (Math.random() < 0.3) await inMenu(phone, /^🔒/, /^Try to escape alone/);
    else await inMenu(phone, /^🔒/, /^Post your own bail/);
    await inMenu(phone, /Things to do inside/, /^Hit the gym/);
    return;
  }

  // Bail out anyone we like, if we can.
  const cards = await tvCards(tv);
  for (const [k, c] of cards.entries()) {
    if (k === i || !/awaiting trial/.test(c.status)) continue;
    if (await interact(phone, k, /job's powers & bail/, /^Post bail/)) {
      note(`${names[i]} posted bail for ${names[k]}`);
      await shot(tv, "13-tv-bailed-out");
    }
  }

  if (role === "romantic") {
    const r = await toPerson(phone, LAWYER, /Romance/);
    await home(phone);
    const did =
      (await interact(phone, LAWYER, /Romance/, /^Get married/)) ||
      (await interact(phone, LAWYER, /Romance/, /^Propose/)) ||
      (await interact(phone, LAWYER, /Romance/, /^Ask them out/)) ||
      (await interact(phone, LAWYER, /Romance/, /^Try for a baby/));
    if (did) note(`romance: ${did.replace(/ ✉️$/, "")}`);
    if (!r && year === 0) await interact(phone, LAWYER, /Talk/, /^Try to be friends/);
    if (year < 4) await interact(phone, LAWYER, /Talk/, /^Try to be friends/);
    await interact(phone, LAWYER, /together/, /^Invite: Hit the gym/);
    await inMenu(phone, /^💼/, /^Apply: Personal Trainer|^Apply: Cashier|^Apply: Fry Cook/);
    await inMenu(phone, /^💼/, /^Work hard/);
    if ((await money()) > 2000 && Math.random() < 0.4) await interact(phone, COP, /Talk/, /^Bet \$1,000/);
  } else if (role === "lawyer") {
    await inMenu(phone, /^🎓/, /^Law school|^University/);
    await inMenu(phone, /^🎓/, /^Study hard/);
    // Law school wants Smarts 45: hit the books.
    await inMenu(phone, /^🎯/, /^Read at the library/);
    await inMenu(phone, /^🎯/, /^Read at the library/);
    // Hold a café job through school, then go for law and stay there.
    if (!(await inMenu(phone, /^💼/, /^Apply: Associate/)) && /Find a job/.test((await home(phone)).choices.join("|"))) await inMenu(phone, /^💼/, /^Apply: Barista/);
    // Lawyers take cases.
    for (const [k, c] of cards.entries()) {
      if (k !== i && /awaiting trial|bail/.test(c.status)) {
        const defendFirst = year % 2 === 0;
        const d = defendFirst
          ? (await interact(phone, k, /job's powers/, /^Offer to defend them/)) || (await interact(phone, k, /job's powers/, /^Prosecute them/))
          : (await interact(phone, k, /job's powers/, /^Prosecute them/)) || (await interact(phone, k, /job's powers/, /^Offer to defend them/));
        if (d) {
          note(`lawyer: ${d}`);
          await shot(phone.tab, "15-phone-lawyer");
        }
      }
      if (k !== i && /prison/.test(c.status) && (await interact(phone, k, /job's powers/, /^File an appeal/))) note("lawyer filed an appeal");
    }
    await inMenu(phone, /^💼/, /^Work hard/);
  } else if (role === "criminal") {
    if (Math.random() < 0.5 && (await interact(phone, ROMEO, /Crime together/, /^Crime together: (Burgle|Steal)/))) note("asked for a heist together");
    const did = await inMenu(phone, /^🦹 Crime/, Math.random() < 0.5 ? /^Shoplift/ : /^(Pickpocket|Burgle a house)/);
    if (did) note(`crime: ${did.split(" ·")[0]}`);
    if (Math.random() < 0.3) {
      await interact(phone, COP, /Talk/, /^Pick a fight/);
      note("picked a fight");
    }
    await inMenu(phone, /^🎯/, /^Martial arts/);
  } else if (role === "cop") {
    await inMenu(phone, /^🎓/, /^Police academy/);
    await inMenu(phone, /^🎯/, /^Hit the gym/);
    await inMenu(phone, /^💼/, /^Apply: Officer/);
    for (const [k, c] of cards.entries()) {
      if (k === i) continue;
      const wanted = await tv.eval(`[...document.querySelectorAll('.life-card')][${k}].innerText.includes('Wanted')`);
      if (wanted && (await interact(phone, k, /job's powers/, /^Arrest them/))) {
        note(`officer ${names[i]} went after ${names[k]}`);
        await shot(phone.tab, "16-phone-cop-arrest");
      }
    }
    await inMenu(phone, /^💼/, /^Work hard/);
  } else {
    await inMenu(phone, /^🎯/, /^Go for a walk|^Read/);
    await interact(phone, (i + 1) % PLAYERS, /together/, /^Invite: Meditate/);
  }
  // Use up what's left.
  for (let k = 0; k < 4 && (await energy()) > 0; k++) {
    if (!(await inMenu(phone, /^🎯/, /^(Hit the gym|Read at the library|Meditate|Go for a walk)/))) break;
  }
}

console.log(`\n== ${YEARS} years of living`);
let lastYear = await tvYear(tv);
for (let y = 0; y < YEARS; y++) {
  for (let i = 0; i < PLAYERS; i++) await answerAll(i);
  for (let i = 0; i < PLAYERS; i++) {
    await spend(i, y);
    await answerAll((i + 1) % PLAYERS);
  }
  for (let i = 0; i < PLAYERS; i++) await answerAll(i);
  // People act at the same time on real phones; here they take turns, so the
  // lawyer gets a second look once the cop has made their arrests.
  for (const [k, c] of (await tvCards(tv)).entries()) {
    if (k === LAWYER || !/awaiting trial|on bail/.test(c.status)) continue;
    const phone = phones[LAWYER];
    const d = y % 2 === 0
      ? (await interact(phone, k, /job's powers/, /^Offer to defend them/)) || (await interact(phone, k, /job's powers/, /^Prosecute them/))
      : (await interact(phone, k, /job's powers/, /^Prosecute them/)) || (await interact(phone, k, /job's powers/, /^Offer to defend them/));
    if (d) {
      note(`lawyer: ${d.replace(/ ✉️$/, "")}`);
      await shot(phone.tab, "15-phone-lawyer");
      await answerAll(k);
      await shot(tv, "15-tv-lawyer-on-the-case");
    }
  }
  for (let i = 0; i < PLAYERS; i++) await answerAll(i);
  if (y === 1) {
    await shot(phones[ROMEO].tab, "06-phone-person-menu-before");
    await toPerson(phones[ROMEO], LAWYER, /Romance/);
    await shot(phones[ROMEO].tab, "06-phone-person-romance");
    await home(phones[ROMEO]);
    await tap(phones[ROMEO], /^👥 People/);
    await tap(phones[ROMEO], new RegExp(`^${names[LAWYER]} ·`));
    await shot(phones[ROMEO].tab, "06-phone-person-menu");
    await home(phones[ROMEO]);
    await home(phones[CROOK]);
    await tap(phones[CROOK], /^🦹 Crime/);
    await shot(phones[CROOK].tab, "10-phone-crime-menu");
    await home(phones[CROOK]);
  }
  const cards = await tvCards(tv);
  if (cards.some((c) => /awaiting trial/.test(c.status))) await shot(tv, "11-tv-someone-in-jail");
  if (cards.some((c) => /prison/.test(c.status))) await shot(watch, "17-watch-someone-in-prison");
  if (y === 6) {
    await shot(tv, "18-tv-mid-life");
    await shot(watch, "19-watch-mid-life");
  }
  // Everyone readies up.
  for (let i = 0; i < PLAYERS; i++) {
    await home(phones[i]);
    await tap(phones[i], /^Age up/);
  }
  try {
    await tv.waitFor(`Number(document.querySelector('.life-year')?.textContent) > ${lastYear}`, { label: "the year to turn", timeout: 8000 });
  } catch {
    ok(`year ${lastYear} turned`, false, JSON.stringify(await Promise.all(phones.map((p) => readPhone(p).then((v) => v?.title)))));
    break;
  }
  lastYear = await tvYear(tv);
  const log = await tvLog(tv);
  console.log(`  ${lastYear}: ${log.slice(1, 4).filter((l) => !l.startsWith("──")).join(" | ").slice(0, 200)}`);
}

// --- what the world looks like now ---
const after = await tvCards(tv);
console.log(after.map((c) => `  ${c.name} ${c.age}: ${c.status} · ${c.money}`).join("\n"));
const mirrorCards = await watch.eval(`[...document.querySelectorAll('.life-card')].map((c) => c.querySelector('.life-status').textContent)`);
ok("the mirror shows the same lives as the TV", JSON.stringify(mirrorCards) === JSON.stringify(after.map((c) => c.status)), JSON.stringify(mirrorCards));
const fullLog = await tvLog(tv);
const bonds = await tv.eval(`[...document.querySelectorAll('.life-bonds li')].map((e) => e.textContent)`);
console.log(`  bonds: ${bonds.join(" | ")}`);
ok("players became friends with each other", seen.has("invite: " + names[ROMEO] + " wants to be friends") || bonds.length > 0 || [...seen].some((s) => /friends/.test(s)));
ok("romance happened between players", [...seen].some((s) => /^romance:|asking you out/.test(s)), [...seen].filter((s) => /romance|invite/.test(s)));
ok("crimes were committed", [...seen].some((s) => /^crime:/.test(s)));
ok("joint invites were sent and answered", [...seen].some((s) => /invites you|wants to hang out|wants to be friends|bets you|pull a job/.test(s)));
console.log(`  things that happened: ${[...seen].join("; ")}`);

// --- to the end of everyone's days ---
console.log("\n== aging everyone to the end");
for (let guard = 0; guard < 120; guard++) {
  if (await tv.eval(`!!document.querySelector('.life-final')`)) break;
  for (let i = 0; i < PLAYERS; i++) {
    const v = await readPhone(phones[i]);
    if (!v) continue;
    if (v.choices.length && !v.actions.length) {
      await tap(phones[i], /./);
      continue;
    }
    if (v.actions.some((a) => /^Age up/.test(a.text))) await tap(phones[i], /^Age up/);
    else if (v.actions.some((a) => /Back/.test(a.text))) await home(phones[i]);
  }
  await sleep(150);
  if (guard % 10 === 0) {
    const c = await tvCards(tv);
    console.log(`  ${await tvYear(tv)}: ${c.map((x) => `${x.name} ${x.age}`).join(", ")}`);
    if (c.some((x) => /^Died/.test(x.status))) await shot(tv, "20-tv-a-life-ends");
    const dead = c.findIndex((x) => /^Died/.test(x.status));
    if (dead >= 0) await shot(phones[dead].tab, "21-phone-rest-in-peace");
  }
}
await tv.waitFor(`!!document.querySelector('.life-final')`, { label: "the final ranking", timeout: 30000 });
ok("every life ended and the TV ranks them", true);
const ranking = await tv.eval(`[...document.querySelectorAll('.life-ranking li')].map((e) => e.innerText.replace(/\\n/g, ' '))`);
console.log(ranking.map((r) => `  ${r}`).join("\n"));
await sleep(2500);
const mRank = await watch.eval(`[...document.querySelectorAll('.life-ranking li')].map((e) => e.innerText.replace(/\\n/g, ' '))`);
ok("the mirror shows the same ranking", JSON.stringify(mRank) === JSON.stringify(ranking));
await shot(tv, "22-tv-final-ranking");
await shot(watch, "23-watch-final-ranking");
const finals = await Promise.all(phones.map(readPhone));
ok("every phone shows its own life score", finals.every((v) => /Life score/.test(v.note)), finals.map((v) => v?.note?.slice(0, 30)));
await shot(phones[0].tab, "24-phone-final");

await tap(phones[1], /^Back to the Wii Menu/);
await tv.waitFor(`!!document.querySelector('.wii-grid')`, { label: "back at the Wii Menu" });
ok("Back on a phone returns everyone to the Wii Menu", true);

console.log(`\n${failures === 0 ? "All Lifetimes checks passed." : `${failures} FAILURES`}`);
await sleep(300);
await closeAllTabs();
process.exit(failures === 0 ? 0 : 1);
