// Coup, kept pure: no React, no room, no timers. Every input from a phone is
// one call to `act(state, seat, id)`, which returns the next state (or the
// same object if the input was not legal right now). That is what makes the
// rules testable by just calling them, and keeps the host component down to
// "render this, forward that".
//
// The rules followed are the published base game:
//  - 15-card court deck, three each of five characters; two dealt face down
//    to each player, two coins each, the rest of the 50 in the treasury.
//  - On your turn take exactly one action. Income, Foreign Aid and Coup are
//    general actions; Tax, Assassinate, Steal and Exchange are character
//    actions and anyone may challenge the claim.
//  - Foreign Aid can be blocked by anyone claiming the Duke. Assassination
//    can be blocked by its target claiming the Contessa; stealing by its
//    target claiming the Captain or the Ambassador. Blocks can be
//    challenged too.
//  - A challenged player who holds the card reveals it, shuffles it back
//    into the deck and draws a replacement, and the challenger loses an
//    influence. One who doesn't loses an influence and the action fails
//    (and coins paid for it come back).
//  - You must Coup with 10 or more coins. Lose both influences and you are
//    out; last player with an influence wins.
//  - Two players: the starting player begins with one coin, not two.
//
// For seven or more players the base deck is too thin, so the deck grows to
// four (7-8 players) or five (9-10) of each character -- the same scaling the
// Reformation expansion uses for big tables.

export type Character = "duke" | "assassin" | "captain" | "ambassador" | "contessa";

export const CHARACTERS: Character[] = ["duke", "assassin", "captain", "ambassador", "contessa"];

export const CHARACTER_NAME: Record<Character, string> = {
  duke: "Duke",
  assassin: "Assassin",
  captain: "Captain",
  ambassador: "Ambassador",
  contessa: "Contessa",
};

export const CHARACTER_COLOR: Record<Character, string> = {
  duke: "#7b3fb0",
  assassin: "#2d2d36",
  captain: "#2a6bc4",
  ambassador: "#3a9254",
  contessa: "#c0343c",
};

export type ActionKind = "income" | "foreign_aid" | "coup" | "tax" | "assassinate" | "steal" | "exchange";

export interface ActionInfo {
  label: string;
  /** Character you claim to have by taking it, if any. */
  claim?: Character;
  cost: number;
  targeted: boolean;
  /** Characters that block it, and who is allowed to: everyone or only the target. */
  blockedBy: Character[];
  blockers: "anyone" | "target" | "none";
  blurb: string;
}

export const ACTIONS: Record<ActionKind, ActionInfo> = {
  income: { label: "Income", cost: 0, targeted: false, blockedBy: [], blockers: "none", blurb: "Take 1 coin" },
  foreign_aid: {
    label: "Foreign Aid",
    cost: 0,
    targeted: false,
    blockedBy: ["duke"],
    blockers: "anyone",
    blurb: "Take 2 coins",
  },
  coup: { label: "Coup", cost: 7, targeted: true, blockedBy: [], blockers: "none", blurb: "Pay 7, a player loses an influence" },
  tax: { label: "Tax", claim: "duke", cost: 0, targeted: false, blockedBy: [], blockers: "none", blurb: "Take 3 coins" },
  assassinate: {
    label: "Assassinate",
    claim: "assassin",
    cost: 3,
    targeted: true,
    blockedBy: ["contessa"],
    blockers: "target",
    blurb: "Pay 3, a player loses an influence",
  },
  steal: {
    label: "Steal",
    claim: "captain",
    cost: 0,
    targeted: true,
    blockedBy: ["captain", "ambassador"],
    blockers: "target",
    blurb: "Take 2 coins from a player",
  },
  exchange: {
    label: "Exchange",
    claim: "ambassador",
    cost: 0,
    targeted: false,
    blockedBy: [],
    blockers: "none",
    blurb: "Draw 2, return 2 to the deck",
  },
};

export const ACTION_ORDER: ActionKind[] = ["income", "foreign_aid", "tax", "steal", "assassinate", "exchange", "coup"];

export const TOTAL_COINS = 50;
export const MUST_COUP_AT = 10;

export interface CoupCard {
  id: string;
  character: Character;
}

