// Built-in deterministic reference bots. A bot is { id, name, tagline, bid }.
// bid(state) returns an integer bid, or null to pass. See engine.js for state.

function lowestProfitableBid(state) {
  return state.cost + 1 <= state.order.ceiling ? state.cost + 1 : null;
}

function bidForProfit(state, wantedProfit) {
  const bid = state.cost + Math.max(1, Math.round(wantedProfit));
  return bid <= state.order.ceiling ? bid : null;
}

export const sprintBot = {
  id: "sprint", name: "Sprint", color: "#ffb020", glyph: "SP",
  tagline: "Bids barely above cost to win volume — fast, thin margins.",
  bid(state) {
    if (state.capacity < state.order.size) return null;
    return bidForProfit(state, state.order.size) ?? lowestProfitableBid(state);
  },
};

export const margeBot = {
  id: "marge", name: "Marge", color: "#ff5d8f", glyph: "MA",
  tagline: "Only plays for real margin: asks most of the ceiling headroom.",
  bid(state) {
    if (state.maxProfit < 4) return null;
    return bidForProfit(state, state.maxProfit * 0.72);
  },
};

export const taktikV1Bot = {
  id: "taktik-v1", name: "Taktik v1", color: "#8b9bb4", glyph: "T1",
  tagline: "First version: fixed profit-per-unit threshold, ignores the clock.",
  bid(state) {
    if (state.maxProfit / state.order.size < 1.1) return null;
    return bidForProfit(state, state.order.size * 1.6);
  },
};

export const taktikBot = {
  id: "taktik", name: "Taktik", color: "#22d3ee", glyph: "TA",
  tagline: "Adapts to remaining capacity and orders left; spends down late.",
  bid(state) {
    const size = state.order.size;
    if (state.capacity < size || state.maxProfit <= 0) return null;
    // Capacity is the scarce resource (24 units vs ~90 demanded), so v2 only
    // spends it on fat profit-per-unit orders and asks most of the headroom;
    // losing to a cheaper bid just saves capacity for a better order.
    const scarcity = state.capacity / Math.max(1, state.ordersLeft);
    const late = state.ordersLeft <= 6;
    const threshold = late ? 0.2 : scarcity < 0.55 ? 2.2 : scarcity < 0.9 ? 1.7 : 1.25;
    if (state.maxProfit / size < threshold) return null;
    const wanted = late ? Math.max(1, state.maxProfit * 0.3) : state.maxProfit * 0.68;
    return bidForProfit(state, Math.max(1, wanted));
  },
};

export const zufallFixBot = {
  id: "zufall-fix", name: "Zufall-fix", color: "#a78bfa", glyph: "ZF",
  tagline: "Seeded pseudo-random bids: wild, but perfectly replayable.",
  bid(state) {
    if (state.maxProfit <= 0 || state.rng < 0.14) return null;
    const span = state.order.ceiling - state.cost;
    return state.cost + 1 + Math.floor(state.rng * span);
  },
};

export const vaultBot = {
  id: "vault", name: "Vault", color: "#34d399", glyph: "VA",
  tagline: "Hoards capacity for fat orders, then strikes near cost.",
  bid(state) {
    const perUnit = state.maxProfit / state.order.size;
    if (state.ordersLeft > 5 && perUnit < 1.7) return null;
    if (state.maxProfit <= 0) return null;
    return bidForProfit(state, Math.max(1, state.order.size * 1.15));
  },
};

export const lastCallBot = {
  id: "last-call", name: "LastCall", color: "#f97316", glyph: "LC",
  tagline: "Sleeps through the early orders, floods the final ten.",
  bid(state) {
    if (state.orderIndex <= 20) {
      return state.maxProfit >= 9 ? bidForProfit(state, state.maxProfit * 0.5) : null;
    }
    return lowestProfitableBid(state);
  },
};

export const builtinBots = [sprintBot, margeBot, taktikBot, zufallFixBot, vaultBot, lastCallBot, taktikV1Bot];

export function botById(id, extraBots = []) {
  return [...builtinBots, ...extraBots].find((b) => b.id === id) || builtinBots[0];
}

export function describeBotInterface() {
  return [
    "function bid(state) -> integer bid | null (pass)",
    "state.seed, state.leg (1|2), state.seat (1|2)",
    "state.orderIndex (1..30), state.ordersLeft",
    "state.order.size (1..5), state.order.ceiling (8..28)",
    "state.cost (3 x size), state.maxProfit (ceiling - cost)",
    "state.capacity (own units left, starts at 24), state.score",
    "state.rng: seeded 0..1 value, same on every replay",
    "Valid bid: integer, above cost, at or below ceiling, capacity covers size.",
  ];
}

export function makeCustomBot(name, sourceText) {
  const factory = new Function(sourceText + "\nreturn bid;");
  const bidFn = factory();
  if (typeof bidFn !== "function") throw new Error("Your code must define function bid(state) { ... }");
  const clean = String(name || "Custom").trim() || "Custom";
  return {
    id: "custom-" + clean.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name: clean, color: "#e2e8f0", glyph: clean.slice(0, 2).toUpperCase(),
    tagline: "Your own bot, loaded on the Developer page.",
    bid: (state) => bidFn(state),
  };
}
