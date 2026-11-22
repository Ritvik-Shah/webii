// Coup's rules, checked by calling them directly: scripted scenarios for each
// tricky interaction, then thousands of random games that must all finish
// with coins and cards conserved.
//
//   node tools/coup-rules-test.mts
import * as R from "../src/screen/games/coup/rules.ts";
type S = any;

let fails = 0;
const ok = (name: string, cond: boolean, extra: unknown = "") => {
  console.log(`  ${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + JSON.stringify(extra)}`);
  if (!cond) fails++;
};

// Deterministic deal: put a known hand in front of everyone.
function rig(state: S, hands: string[][], coins?: number[]): S {
  const deck = [...state.deck, ...state.seats.flatMap((s: S) => s.hand)];
  state.seats.forEach((seat: S, i: number) => {
    seat.hand = hands[i].map((ch) => {
      const at = deck.findIndex((c: S) => c.character === ch);
      return deck.splice(at, 1)[0];
    });
    if (coins) {
      state.treasury += seat.coins - coins[i];
      seat.coins = coins[i];
    }
  });
  state.deck = deck;
  return state;
}
const totalCoins = (s: S) => s.treasury + s.seats.reduce((a: number, x: S) => a + x.coins, 0);
const totalCards = (s: S) =>
  s.deck.length + s.seats.reduce((a: number, x: S) => a + x.hand.length + x.revealed.length, 0) +
  (s.phase.kind === "exchange" ? s.phase.options.length - s.seats[s.turn].hand.length : 0);
const names = ["Ann", "Bo", "Cy", "Di"];

console.log("\n== setup");
{
  const g = R.newGame(names, Math.random, 0);
  ok("everyone has two influence", g.seats.every((s: S) => s.hand.length === 2));
  ok("everyone has two coins", g.seats.every((s: S) => s.coins === 2));
  ok("treasury holds the rest of 50", g.treasury === 42, g.treasury);
  ok("court deck is the other 7 of 15", g.deck.length === 7, g.deck.length);
  const two = R.newGame(["A", "B"], Math.random, 1);
  ok("2 players: starting player gets 1 coin", two.seats[1].coins === 1 && two.seats[0].coins === 2);
  ok("7 players: 4 of each character", R.buildDeck(7).length === 20);
  ok("10 players: 5 of each character", R.buildDeck(10).length === 25);
}

console.log("\n== income & foreign aid");
{
  let g = R.newGame(names, Math.random, 0);
  g = R.act(g, 0, "do:income");
  ok("income: +1, next player's turn", g.seats[0].coins === 3 && g.turn === 1 && g.phase.kind === "action");
  g = R.act(g, 1, "do:foreign_aid");
  ok("foreign aid opens a window for all three others", g.phase.kind === "respond" && g.phase.awaiting.length === 3);
  ok("...that can't be challenged", g.phase.canChallenge === false);
  ok("out-of-turn challenge ignored", R.act(g, 2, "challenge") === g);
  g = R.act(g, 2, "allow");
  g = R.act(g, 3, "block:duke");
  ok("Di blocks with Duke -> block window for everyone else", g.phase.kind === "respond-block" && g.phase.awaiting.length === 3);
  g = R.allowAll(g);
  ok("nobody challenges: block stands, Bo gets nothing", g.seats[1].coins === 2 && g.turn === 2);
  g = R.act(g, 2, "do:foreign_aid");
  g = R.allowAll(g);
  ok("unblocked foreign aid: +2", g.seats[2].coins === 4 && g.turn === 3);
}

console.log("\n== tax, challenged");
{
  let g = rig(R.newGame(names, Math.random, 0), [["duke", "captain"], ["contessa", "assassin"], ["ambassador", "captain"], ["duke", "contessa"]]);
  g = R.act(g, 0, "do:tax");
  g = R.act(g, 1, "challenge");
  ok("honest Duke: challenger has to choose a card", g.phase.kind === "lose" && g.phase.seat === 1);
  ok("the Duke was shuffled back and replaced", g.seats[0].hand.length === 2);
  ok("the TV knows it was honest", g.lastChallenge.honest === true);
  const lose = g.seats[1].hand.find((c: S) => c.character === "assassin").id;
  ok("other players can't pick Bo's card", R.act(g, 2, `lose:${lose}`) === g);
  g = R.act(g, 1, `lose:${lose}`);
  ok("Bo's Assassin is face up", g.seats[1].revealed[0].character === "assassin" && g.discard.length === 1);
  ok("tax still happens: Ann has 5", g.seats[0].coins === 5 && g.turn === 1);

  g = R.act(g, 1, "do:tax"); // Bo bluffs
  g = R.act(g, 2, "challenge");
  ok("bluff caught: Bo's last card goes, Bo is out", g.seats[1].hand.length === 0 && g.seats[1].coins === 0);
  ok("no tax collected and turn passes to Cy", g.turn === 2 && g.phase.kind === "action");
  ok("coins still total 50", totalCoins(g) === 50, totalCoins(g));
}

