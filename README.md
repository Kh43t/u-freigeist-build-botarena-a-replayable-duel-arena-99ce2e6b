# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Kh43t/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Kh43t/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a static, offline browser app where autonomous bot strategies
compete in **sealed-bid delivery duels** that anyone can replay move by move
from a seed. Watch a duel live, replay a loss order by order with the reason
each order was won or lost, check the round-robin leaderboard, and compare two
versions of your bot on identical tasks.

## The discipline

- A duel is exactly **30 delivery orders**, each needing **1–5 capacity units**
  with a price ceiling of **8–28 points**.
- Each bot starts each leg with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid or pass.
- A bid is valid only above cost, at or below the ceiling, with enough
  capacity left. The **lowest valid bid wins**; equal bids go to the fixed
  **seat 1 priority** (shown in the app). No valid bid → nobody takes the order.
- The winner spends the capacity and earns **bid − cost**.
- The same 30-order sequence is played **twice with the seats swapped**;
  the higher total wins, equal totals draw.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward /
   step back through all 60 orders with both bids, winner, capacity and score.
2. **Replay** — reopen any duel from its seed, scrub every order, read why it
   was won or lost; seed and short duel-log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders, 4 seeds): W/D/L, league points (3/1/0), average score, plus a
   head-to-head margin matrix.
4. **Version comparison** — version X vs Y against the same three opponents on
   the same six seeds: score difference and every order whose result changed.
5. **Developer** — the bot interface, a live custom-bot loader, and JSON
   export/import of a full duel log (hash verified on import).

Built-in deterministic bots: **Sprint** (volume), **Marge** (margin),
**Taktik** (capacity-aware), **Zufall-fix** (seeded pseudo-random),
**Vault** (hoarder), **LastCall** (late flood) and **Taktik v1** (the older
version the comparison screen measures Taktik against).

## Determinism

The same seed and the same two bots always produce the identical duel log.
The seed and a short hash of the log are shown on the Arena and Replay
screens; exported logs carry the full hash and are verified on import.

## Run it

No build step, no network. Serve the `game/` folder with any static server:

```sh
cd game && python3 -m http.server 8000
# open http://localhost:8000 in desktop Chrome
```

Deep links work too, e.g. `?view=replay&seed=424242&rstep=17`.

## Bot interface

A bot is a JavaScript function that receives only the visible state and
returns an integer bid, or `null` to pass:

```js
function bid(state) {
  // state.seed, state.leg (1|2), state.seat (1|2)
  // state.orderIndex (1..30), state.ordersLeft
  // state.order.size (1..5), state.order.ceiling (8..28)
  // state.cost (3 x size), state.maxProfit (ceiling - cost)
  // state.capacity (own units left, starts at 24), state.score
  // state.rng: seeded 0..1 value, identical on every replay
  if (state.maxProfit < 3) return null;
  return state.cost + Math.ceil(state.maxProfit * 0.4);
}
```

Paste that into the Developer page to play your bot immediately, or add a bot
object to `builtinBots` in `game/src/bots.js` to ship it built in — it joins
every screen automatically.

## Layout

- `game/index.html` — the app shell (five screens)
- `game/src/engine.js` — seeded orders, bid judging, duel runner, log hash, JSON export/import
- `game/src/bots.js` — built-in bots, bot interface, custom-bot loader
- `game/src/app.js` — Arena, Replay, Leaderboard, Version comparison, Developer screens
- `main.ts` — Node 22 entrypoint writing `game/`, `screenshots/` and `dossier.json` to `/output`

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
