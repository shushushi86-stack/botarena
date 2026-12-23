# BotArena

A complete, playable browser app where two autonomous bot strategies duel
over sealed-bid delivery orders — with deterministic replays, a leaderboard,
and a version comparison. Built for the make.fun bounty
"Build BotArena: a replayable duel arena for autonomous bots".

## How to open

Open `game/index.html` in desktop Chrome (double-click it, or
`File > Open`). It is static files only — no build step, no server, and it
makes no network requests. `game/engine.js` holds all game logic;
`game/index.html` is the UI.

## The discipline: sealed-bid delivery orders

- A duel has exactly 30 delivery orders. Each needs 1–5 capacity units and
  pays at most 8–28 points (its price ceiling).
- Each bot starts with 24 capacity units.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity, and submit one hidden integer bid, or pass.
- A bid is valid only above the bot's cost (3 points per capacity unit), at
  or below the ceiling, with enough capacity left.
- The lowest valid bid wins; equal bids go to the fixed seat priority.
- The winner spends the capacity and earns its own bid minus its cost.
- Every order sequence is played twice with the seats swapped. The higher
  total wins; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play order by
   order with both bids, the winner, capacity left and running score
   visible; play, pause, step forward and back.
2. **Replay** — open any finished duel from its seed and step through every
   order; each step says why the order was won or lost. The seed and a
   short hash of the duel log are shown.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders), with wins, draws, losses, league points (3 per win, 1 per draw)
   and average score.
4. **Version comparison** — run Taktik version X and version Y (different
   margin shares) against the same three opponents on the same seeds; see
   the score difference and the list of orders where the result changed.
5. **Developer** — the bot interface, plus JSON export and import of a full
   duel log (the hash is re-verified on import).

## Determinism

The same seed and the same two bots always produce exactly the same duel
log. Orders and the seeded bot derive all randomness from the seed
(mulberry32 over an FNV-1a hash); nothing uses `Math.random()` or the clock.
The replay screen shows the seed and the duel-log hash.

## Built-in bots

- **Sprint** — bids just above cost to win volume.
- **Marge** — bids for margin, passes thin orders.
- **Taktik** — adapts to remaining capacity and orders left.
- **Zufall-fix** — seeded pseudo-random bids.

## Bot interface / adding a bot

A bot is a JavaScript function that receives the visible state and returns
an integer bid, or `null` to pass:

```js
function myBot(state) {
  // state: { seed, leg, orderIndex, ordersLeft,
  //          size, ceiling, costPerUnit, cost,
  //          myCapacity, myScore, seat }
  if (state.myCapacity < state.size) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 2) return null;
  return state.cost + Math.max(1, Math.round(headroom * 0.3));
}
```

To add a bot, add an entry to `BOTS` in `game/engine.js` with a `blurb` and
an `fn`. It then appears in every picker and in the leaderboard
automatically. Keep it deterministic: derive any randomness from
`state.seed`.

## Tests

```sh
node tests.mjs
```

Checks order generation, determinism (identical log + hash), seat swapping,
bid validity, capacity and profit accounting, tie priority, leaderboard
points, version comparison, and JSON export/import hash verification.

## Layout

- `game/index.html` — the app (open this)
- `game/engine.js` — deterministic engine + built-in bots (browser & Node)
- `tests.mjs` — engine tests
- `main.ts` — Node 22 entry that writes `game/`, `screenshots/` and
  `dossier.json` to `/output` (override with `OUTPUT_DIR`)
- `screenshots/` — the four required screens
- `LICENSE` — MIT

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/shushushi86-stack/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/shushushi86-stack/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Built for the [make.fun BotArena bounty](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).