console.log("\n== assassination: bluffed Contessa, challenged -> loses both");
{
  let g = rig(R.newGame(names, Math.random, 0), [["assassin", "duke"], ["captain", "ambassador"], ["duke", "captain"], ["duke", "contessa"]], [3, 2, 2, 2]);
  g = R.act(g, 0, "do:assassinate");
  ok("assassinate asks for a target", g.phase.kind === "target");
  ok("can't target yourself", R.act(g, 0, "target:0") === g);
  g = R.act(g, 0, "target:1");
  ok("3 coins paid up front", g.seats[0].coins === 0 && g.treasury === 44);
  ok("only the target may block", JSON.stringify(g.phase.canBlock) === "[1]");
  ok("a non-target can't block", R.act(g, 2, "block:contessa") === g);
  g = R.act(g, 1, "block:contessa");
  g = R.act(g, 0, "challenge");
  ok("Bo had no Contessa: must lose one", g.phase.kind === "lose" && g.phase.seat === 1);
  g = R.act(g, 1, `lose:${g.seats[1].hand[0].id}`);
  ok("...and then the assassination lands, Bo is out", g.seats[1].hand.length === 0 && g.turn === 2, g.phase);
}

console.log("\n== assassination: real Contessa");
{
  let g = rig(R.newGame(names, Math.random, 0), [["assassin", "duke"], ["contessa", "ambassador"], ["duke", "captain"], ["duke", "captain"]], [3, 2, 2, 2]);
  g = R.act(g, 0, "do:assassinate");
  g = R.act(g, 0, "target:1");
  g = R.act(g, 1, "block:contessa");
  g = R.act(g, 2, "challenge");
  ok("Cy challenges the real Contessa and must lose", g.phase.kind === "lose" && g.phase.seat === 2);
  g = R.act(g, 2, `lose:${g.seats[2].hand[0].id}`);
  ok("block stands: Bo keeps 2, Ann's 3 coins stay spent", g.seats[1].hand.length === 2 && g.seats[0].coins === 0 && g.turn === 1);
}

console.log("\n== assassin bluff exposed -> coins refunded");
{
  let g = rig(R.newGame(names, Math.random, 0), [["duke", "duke"], ["contessa", "ambassador"], ["captain", "captain"], ["assassin", "contessa"]], [3, 2, 2, 2]);
  g = R.act(g, 0, "do:assassinate");
  g = R.act(g, 0, "target:1");
  g = R.act(g, 3, "challenge");
  g = R.act(g, 0, `lose:${g.seats[0].hand[0].id}`);
  ok("Ann loses one and gets her 3 back", g.seats[0].coins === 3 && g.seats[0].hand.length === 1 && g.seats[1].hand.length === 2);
}

console.log("\n== honest action challenged by target -> target can still block");
{
  let g = rig(R.newGame(names, Math.random, 0), [["captain", "duke"], ["ambassador", "contessa"], ["duke", "captain"], ["duke", "contessa"]]);
  g = R.act(g, 0, "do:steal");
  g = R.act(g, 0, "target:1");
  g = R.act(g, 1, "challenge");
  g = R.act(g, 1, `lose:${g.seats[1].hand.find((c: S) => c.character === "contessa").id}`);
  ok("after losing the challenge, Bo gets a block-only window", g.phase.kind === "respond" && !g.phase.canChallenge && g.phase.canBlock[0] === 1);
  g = R.act(g, 1, "block:ambassador");
  g = R.allowAll(g);
  ok("Ambassador block stands, nothing stolen", g.seats[0].coins === 2 && g.seats[1].coins === 2);
}

console.log("\n== steal");
{
  let g = rig(R.newGame(names, Math.random, 0), [["captain", "duke"], ["ambassador", "contessa"], ["duke", "captain"], ["duke", "contessa"]], [2, 1, 2, 2]);
  g = R.act(g, 0, "do:steal");
  g = R.act(g, 0, "target:1");
  g = R.allowAll(g);
  ok("steals only the 1 coin Bo has", g.seats[0].coins === 3 && g.seats[1].coins === 0);
}

