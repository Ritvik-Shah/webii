# Webii

An original homage to the Wii Menu: a console-style home screen on a big display,
with your phone acting as the Wiimote (motion + pointer). Not Dolphin emulation
or a real Wiimote driver — a from-scratch web app using the phone's built-in
motion sensors.

Live: https://webii.ritvikshah.workers.dev

## How it works

- **Screen** (open on a laptop/TV/tablet browser): shows a room code + QR code,
  then a 4x3 Wii Menu-style channel grid once a phone joins.
- **Controller** (open on a phone, or scan the QR): after a tap-to-enable motion
  permission prompt, tilts move a cursor on the screen and an on-screen A/B/HOME
  button pad sends input.
- **Backend**: a single Cloudflare Worker with a `GameRoom` Durable Object per
  room code, using the WebSocket Hibernation API to relay JSON messages between
  the screen and controller with low latency and no server to manage.

```
Phone (Controller)                     Laptop/TV (Screen)
  motion + touch UI                      Wii Menu shell + games
        |  WebSocket                            |  WebSocket
        +--------------> Durable Object <--------+
                         "GameRoom" (per room code)
```

## Status

Phases 0-3 of the build plan are done: scaffold + deploy, pairing/relay
plumbing, the phone controller (motion permission, tilt-to-point, touch
buttons), and the Wii Menu home screen shell (hover-wobble, chimes, launch
animation).

**Up to four phones can share a room.** The lobby shows a seat per player
that fills in as people join, each phone is assigned a player number it
keeps across reconnects, and every message it sends is stamped with that
number by the room so the screen always knows who did what.

**Spectator screens.** Open `/watch/<room code>` on any device for a
read-only mirror of the main screen. Rooms were never network-scoped, so a
phone could always join from anywhere -- what was missing was something for
a remote player to look at. Useful in person too: a second TV can mirror the
game without running it. The host stays authoritative and publishes a
snapshot ~30x a second (skipped entirely when nobody is watching);
spectators only draw, never simulate, so they can't drift out of step.
Bowling and the Tanks! deathmatch mirror fully; other views show a status
card.

Playable channels: **Bowling**, Shooting Range, Tanks!, Charge!, the Mii
Channel (full creator + plaza), the NES Channel and the DS Channel. The
remaining tiles are still "Coming soon" placeholders.

How the games handle multiple players:

- **Bowling** — a scorecard each, one shared frame counter, the lane passing
  along after every completed frame. Whoever is up bowls with their own Mii
  and a ball in their colour; everyone waiting stands on the neighbouring
  lanes.
- **Shooting Range** and **Charge!** — take turns. Each player plays a full
  round, then the scores are ranked. Charge!'s turn passes when that
  player's clock runs out.
- **Tanks!** — solo is the level-clearing campaign it always was; with two
  or more players it becomes a free-for-all deathmatch where everyone drives
  at once and the most kills in 90 seconds wins.
- **Coup** — the bluffing card game, 2-10 players. The TV is the table:
  the treasury, the court deck, every face-up (lost) influence, a reference
  sheet of each character's action and counteraction, and the table talk.
  Each phone holds that player's influences and coins, and lights up with
  Challenge / Block / Allow whenever they're allowed to call someone out.
  A response window closes after 20 seconds of silence, which counts as
  allowing it. `/watch` mirrors the table but never a hand. Rules live in
  `src/screen/games/coup/rules.ts` and are tested by
  `node tools/coup-rules-test.mts`; `tools/mock-phone/coup.mjs` plays full
  games with real phone pages.
- **Cops & Robbers** — a top-down open city, 2-10 players, everyone moving at
  once. Roughly one cop per three robbers (1 cop up to 5 players, 2 for 6-9,
  3 for 10). Each phone becomes a game pad: a thumbstick plus face buttons,
  and the player's role, cash, gear and upgrades.
  - **Robbers** win by keeping at least one of the crew free until the clock
    runs out (3, 5, 10 or 15 minutes, chosen by player 1; 15 is the default).
    They rob stores and the bank by holding still at the door, pickpocket
    pedestrians, buy Sneakers / Smoke Bombs / Disguises at Hideout Supply,
    stash cash at the Hideout (carried cash slows you down and is seized on
    arrest), hop fences cops have to go round, Dash, and break their crew out
    at the jail door.
  - **Cops** win the moment every robber is in jail at once. They cuff a
    robber by tapping Cuff right beside them, stop any robbery or jailbreak
    they reach (even if the robber gets away), and every few crimes stopped
    upgrades their weapon: Taser (slows), Net Gun, Stun Cannon (both hold a
    robber still for a moment). Donut Shop: sugar rush.
  - Jail isn't forever: 45 seconds, plus 10 per wanted star.

  The rules are a plain simulation in `src/screen/games/cops/sim.ts`, tested
  by `node tools/cops-sim-test.mts`, which also plays whole bot rounds at
  every table size and prints a balance report. `tools/mock-phone/cops.mjs`
  plays real rounds through real phone pages and a `/watch` mirror, and
  measures thumb-to-mirror latency.