export interface CoupSeat {
  coins: number;
  /** Face-down influence. */
  hand: CoupCard[];
  /** Influence lost, face up in front of the player for all to see. */
  revealed: CoupCard[];
}

export interface Declared {
  kind: ActionKind;
  actor: number;
  target: number | null;
}

export interface BlockClaim {
  blocker: number;
  character: Character;
}

/** Something still to happen once whatever is in progress resolves. */
type Step =
  | { t: "lose"; seat: number; reason: string }
  | { t: "block-window" }
  | { t: "resolve" }
  | { t: "fail"; refund: boolean }
  | { t: "end" };

export type Phase =
  /** The actor is choosing what to do. */
  | { kind: "action" }
  /** The actor picked a targeted action and is choosing who. */
  | { kind: "target"; action: ActionKind }
  /** The action is announced. `awaiting` still have to challenge, block, or allow. */
  | { kind: "respond"; awaiting: number[]; canChallenge: boolean; canBlock: number[] }
  /** A block is announced; anyone but the blocker may challenge it. */
  | { kind: "respond-block"; awaiting: number[] }
  /** Someone has to turn over one of their influences. */
  | { kind: "lose"; seat: number; reason: string }
  /** The actor is choosing which cards to keep after an Exchange. */
  | { kind: "exchange"; options: CoupCard[]; keep: number; kept: string[] }
  | { kind: "over"; winner: number };

/** The last challenge, kept so the TV can show what was turned over. */
export interface ChallengeResult {
  challenger: number;
  challenged: number;
  character: Character;
  /** The challenged player really had it. */
  honest: boolean;
}