console.log("\n== exchange");
{
  let g = rig(R.newGame(names, Math.random, 0), [["ambassador", "duke"], ["captain", "contessa"], ["duke", "captain"], ["duke", "contessa"]]);
  g = R.act(g, 0, "do:exchange");
  g = R.allowAll(g);
  ok("4 options, keep 2", g.phase.kind === "exchange" && g.phase.options.length === 4 && g.phase.keep === 2);
  const deckBefore = g.deck.length;
  g = R.act(g, 0, `keep:${g.phase.options[2].id}`);
  g = R.act(g, 0, `keep:${g.phase.options[2].id}`);
  ok("same card can't be kept twice", g.phase.kind === "exchange");
  g = R.act(g, 0, `keep:${g.phase.options[3].id}`);
  ok("kept the two drawn cards, 2 back in the deck", g.seats[0].hand.length === 2 && g.deck.length === deckBefore + 2 && g.turn === 1);
}

console.log("\n== must coup at 10");
{
  let g = rig(R.newGame(names, Math.random, 0), [["duke", "duke"], ["captain", "contessa"], ["duke", "captain"], ["ambassador", "contessa"]], [10, 2, 2, 2]);
  const avail = R.availableActions(g, 0).filter((a: S) => a.enabled).map((a: S) => a.kind);
  ok("only Coup is available", JSON.stringify(avail) === '["coup"]', avail);
  ok("income refused", R.act(g, 0, "do:income") === g);
  g = R.act(g, 0, "do:coup");
  g = R.act(g, 0, "target:2");
  ok("coup can't be blocked or challenged: straight to losing", g.phase.kind === "lose" && g.phase.seat === 2 && g.seats[0].coins === 3);
}

console.log("\n== random games: invariants and termination");
{
  let games = 0, maxTurns = 0, broken = 0;
  const wins = new Array(6).fill(0);
  for (let n = 0; n < 3000; n++) {
    const count = 2 + (n % 5); // 2..6
    const ns = names.concat(["Ed", "Flo"]).slice(0, count);
    let g = R.newGame(ns, Math.random, n % count);
    const cards = totalCards(g);
    let steps = 0;
    while (g.phase.kind !== "over" && steps < 5000) {
      steps++;
      const p = g.phase;
      let moves: [number, string][] = [];
      if (p.kind === "action") moves = R.availableActions(g, g.turn).filter((a: S) => a.enabled).map((a: S) => [g.turn, `do:${a.kind}`]);
      else if (p.kind === "target") moves = R.legalTargets(g, g.turn).map((t: number) => [g.turn, `target:${t}`]);
      else if (p.kind === "respond") {
        for (const s of p.awaiting) {
          moves.push([s, "allow"], [s, "allow"], [s, "allow"]);
          if (p.canChallenge) moves.push([s, "challenge"]);
          if (p.canBlock.includes(s)) for (const c of R.ACTIONS[g.declared.kind].blockedBy) moves.push([s, `block:${c}`]);
        }
      } else if (p.kind === "respond-block") for (const s of p.awaiting) moves.push([s, "allow"], [s, "challenge"]);
      else if (p.kind === "lose") moves = g.seats[p.seat].hand.map((c: S) => [p.seat, `lose:${c.id}`]);
      else if (p.kind === "exchange") moves = p.options.filter((c: S) => !p.kept.includes(c.id)).map((c: S) => [g.turn, `keep:${c.id}`]);
      const [seat, id] = moves[Math.floor(Math.random() * moves.length)];
      const next = R.act(g, seat, id);
      if (next === g) { broken++; break; }
      g = next;
      if (totalCoins(g) !== 50 || totalCards(g) !== cards || g.seats.some((s: S) => s.coins < 0)) { broken++; console.log("invariant", id, g.phase); break; }
    }
    if (g.phase.kind === "over") { games++; wins[g.phase.winner]++; }
    maxTurns = Math.max(maxTurns, steps);
  }
  ok(`3000 random 2-6 player games all finished (${games})`, games === 3000);
  ok("no illegal generated move or broken invariant", broken === 0, broken);
  console.log(`  longest game: ${maxTurns} inputs; wins by seat: ${wins}`);
}

console.log(fails ? `\n${fails} FAILURES` : "\nAll rules checks passed.");
process.exit(fails ? 1 : 0);
