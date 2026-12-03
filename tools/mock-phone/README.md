# Mock phone

A phone that is a real phone.

Every game here had been driven through harnesses that call the components
directly, which proves the rules and proves nothing about the thing you
actually hold. This drives two headless Chrome pages instead — a TV at `/`
and a controller at `/play/<code>` under mobile emulation — and touches
neither one's internals:

- **Buttons are real clicks** on the on-screen Wii Remote.
- **The IR pointer is real motion.** The controller listens for
  `deviceorientation`, so the harness overrides the device's orientation over
  CDP and lets the app's own maths turn a wrist into a cursor.
- **Phone menus are read from the DOM** and tapped by their visible text.

So a pass means the whole chain works: wrist → `deviceorientation` → pointer
message → room → host cursor → selection → phone view → tap → game state → TV.

## Running it

Start a Chrome with a debugging port. Background throttling has to be off, or
the phone's 30 Hz motion stream and the host's clock both get slowed to a
crawl the moment a tab loses focus:

```sh
chrome --headless=new --disable-gpu --remote-debugging-port=9222 \
  --disable-background-timer-throttling \
  --disable-backgrounding-occluded-windows \
  --disable-renderer-backgrounding \
  --user-data-dir=/tmp/mock-phone about:blank
```

Then point a harness at a deployment:

```sh
node tools/mock-phone/island.mjs  https://webii.ritvikshah.workers.dev
node tools/mock-phone/fishing.mjs https://webii.ritvikshah.workers.dev
SHOTS=1 node tools/mock-phone/fishing.mjs   # also writes screenshots
```

`coup.mjs` seats several phones and a `/watch` screen and plays whole games
of Coup, each phone deciding from nothing but its own screen:

```sh
node tools/mock-phone/coup.mjs http://localhost:4173 4 2   # 4 players, 2 games
```

`cops.mjs` plays Cops & Robbers: every phone is steered by a bot that
sees only what a player would (the city, from the `/watch` mirror's own
snapshots), moving with the stick and tapping its pad buttons. It also drags
the real thumbstick, and times how long a stick push takes to show up on
the mirror:

```sh
node tools/mock-phone/cops.mjs http://localhost:4173 6 2 5   # 6 players, 2 rounds, 5 minutes
```

`life.mjs` plays Lifetimes with players who each have a plan (a romantic,
a would-be lawyer, a criminal, a cop), reading only their own phone and
tapping through its menus; then everyone ages up to the end:

```sh
node tools/mock-phone/life.mjs http://localhost:4173 5 30   # 5 players, 30 played years
```

`rally.mjs` plays Star Rally: rolling, the fork, the shop, items, buying
stars, and every minigame, each player acting on their phone and on what
the TV shows (it watches Light Show's flashes and counts Star Count's stars):

```sh
node tools/mock-phone/rally.mjs http://localhost:4173 4 10   # 4 players, 10 turns
```

Against the local runtime, use `npm run build && npx vite preview` rather
than `npm run dev`: several phones each streaming pointer + motion at 30 Hz
back the dev room up until a button press takes seconds. For the same
reason the harness drops the phones' motion stream (Coup never reads it)
and sends the pointer for Mii Select straight down each phone's socket.

`phone.mjs` is the phone itself, shared by all of them. `island.mjs` covers a
menu-and-taps channel; `fishing.mjs` covers a motion one, and plays a fish
all the way from the cast to the net.

It defaults to `http://localhost:5173`. Production is the better target: the
local dev runtime wedges after a few runs of opening and dropping websockets,
and it is where the room bugs actually show up.

## Things worth knowing before writing another one

- **Calibrate, and check the calibration.** The pointer takes its centre from
  the first orientation reading it ever hears, and an override that fires
  before the motion listener attaches is simply missed. `calibrate()` wiggles
  until the phone is definitely listening, presses the remote's own Recenter,
  then verifies against the TV that pointing somewhere lands there.
- **Nudge before every aim.** A CDP override only emits on change; a real
  phone emits continuously. If the motion stream re-attaches its listener in
  between, it holds no reading and the pointer freezes wherever it was.
- **Scroll before clicking.** A long phone menu scrolls, and an element above
  the fold reports a negative `y`, so the click lands outside the page and is
  dropped in silence.
- **Close every tab when you finish.** A TV left running keeps its clock
  ticking and keeps saving its state over the fresh one the next run just
  cleared.
- **The TV and the phone need separate windows.** Two pages in one window
  are two tabs, and a background tab's `requestAnimationFrame` is
  suspended -- so a canvas game in one never ticks at all, while the phone
  still has to be streaming motion into it. `openWindow` rather than
  `openTab`.
- **Hold a fake flick, don't pulse it.** Acceleration cannot be overridden
  over CDP, so a `devicemotion` event is dispatched into the page. The
  controller samples on its own timer, and a single spike dispatched
  between two samples is a flick nobody sees. Hold the peak for a few
  hundred milliseconds.
- **"Settling" after a flick means 9.81, not 0.** The games measure how far
  a reading is *from* gravity. A phone at rest reads 9.81 and therefore
  zero movement; settling to 0 reads as another 9.8 of throw, which leaves
  the flick detector permanently un-armed after the first cast.