- **Lifetimes** — an original life sim for 2-10 players, lived side by side a
  year at a time (from birth, or from 18). The TV shows everyone's card
  (age, job, stats, money, badges) and the town's news; each phone holds
  that player's menus: activities, jobs, school, crime, the shop, and every
  other player.
  - **Years** turn when a majority of the living tap Ready. Everyone gets a
    few actions a year; unanswered invites lapse and unanswered events take
    their safe option.
  - **Doing things together** is a request the other player accepts or turns
    down on their own phone: be friends, hang out, gym / martial arts /
    meditate / walk / study / volunteer / club / vacation together, a $1,000
    coin flip, a heist, buying or giving your things, dating, proposing,
    marrying, starting a family. Some things just happen: compliments,
    insults, gifts, and fights (the victim may press charges).
  - **Crime and the law:** get caught and you're held until the year's end;
    anyone can post bail; inmates can break out alone or together. Trials
    happen when the year turns.
  - **Jobs with powers:** police arrest anyone who's wanted, lawyers defend
    or prosecute (and a lawyer promoted to Judge decides trials on their
    phone), doctors treat, trainers train, teachers tutor.
  - When everyone has died, the TV ranks the lives by happiness, wealth,
    years lived, friends and family, karma and achievements.

  The rules are pure (`src/screen/games/life/rules.ts`) and tested by
  `node tools/life-rules-test.mts`: scripted scenarios for each interaction,
  then hundreds of random multiplayer lives with invariants checked after
  every action. `tools/mock-phone/life.mjs` plays real games through real
  phone pages and a `/watch` mirror.

- **Star Rally** — an original party board game for 2-8 players. Roll a die
  (1-10) on your phone and walk the board: blue +3 coins, red −3, ? a
  surprise, 🛒 a shop, 🍀 a freebie, and a fork where you choose the long
  safe road or the short risky cut. Walk past the ⭐ with 20 coins to buy it,
  then it moves. Items: Double Die, Pick Die, Coin Grabber, Warp.
  - **A minigame after every round,** played on the phones: Tap Sprint, Quick
    Draw, Light Show, Hot Potato, Coin Shower (thumbstick), Star Count, and Tug
    of War. The colours people landed on can split them into 2-vs-2 or
    1-vs-the-rest (team scores are per person, so one against three is fair);
    otherwise it's everyone for themselves. Minigames pay the most coins.
  - **The Final Frenzy:** the last few turns double blue and red spaces, and
    whoever is last gets a 10-coin comeback boost.
  - **Bonus stars at the end,** announced from the start and all earned:
    most minigame coins, most coins held at once, most ? spaces.
  - 5, 10 or 15 turns. `/watch` shows the board and every minigame.

  The rules are pure (`src/screen/games/rally/board.ts`,
  `minigames.ts`) and tested by `node tools/rally-test.mts`;
  `tools/mock-phone/rally.mjs` plays whole games on mock phones, including
  every phone dropping its connection at once.

  If every phone disconnects at the same moment, the TV now holds the game
  for 20 seconds ("Waiting for the phones to reconnect…") instead of
  dropping straight back to the lobby.

### Playing from a laptop

Anyone can join by opening `/play/<code>` instead of scanning the QR code.
On a laptop (a wide screen with a mouse) the controller becomes **laptop
mode**: the live table on the left (the room's `/watch` mirror, so only
what everyone may see) and that player's own controller on the right. In
menus and Mii Select the mouse over the table is the pointer: click is A,
right-click is B. `?laptop=0` / `?laptop=1` force it off or on, and a "Phone
layout" button switches back.

Games can also give the phone screen extra **tabs** of public information.
Coup's phones have *Your cards*, *Table* (who has how many coins and
influences, what's been lost, what's happening, plus a live mini table) and
*Cheat sheet* (every character's action and counteraction). The *Your
cards* tab flashes when you need to answer while you're reading another.
`tools/mock-phone/laptop.mjs` plays Coup with two phones and a laptop.

### Keeping it snappy across devices

Everything goes through one room, so the less each device sends, the less
everyone waits:

- A phone showing a game's own screen (cards, buttons, a game pad) stops
  streaming motion and pointer, which is otherwise about 60 messages a second
  per phone. Mii Island's host is the exception (`pointer: true` on the view).
- The game pad's stick sends only when it moves, at most 30 times a second,
  and a release goes out at once.
- Cops & Robbers sends `/watch` the full state 4 times a second and, in
  between, 30 position frames a second of flat number arrays (~0.5 KB with
  ten players). The mirror draws a hair behind live and interpolates, so it
  glides instead of stepping.
- The host steps the game on a fixed 60 Hz timer, so a TV tab that isn't
  being painted doesn't stall the game for everyone else.

Bowling is a real 3D scene (three.js): a regulation-dimension lane with
gutters, pin deck, pit, masking units and neighbouring lanes, Miis rebuilt
as 3D characters, ball/pin physics, camera cuts that follow the ball and cut
to the deck on impact, and a full ten-frame scorecard. It's the only channel
that pulls in three.js, so it's lazy-loaded and the rest of the app stays as
light as it was before.

## Local development

```sh
npm install
npm run dev       # single dev server for both the Worker and the React app
```

Open the printed local URL on a laptop for the screen, and on a phone on the
same network (or via a tunnel) for the controller — motion sensors require a
real device, they don't work in desktop dev tools' device emulation.

## Deploy

```sh
npm run build
npx wrangler deploy
```

Requires a Cloudflare account (`npx wrangler login` first if you haven't).
