// BotArena engine: sealed-bid delivery duels, fully deterministic.
// A duel is one seeded sequence of 30 orders played twice (seats swapped).
// Same seed + same two bots always produce the identical duel log and hash.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 1; // seat 1 wins equal bids, in both legs

export function hashSeedText(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeSeededRng(seedNumber) {
  let state = (seedNumber >>> 0) || 2654435769;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrderSequence(seed) {
  const rng = makeSeededRng(hashSeedText("orders:" + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

function botRandomValue(seed, leg, seat, orderIndex) {
  const rng = makeSeededRng(hashSeedText(`bot:${seed}:${leg}:${seat}:${orderIndex}`));
  return rng();
}

export function visibleStateForBot(seed, leg, seat, order, capacity, score) {
  // Exactly what the brief lets a bot see, plus its own score and a seeded
  // random value so "random" bots stay replayable. No opponent state leaks.
  return Object.freeze({
    seed: String(seed),
    leg,
    seat,
    orderIndex: order.index,
    ordersLeft: ORDERS_PER_LEG - order.index + 1,
    order: Object.freeze({ size: order.size, ceiling: order.ceiling }),
    costPerUnit: COST_PER_UNIT,
    cost: order.cost,
    maxProfit: order.ceiling - order.cost,
    capacity,
    score,
    rng: botRandomValue(seed, leg, seat, order.index),
  });
}

export function judgeBid(rawBid, order, capacity) {
  if (rawBid === null || rawBid === undefined || rawBid === "pass") {
    return { bid: null, valid: false, reason: "passed" };
  }
  const bid = Number(rawBid);
  if (!Number.isInteger(bid)) return { bid: null, valid: false, reason: "bid was not an integer" };
  if (capacity < order.size) return { bid, valid: false, reason: "not enough capacity left" };
  if (bid <= order.cost) return { bid, valid: false, reason: "bid not above cost " + order.cost };
  if (bid > order.ceiling) return { bid, valid: false, reason: "bid above ceiling " + order.ceiling };
  return { bid, valid: true, reason: "valid bid" };
}

export function decideOrderWinner(seatOne, seatTwo) {
  if (seatOne.valid && seatTwo.valid) {
    if (seatOne.bid < seatTwo.bid) return { winnerSeat: 1, why: "lowest valid bid wins" };
    if (seatTwo.bid < seatOne.bid) return { winnerSeat: 2, why: "lowest valid bid wins" };
    return { winnerSeat: SEAT_PRIORITY, why: "equal bids: fixed seat " + SEAT_PRIORITY + " priority decides" };
  }
  if (seatOne.valid) return { winnerSeat: 1, why: "only valid bid" };
  if (seatTwo.valid) return { winnerSeat: 2, why: "only valid bid" };
  return { winnerSeat: 0, why: "no valid bid: order goes to nobody" };
}

function playOneLeg(seed, leg, seatBots, orders) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rows = [];
  for (const order of orders) {
    const judged = seatBots.map((bot, i) => {
      const state = visibleStateForBot(seed, leg, i + 1, order, capacity[i], score[i]);
      let raw = null;
      try { raw = bot.bid(state); } catch (err) { raw = null; }
      return judgeBid(raw, order, capacity[i]);
    });
    const decision = decideOrderWinner(judged[0], judged[1]);
    let profit = 0;
    if (decision.winnerSeat > 0) {
      const w = decision.winnerSeat - 1;
      profit = judged[w].bid - order.cost;
      capacity[w] -= order.size;
      score[w] += profit;
    }
    rows.push({
      leg, order: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      seat1Bot: seatBots[0].id, seat2Bot: seatBots[1].id,
      bid1: judged[0].bid, bid2: judged[1].bid,
      valid1: judged[0].valid, valid2: judged[1].valid,
      reason1: judged[0].reason, reason2: judged[1].reason,
      winnerSeat: decision.winnerSeat,
      winnerBot: decision.winnerSeat ? seatBots[decision.winnerSeat - 1].id : null,
      profit, why: decision.why,
      capacityAfter: [...capacity], scoreAfter: [...score],
    });
  }
  return { leg, seatBots: seatBots.map((b) => b.id), rows, legScore: [...score], capacityLeft: [...capacity] };
}

export function runDuel(seed, botA, botB) {
  const orders = generateOrderSequence(seed);
  const leg1 = playOneLeg(seed, 1, [botA, botB], orders);
  const leg2 = playOneLeg(seed, 2, [botB, botA], orders);
  const totalA = leg1.legScore[0] + leg2.legScore[1];
  const totalB = leg1.legScore[1] + leg2.legScore[0];
  const log = {
    format: "botarena-duel-log/v1",
    seed: String(seed),
    botA: botA.id, botB: botB.id,
    rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, seatPriority: SEAT_PRIORITY },
    orders, legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? null : (totalA > totalB ? botA.id : botB.id),
    margin: Math.abs(totalA - totalB),
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function canonicalLogText(log) {
  const copy = { ...log };
  delete copy.hash;
  return JSON.stringify(copy);
}

export function hashDuelLog(log) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  const text = canonicalLogText(log);
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

export function shortLogHash(log) {
  return hashDuelLog(log).slice(0, 8);
}

export function flatDuelRows(log) {
  return [...log.legs[0].rows, ...log.legs[1].rows];
}

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== "botarena-duel-log/v1") throw new Error("Not a botarena-duel-log/v1 file");
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error("Duel log must hold two legs");
  const recomputed = hashDuelLog(log);
  return { log, hashOk: recomputed === log.hash, recomputed };
}