export interface CoupState {
  seats: CoupSeat[];
  deck: CoupCard[];
  treasury: number;
  turn: number;
  phase: Phase;
  declared: Declared | null;
  block: BlockClaim | null;
  lastChallenge: ChallengeResult | null;
  queue: Step[];
  /** Every card ever turned face up, in order -- the table's discard. */
  discard: CoupCard[];
  log: string[];
  /** Bumps whenever a response window opens, so the host can restart its clock. */
  windowId: number;
  /** Display names, by seat. Only used for the log. */
  names: string[];
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function copiesPerCharacter(players: number): number {
  if (players >= 9) return 5;
  if (players >= 7) return 4;
  return 3;
}

export function buildDeck(players: number): CoupCard[] {
  const deck: CoupCard[] = [];
  const copies = copiesPerCharacter(players);
  let n = 0;
  for (const character of CHARACTERS) {
    for (let i = 0; i < copies; i++) deck.push({ id: `k${n++}`, character });
  }
  return deck;
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function newGame(names: string[], random: () => number = Math.random, firstTurn = 0): CoupState {
  const count = names.length;
  let deck = shuffle(buildDeck(count), random);
  const seats: CoupSeat[] = [];
  for (let i = 0; i < count; i++) {
    const coins = count === 2 && i === firstTurn ? 1 : 2;
    seats.push({ coins, hand: deck.slice(0, 2), revealed: [] });
    deck = deck.slice(2);
  }
  const held = seats.reduce((sum, s) => sum + s.coins, 0);
  return {
    seats,
    deck,
    treasury: TOTAL_COINS - held,
    turn: firstTurn,
    phase: { kind: "action" },
    declared: null,
    block: null,
    lastChallenge: null,
    queue: [],
    discard: [],
    log: [`${names[firstTurn]} goes first`],
    windowId: 0,
    names,
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function isAlive(state: CoupState, seat: number): boolean {
  return state.seats[seat].hand.length > 0;
}

export function aliveSeats(state: CoupState): number[] {
  return state.seats.map((_, i) => i).filter((i) => isAlive(state, i));
}

export function holds(state: CoupState, seat: number, character: Character): boolean {
  return state.seats[seat].hand.some((c) => c.character === character);
}

/** What the player whose turn it is may choose, and whether each is affordable. */
export function availableActions(state: CoupState, seat: number): { kind: ActionKind; enabled: boolean }[] {
  const coins = state.seats[seat].coins;
  const mustCoup = coins >= MUST_COUP_AT;
  const hasTargets = aliveSeats(state).some((i) => i !== seat);
  return ACTION_ORDER.map((kind) => {
    const info = ACTIONS[kind];
    let enabled = coins >= info.cost && (!info.targeted || hasTargets);
    if (mustCoup && kind !== "coup") enabled = false;
    return { kind, enabled };
  });
}

/** Who a targeted action may be aimed at. Stealing from someone with no coins is allowed but pointless. */
export function legalTargets(state: CoupState, actor: number): number[] {
  return aliveSeats(state).filter((i) => i !== actor);
}

export function describeDeclared(names: string[], d: Declared): string {
  const info = ACTIONS[d.kind];
  const who = names[d.actor];
  const target = d.target !== null ? names[d.target] : "";
  switch (d.kind) {
    case "income":
      return `${who} takes Income`;
    case "foreign_aid":
      return `${who} takes Foreign Aid`;
    case "coup":
      return `${who} launches a Coup against ${target}`;
    case "tax":
      return `${who} claims Duke: Tax`;
    case "assassinate":
      return `${who} claims Assassin: Assassinate ${target}`;
    case "steal":
      return `${who} claims Captain: Steal from ${target}`;
    case "exchange":
      return `${who} claims Ambassador: Exchange`;
    default:
      return `${who}: ${info.label}`;
  }
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

function clone(state: CoupState): CoupState {
  return {
    ...state,
    seats: state.seats.map((s) => ({ coins: s.coins, hand: [...s.hand], revealed: [...s.revealed] })),
    deck: [...state.deck],
    queue: [...state.queue],
    discard: [...state.discard],
    log: [...state.log],
    phase: clonePhase(state.phase),
  };
}

function clonePhase(phase: Phase): Phase {
  switch (phase.kind) {
    case "respond":
      return { ...phase, awaiting: [...phase.awaiting], canBlock: [...phase.canBlock] };
    case "respond-block":
      return { ...phase, awaiting: [...phase.awaiting] };
    case "exchange":
      return { ...phase, options: [...phase.options], kept: [...phase.kept] };
    default:
      return { ...phase };
  }
}

function say(state: CoupState, line: string) {
  state.log.unshift(line);
  if (state.log.length > 40) state.log.length = 40;
}

function take(state: CoupState, seat: number, amount: number) {
  const got = Math.min(amount, state.treasury);
  state.treasury -= got;
  state.seats[seat].coins += got;
  return got;
}

function pay(state: CoupState, seat: number, amount: number) {
  state.seats[seat].coins -= amount;
  state.treasury += amount;
}

/**
 * Every id a phone can send, routed to the right handler. Returns the input
 * state unchanged when the move is not legal for that seat right now, so a
 * stale tap from a phone that hasn't caught up yet is simply ignored.
 */
export function act(state: CoupState, seat: number, id: string, random: () => number = Math.random): CoupState {
  const phase = state.phase;
  if (phase.kind === "over") return state;

  if (phase.kind === "action") {
    if (seat !== state.turn) return state;
    if (!id.startsWith("do:")) return state;
    const kind = id.slice(3) as ActionKind;
    const choice = availableActions(state, seat).find((a) => a.kind === kind);
    if (!choice || !choice.enabled) return state;
    if (ACTIONS[kind].targeted) {
      const next = clone(state);
      next.phase = { kind: "target", action: kind };
      return next;
    }
    return declare(state, { kind, actor: seat, target: null });
  }

  if (phase.kind === "target") {
    if (seat !== state.turn) return state;
    if (id === "back") {
      const next = clone(state);
      next.phase = { kind: "action" };
      return next;
    }
    if (!id.startsWith("target:")) return state;
    const target = Number(id.slice(7));
    if (!legalTargets(state, seat).includes(target)) return state;
    return declare(state, { kind: phase.action, actor: seat, target });
  }

  if (phase.kind === "respond") {
    if (!phase.awaiting.includes(seat)) return state;
    if (id === "allow") {
      const next = clone(state);
      const p = next.phase as Extract<Phase, { kind: "respond" }>;
      p.awaiting = p.awaiting.filter((s) => s !== seat);
      if (p.awaiting.length === 0) {
        next.queue.unshift({ t: "resolve" });
        return run(next);
      }
      return next;
    }
    if (id === "challenge" && phase.canChallenge) return challengeAction(state, seat, random);
    if (id.startsWith("block:") && phase.canBlock.includes(seat)) {
      const character = id.slice(6) as Character;
      if (!ACTIONS[state.declared!.kind].blockedBy.includes(character)) return state;
      return announceBlock(state, seat, character);
    }
    return state;
  }

  if (phase.kind === "respond-block") {
    if (!phase.awaiting.includes(seat)) return state;
    if (id === "allow") {
      const next = clone(state);
      const p = next.phase as Extract<Phase, { kind: "respond-block" }>;
      p.awaiting = p.awaiting.filter((s) => s !== seat);
      if (p.awaiting.length === 0) {
        say(next, `The block stands`);
        next.queue.unshift({ t: "fail", refund: false });
        return run(next);
      }
      return next;
    }
    if (id === "challenge") return challengeBlock(state, seat, random);
    return state;
  }

  if (phase.kind === "lose") {
    if (seat !== phase.seat || !id.startsWith("lose:")) return state;
    const cardId = id.slice(5);
    if (!state.seats[seat].hand.some((c) => c.id === cardId)) return state;
    const next = clone(state);
    loseCard(next, seat, cardId, phase.reason);
    return run(next);
  }

  if (phase.kind === "exchange") {
    if (seat !== state.turn || !id.startsWith("keep:")) return state;
    const cardId = id.slice(5);
    if (!phase.options.some((c) => c.id === cardId) || phase.kept.includes(cardId)) return state;
    const next = clone(state);
    const p = next.phase as Extract<Phase, { kind: "exchange" }>;
    p.kept.push(cardId);
    if (p.kept.length >= p.keep) {
      const keep = p.options.filter((c) => p.kept.includes(c.id));
      const back = p.options.filter((c) => !p.kept.includes(c.id));
      next.seats[seat].hand = keep;
      next.deck = shuffle([...next.deck, ...back], random);
      say(next, `${next.names[seat]} returns ${back.length} cards to the deck`);
      return run(next);
    }
    return next;
  }

  return state;
}

/**
 * Anyone who hasn't answered a response window by the time it closes is
 * taken to have let it go -- the "speak now" moment at a real table.
 */
export function allowAll(state: CoupState, random: () => number = Math.random): CoupState {
  let next = state;
  const phase = state.phase;
  if (phase.kind !== "respond" && phase.kind !== "respond-block") return state;
  for (const seat of phase.awaiting) {
    next = act(next, seat, "allow", random);
  }
  return next;
}

// ---------------------------------------------------------------------------
// Flow
// ---------------------------------------------------------------------------

function declare(state: CoupState, declared: Declared): CoupState {
  const next = clone(state);
  const info = ACTIONS[declared.kind];
  next.declared = declared;
  next.block = null;
  next.lastChallenge = null;
  // Costs are paid up front: an Assassin's three coins are spent whether or
  // not the Contessa turns up, and only come back if the claim is exposed.
  if (info.cost > 0) pay(next, declared.actor, info.cost);
  say(next, describeDeclared(next.names, declared));

  if (declared.kind === "income") {
    take(next, declared.actor, 1);
    next.queue = [{ t: "end" }];
    return run(next);
  }
  if (declared.kind === "coup") {
    next.queue = [{ t: "lose", seat: declared.target!, reason: "Couped" }, { t: "end" }];
    return run(next);
  }

  const others = aliveSeats(next).filter((i) => i !== declared.actor);
  const canBlock =
    info.blockers === "anyone" ? others : info.blockers === "target" && declared.target !== null ? [declared.target] : [];
  next.phase = { kind: "respond", awaiting: others, canChallenge: !!info.claim, canBlock };
  next.windowId += 1;
  next.queue = [];
  return next;
}

function revealAndReplace(state: CoupState, seat: number, character: Character, random: () => number) {
  const hand = state.seats[seat].hand;
  const index = hand.findIndex((c) => c.character === character);
  const [card] = hand.splice(index, 1);
  state.deck = shuffle([...state.deck, card], random);
  const fresh = state.deck.pop();
  if (fresh) hand.push(fresh);
}

function challengeAction(state: CoupState, challenger: number, random: () => number): CoupState {
  const next = clone(state);
  const d = next.declared!;
  const claim = ACTIONS[d.kind].claim!;
  const honest = holds(next, d.actor, claim);
  next.lastChallenge = { challenger, challenged: d.actor, character: claim, honest };
  say(next, `${next.names[challenger]} challenges ${next.names[d.actor]}'s ${CHARACTER_NAME[claim]}!`);

  if (honest) {
    revealAndReplace(next, d.actor, claim, random);
    say(next, `${next.names[d.actor]} reveals the ${CHARACTER_NAME[claim]} and draws a new card`);
    const info = ACTIONS[d.kind];
    next.queue = [
      { t: "lose", seat: challenger, reason: "Lost the challenge" },
      info.blockers !== "none" ? { t: "block-window" } : { t: "resolve" },
    ];
  } else {
    say(next, `${next.names[d.actor]} was bluffing!`);
    next.queue = [{ t: "lose", seat: d.actor, reason: "Caught bluffing" }, { t: "fail", refund: true }];
  }
  return run(next);
}

function announceBlock(state: CoupState, blocker: number, character: Character): CoupState {
  const next = clone(state);
  next.block = { blocker, character };
  next.lastChallenge = null;
  say(next, `${next.names[blocker]} blocks with the ${CHARACTER_NAME[character]}`);
  const awaiting = aliveSeats(next).filter((i) => i !== blocker);
  next.phase = { kind: "respond-block", awaiting };
  next.windowId += 1;
  return next;
}

function challengeBlock(state: CoupState, challenger: number, random: () => number): CoupState {
  const next = clone(state);
  const b = next.block!;
  const honest = holds(next, b.blocker, b.character);
  next.lastChallenge = { challenger, challenged: b.blocker, character: b.character, honest };
  say(next, `${next.names[challenger]} challenges ${next.names[b.blocker]}'s ${CHARACTER_NAME[b.character]}!`);
  if (honest) {
    revealAndReplace(next, b.blocker, b.character, random);
    say(next, `${next.names[b.blocker]} reveals the ${CHARACTER_NAME[b.character]}: the block stands`);
    next.queue = [{ t: "lose", seat: challenger, reason: "Lost the challenge" }, { t: "fail", refund: false }];
  } else {
    say(next, `${next.names[b.blocker]} was bluffing: the block fails`);
    next.queue = [{ t: "lose", seat: b.blocker, reason: "Caught bluffing" }, { t: "resolve" }];
  }
  return run(next);
}

function loseCard(state: CoupState, seat: number, cardId: string, reason: string) {
  const s = state.seats[seat];
  const index = s.hand.findIndex((c) => c.id === cardId);
  const [card] = s.hand.splice(index, 1);
  s.revealed.push(card);
  state.discard.push(card);
  say(state, `${state.names[seat]} loses their ${CHARACTER_NAME[card.character]} (${reason.toLowerCase()})`);
  if (s.hand.length === 0) {
    // Exiled players' coins go back to the treasury.
    state.treasury += s.coins;
    s.coins = 0;
    say(state, `${state.names[seat]} is out of the game`);
  }
  state.phase = { kind: "action" }; // placeholder until run() decides
}

/** Works through the queue until something needs a player, or the turn ends. */
function run(state: CoupState): CoupState {
  for (;;) {
    const alive = aliveSeats(state);
    if (alive.length <= 1) {
      state.phase = { kind: "over", winner: alive[0] ?? state.turn };
      state.queue = [];
      say(state, `${state.names[alive[0] ?? state.turn]} wins!`);
      return state;
    }

    const step = state.queue.shift();
    if (!step) {
      // Nothing left: whatever was waiting on input has been dealt with.
      return state;
    }

    const d = state.declared;
    switch (step.t) {
      case "lose": {
        if (!isAlive(state, step.seat)) break;
        const hand = state.seats[step.seat].hand;
        if (hand.length === 1) {
          // No choice to make, so don't make anyone tap for it.
          loseCard(state, step.seat, hand[0].id, step.reason);
          break;
        }
        state.phase = { kind: "lose", seat: step.seat, reason: step.reason };
        return state;
      }
      case "block-window": {
        if (!d) break;
        const info = ACTIONS[d.kind];
        const blockers =
          info.blockers === "anyone"
            ? aliveSeats(state).filter((i) => i !== d.actor)
            : d.target !== null && isAlive(state, d.target)
              ? [d.target]
              : [];
        if (blockers.length === 0 || !isAlive(state, d.actor)) {
          state.queue.unshift({ t: "resolve" });
          break;
        }
        state.phase = { kind: "respond", awaiting: blockers, canChallenge: false, canBlock: blockers };
        state.windowId += 1;
        return state;
      }
      case "resolve": {
        if (!d) break;
        const done = resolve(state, d);
        if (done === "exchange") return state;
        break;
      }
      case "fail": {
        if (d && step.refund && ACTIONS[d.kind].cost > 0 && isAlive(state, d.actor)) {
          // Exposed bluff: the coins paid for it come back.
          take(state, d.actor, ACTIONS[d.kind].cost);
        }
        if (d) say(state, `${ACTIONS[d.kind].label} fails`);
        state.queue = [{ t: "end" }];
        break;
      }
      case "end": {
        endTurn(state);
        return state;
      }
    }
  }
}

function resolve(state: CoupState, d: Declared): "exchange" | void {
  switch (d.kind) {
    case "foreign_aid":
      take(state, d.actor, 2);
      say(state, `${state.names[d.actor]} takes 2 coins`);
      break;
    case "tax":
      take(state, d.actor, 3);
      say(state, `${state.names[d.actor]} takes 3 coins`);
      break;
    case "steal": {
      const victim = state.seats[d.target!];
      const amount = Math.min(2, victim.coins);
      victim.coins -= amount;
      state.seats[d.actor].coins += amount;
      say(state, `${state.names[d.actor]} steals ${amount} from ${state.names[d.target!]}`);
      break;
    }
    case "assassinate":
      if (isAlive(state, d.target!)) {
        state.queue.unshift({ t: "lose", seat: d.target!, reason: "Assassinated" });
      }
      break;
    case "exchange": {
      if (!isAlive(state, d.actor)) break;
      const drawn = state.deck.splice(-2, 2);
      const options = [...state.seats[d.actor].hand, ...drawn];
      state.phase = { kind: "exchange", options, keep: state.seats[d.actor].hand.length, kept: [] };
      state.queue.unshift({ t: "end" });
      return "exchange";
    }
    default:
      break;
  }
  // Assassinate may have queued a loss; either way the turn ends after.
  if (!state.queue.some((s) => s.t === "end")) state.queue.push({ t: "end" });
}

function endTurn(state: CoupState) {
  const count = state.seats.length;
  let next = state.turn;
  for (let i = 0; i < count; i++) {
    next = (next + 1) % count;
    if (isAlive(state, next)) break;
  }
  state.turn = next;
  state.phase = { kind: "action" };
  state.queue = [];
  state.block = null;
}

// ---------------------------------------------------------------------------
// The public view: everything the table shows, nothing anyone is hiding.
// ---------------------------------------------------------------------------

export interface PublicSeat {
  coins: number;
  hidden: number;
  revealed: Character[];
}

export interface CoupPublic {
  seats: PublicSeat[];
  deckCount: number;
  treasury: number;
  turn: number;
  phase: Phase["kind"];
  /** Seats still to respond in an open window. */
  awaiting: number[];
  /** Who is choosing a card to lose, or a target. */
  focus: number | null;
  declared: Declared | null;
  block: BlockClaim | null;
  lastChallenge: ChallengeResult | null;
  discard: Character[];
  winner: number | null;
  log: string[];
  targeting: ActionKind | null;
}

export function publicView(state: CoupState): CoupPublic {
  const phase = state.phase;
  return {
    seats: state.seats.map((s) => ({
      coins: s.coins,
      hidden: s.hand.length,
      revealed: s.revealed.map((c) => c.character),
    })),
    deckCount: state.deck.length,
    treasury: state.treasury,
    turn: state.turn,
    phase: phase.kind,
    awaiting: phase.kind === "respond" || phase.kind === "respond-block" ? phase.awaiting : [],
    focus: phase.kind === "lose" ? phase.seat : phase.kind === "target" || phase.kind === "exchange" ? state.turn : null,
    declared: phase.kind === "action" || phase.kind === "target" ? null : state.declared,
    block: state.block,
    lastChallenge: state.lastChallenge,
    discard: state.discard.map((c) => c.character),
    winner: phase.kind === "over" ? phase.winner : null,
    log: state.log.slice(0, 8),
    targeting: phase.kind === "target" ? phase.action : null,
  };
}
