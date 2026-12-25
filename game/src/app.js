// BotArena screens: Arena, Replay, Leaderboard, Version comparison, Developer.
// Every screen is driven by the same deterministic engine (engine.js).

import { runDuel, flatDuelRows, shortLogHash, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from "./engine.js";
import { builtinBots, botById, describeBotInterface, makeCustomBot } from "./bots.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const customBots = [];

const arena = { a: params.get("a") || "marge", b: params.get("b") || "last-call",
  seed: params.get("seed") || "1009", step: Number(params.get("step") || 0), timer: null, log: null };
const replay = { a: arena.a, b: arena.b, seed: arena.seed,
  step: Number(params.get("rstep") || params.get("step") || 17), log: null, imported: null };

function allBots() { return [...builtinBots, ...customBots]; }
function bot(id) { return botById(id, customBots); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function botOptions(selected) {
  return allBots().map((b) =>
    `<option value="${b.id}"${b.id === selected ? " selected" : ""}>${esc(b.name)}</option>`).join("");
}

function stateAtStep(log, step) {
  const rows = flatDuelRows(log);
  const shown = rows.slice(0, step);
  const score = { [log.botA]: 0, [log.botB]: 0 };
  const won = { [log.botA]: 0, [log.botB]: 0 };
  for (const r of shown) if (r.winnerBot) { score[r.winnerBot] += r.profit; won[r.winnerBot]++; }
  const leg = step === 0 ? 1 : rows[step - 1].leg;
  const capacity = { [log.botA]: START_CAPACITY, [log.botB]: START_CAPACITY };
  for (const r of shown) if (r.leg === leg && r.winnerBot) capacity[r.winnerBot] -= r.size;
  return { rows, current: step ? rows[step - 1] : null, next: rows[step] || null, score, won, capacity, leg };
}

function seedHashStrip(log, giant) {
  return `<div class="seed-hash${giant ? " giant" : ""}">
    <span><span class="lbl">Seed&nbsp;</span><span class="big">${esc(log.seed)}</span></span>
    <span><span class="lbl">Duel-log hash&nbsp;</span><span class="big hash">#${shortLogHash(log)}</span></span>
    <span class="muted">${esc(bot(log.botA).name)} vs ${esc(bot(log.botB).name)} · same seed + bots = identical log</span>
  </div>`;
}

function botCard(log, botId, st, seatNow) {
  const b = bot(botId);
  const cur = st.current;
  const isWinner = cur && cur.winnerBot === botId;
  let bidText = "—", bidNote = "waiting for first order";
  if (cur) {
    const mine = cur.seat1Bot === botId
      ? { bid: cur.bid1, valid: cur.valid1, reason: cur.reason1 }
      : { bid: cur.bid2, valid: cur.valid2, reason: cur.reason2 };
    bidText = mine.bid === null ? "PASS" : "bid " + mine.bid;
    bidNote = mine.valid ? (isWinner ? "won · +" + cur.profit + " profit" : "valid, but beaten") : mine.reason;
  }
  const cap = st.capacity[botId];
  return `<div class="bot-card${isWinner ? " winner" : ""}">
    <div class="bot-glyph" style="background:${b.color}">${b.glyph}</div>
    <div class="bot-name">${esc(b.name)}</div>
    <div class="bot-tag">${esc(b.tagline)}</div>
    <span class="seat-badge">Seat ${seatNow}${seatNow === 1 ? " · tie priority" : ""}</span>
    <div class="score-big">${st.score[botId]}</div><div class="score-lbl">points · ${st.won[botId]} orders won</div>
    <div class="cap-bar"><div class="cap-fill" style="width:${(cap / START_CAPACITY) * 100}%;background:${b.color}"></div></div>
    <div class="muted"><strong>${cap}</strong> / ${START_CAPACITY} capacity left (this leg)</div>
    <div class="bid-chip">${bidText}<small>${esc(bidNote)}</small></div>
  </div>`;
}

function orderCard(log, st, step) {
  const cur = st.current, nxt = st.next;
  const focus = cur || nxt;
  if (!focus) {
    const w = log.winner ? bot(log.winner).name + " wins the duel" : "Draw";
    return `<div class="order-card"><h2>Duel finished</h2>
      <div class="order-nums"><div><div class="num">${log.totals[log.botA]}–${log.totals[log.botB]}</div><div class="cap">final total</div></div></div>
      <div class="verdict">🏆 ${esc(w)}${log.winner ? " by " + log.margin : ""}<br>
      <span class="why">Both legs played, seats swapped. Replay it from seed ${esc(log.seed)}.</span></div></div>`;
  }
  const verdict = cur
    ? (cur.winnerBot
        ? `🏆 ${esc(bot(cur.winnerBot).name)} takes order ${cur.order} · +${cur.profit} profit<br><span class="why">Why: ${esc(cur.why)}.</span>`
        : `∅ Nobody takes order ${cur.order}<br><span class="why">Why: ${esc(cur.why)}.</span>`)
    : `Next: leg ${focus.leg}, order ${focus.order}. Press play or step →`;
  return `<div class="order-card">
    <h2>Leg ${focus.leg} of 2 · Order ${focus.order} / 30</h2>
    <div class="muted">${focus.leg === 1 ? "Seats as chosen" : "Seats swapped — same 30 orders"} · step ${step} / 60</div>
    <div class="pips">${"▰".repeat(focus.size)}${"▱".repeat(5 - focus.size)}</div>
    <div class="order-nums">
      <div><div class="num">${focus.size}</div><div class="cap">capacity units</div></div>
      <div><div class="num">${focus.ceiling}</div><div class="cap">price ceiling</div></div>
      <div><div class="num">${focus.cost}</div><div class="cap">cost (3/unit)</div></div>
      <div><div class="num">${focus.ceiling - focus.cost}</div><div class="cap">max profit</div></div>
    </div>
    <div class="verdict">${verdict}</div>
  </div>`;
}

function timelineHtml(log, step, jumpFnName) {
  const rows = flatDuelRows(log);
  const ticks = rows.map((r, i) => {
    let cls = "tick";
    if (i < step) cls += r.winnerBot === log.botA ? " done-a" : r.winnerBot === log.botB ? " done-b" : " done-none";
    if (i === step - 1) cls += " now";
    return `<span class="${cls}" title="Leg ${r.leg} order ${r.order}" onclick="${jumpFnName}(${i + 1})">${r.order}</span>`;
  }).join("");
  return `<div class="muted"><strong>Leg 1</strong> (orders 1–30) then <strong>leg 2, seats swapped</strong> (31–60) · gold = ${esc(bot(log.botA).name)} · teal = ${esc(bot(log.botB).name)} · grey = nobody</div><div class="timeline">${ticks}</div>`;
}

function logTableHtml(log, step) {
  const rows = flatDuelRows(log).slice(0, Math.max(step, 1));
  const body = rows.map((r, i) => `<tr class="${i === step - 1 ? "now" : ""}">
    <td>L${r.leg} · #${r.order}</td><td>${r.size}</td><td>${r.ceiling}</td><td>${r.cost}</td>
    <td>${esc(bot(r.seat1Bot).name)}: ${r.bid1 ?? "pass"}${r.valid1 ? "" : " ✗"}</td>
    <td>${esc(bot(r.seat2Bot).name)}: ${r.bid2 ?? "pass"}${r.valid2 ? "" : " ✗"}</td>
    <td>${r.winnerBot ? `<span class="win">${esc(bot(r.winnerBot).name)} +${r.profit}</span>` : '<span class="muted">nobody</span>'}</td>
    <td style="text-align:left" class="muted">${esc(r.why)}</td></tr>`).join("");
  return `<h2 class="screen">Order log</h2><table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Cost</th>
    <th>Seat 1 bid</th><th>Seat 2 bid</th><th>Winner</th><th style="text-align:left">Why</th></tr></thead>
    <tbody>${body}</tbody></table>`;
}

function duelStageHtml(log, step, jumpFnName, giantHash) {
  const st = stateAtStep(log, step);
  const seatOfA = st.leg === 1 ? 1 : 2;
  return seedHashStrip(log, giantHash) +
    `<div class="duel-grid">${botCard(log, log.botA, st, seatOfA)}${orderCard(log, st, step)}${botCard(log, log.botB, st, 3 - seatOfA)}</div>` +
    `<div class="panel">${timelineHtml(log, step, jumpFnName)}</div>`;
}

// ---------- Arena ----------
function renderArenaControls() {
  $("arena-controls").innerHTML = `
    <label>Bot A<select id="arena-a">${botOptions(arena.a)}</select></label>
    <label>Bot B<select id="arena-b">${botOptions(arena.b)}</select></label>
    <label>Seed<input type="text" id="arena-seed" value="${esc(arena.seed)}" size="10"></label>
    <button class="action" id="arena-new">▶ New duel</button>
    <button class="ghost" id="arena-random">🎲 Random seed</button>
    <span class="transport">
      <button class="ghost" id="arena-back">⏮ Step back</button>
      <button class="action" id="arena-play">${arena.timer ? "⏸ Pause" : "▶ Play"}</button>
      <button class="ghost" id="arena-fwd">Step forward ⏭</button>
      <button class="ghost" id="arena-finish">⏩ Finish</button>
    </span>`;
  $("arena-new").onclick = () => { arena.a = $("arena-a").value; arena.b = $("arena-b").value;
    arena.seed = $("arena-seed").value.trim() || "1"; arena.step = 0; stopArena(); refreshArena(); };
  $("arena-random").onclick = () => { $("arena-seed").value = String(Math.floor(Math.random() * 900000) + 1000); $("arena-new").click(); };
  $("arena-back").onclick = () => { stopArena(); arena.step = Math.max(0, arena.step - 1); refreshArena(); };
  $("arena-fwd").onclick = () => { stopArena(); arena.step = Math.min(60, arena.step + 1); refreshArena(); };
  $("arena-finish").onclick = () => { stopArena(); arena.step = 60; refreshArena(); };
  $("arena-play").onclick = () => arena.timer ? (stopArena(), refreshArena()) : playArena();
}
function stopArena() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }
function playArena() {
  if (arena.step >= 60) arena.step = 0;
  arena.timer = setInterval(() => { arena.step++; if (arena.step >= 60) stopArena(); refreshArena(); }, 850);
  refreshArena();
}
window.arenaJump = (step) => { stopArena(); arena.step = step; refreshArena(); };
function refreshArena() {
  arena.log = runDuel(arena.seed, bot(arena.a), bot(arena.b));
  renderArenaControls();
  $("arena-stage").innerHTML = duelStageHtml(arena.log, arena.step, "arenaJump", false);
  $("arena-log").innerHTML = logTableHtml(arena.log, arena.step);
}

// ---------- Replay ----------
function renderReplayControls() {
  $("replay-controls").innerHTML = `
    <label>Bot A<select id="replay-a">${botOptions(replay.a)}</select></label>
    <label>Bot B<select id="replay-b">${botOptions(replay.b)}</select></label>
    <label>Seed<input type="text" id="replay-seed" value="${esc(replay.seed)}" size="10"></label>
    <button class="action" id="replay-load">↺ Load replay from seed</button>
    <span class="transport">
      <button class="ghost" id="replay-prev">◀ Prev order</button>
      <button class="ghost" id="replay-next">Next order ▶</button>
    </span>
    <span class="muted" id="replay-note">${replay.imported ? esc(replay.imported) : "Recomputed live from the seed — hash must match the original duel."}</span>`;
  $("replay-load").onclick = () => { replay.a = $("replay-a").value; replay.b = $("replay-b").value;
    replay.seed = $("replay-seed").value.trim() || "1"; replay.imported = null; replay.log = null; refreshReplay(); };
  $("replay-prev").onclick = () => { replay.step = Math.max(0, replay.step - 1); refreshReplay(); };
  $("replay-next").onclick = () => { replay.step = Math.min(60, replay.step + 1); refreshReplay(); };
}
window.replayJump = (step) => { replay.step = step; refreshReplay(); };
function refreshReplay() {
  if (!replay.log) replay.log = runDuel(replay.seed, bot(replay.a), bot(replay.b));
  renderReplayControls();
  const st = stateAtStep(replay.log, replay.step);
  const cur = st.current;
  const whyBox = cur ? `<div class="panel"><h2 class="screen">Why this order ended this way</h2>
    <p style="font-size:19px">Leg ${cur.leg}, order ${cur.order}: size ${cur.size}, ceiling ${cur.ceiling}, cost ${cur.cost}.
    ${esc(bot(cur.seat1Bot).name)} (seat 1) bid <strong>${cur.bid1 ?? "pass"}</strong> (${esc(cur.reason1)});
    ${esc(bot(cur.seat2Bot).name)} (seat 2) bid <strong>${cur.bid2 ?? "pass"}</strong> (${esc(cur.reason2)}).
    <strong>${esc(cur.why)}</strong>${cur.winnerBot ? ` — ${esc(bot(cur.winnerBot).name)} spends ${cur.size} capacity and earns ${cur.profit}.` : "."}</p>
    <input type="range" min="0" max="60" value="${replay.step}" oninput="replayJump(Number(this.value))">
    <div class="muted">Scrub all 60 orders (30 + 30 with seats swapped). Step ${replay.step} / 60.</div></div>` : "";
  $("replay-stage").innerHTML = duelStageHtml(replay.log, replay.step, "replayJump", true) + whyBox;
  $("replay-log").innerHTML = logTableHtml(replay.log, 60).replace(
    `<tr class="">`, `<tr class="">`).replace(
    new RegExp(`(<tr class=")([^"]*)("><td>L${cur ? cur.leg : 1} · #${cur ? cur.order : 1}</td>)`),
    `<tr class="now"><td>L${cur ? cur.leg : 1} · #${cur ? cur.order : 1}</td>`);
}

// ---------- Leaderboard ----------
const LEAGUE_SEEDS = [101, 202, 303, 404];
function computeLeagueTable() {
  const table = new Map(builtinBots.map((b) => [b.id,
    { bot: b, played: 0, w: 0, d: 0, l: 0, points: 0, score: 0, margin: 0 }]));
  const matrix = {};
  for (const x of builtinBots) { matrix[x.id] = {}; for (const y of builtinBots) matrix[x.id][y.id] = null; }
  for (let i = 0; i < builtinBots.length; i++) for (let j = i + 1; j < builtinBots.length; j++) {
    const x = builtinBots[i], y = builtinBots[j];
    let marginSum = 0;
    for (const seed of LEAGUE_SEEDS) {
      const log = runDuel(seed, x, y); // both seat orders inside: leg 1 + leg 2 swapped
      const tx = log.totals[x.id], ty = log.totals[y.id];
      marginSum += tx - ty;
      for (const [me, mine, theirs] of [[x, tx, ty], [y, ty, tx]]) {
        const row = table.get(me.id);
        row.played++; row.score += mine; row.margin += mine - theirs;
        if (mine > theirs) { row.w++; row.points += 3; }
        else if (mine === theirs) { row.d++; row.points += 1; }
        else row.l++;
      }
    }
    matrix[x.id][y.id] = marginSum / LEAGUE_SEEDS.length;
    matrix[y.id][x.id] = -marginSum / LEAGUE_SEEDS.length;
  }
  return { rows: [...table.values()].sort((p, q) => q.points - p.points || q.margin - p.margin), matrix };
}
function renderLeague() {
  const { rows, matrix } = computeLeagueTable();
  const duels = (builtinBots.length * (builtinBots.length - 1) / 2) * LEAGUE_SEEDS.length;
  $("league-head").innerHTML = `<h2 class="screen">🏆 Round-robin leaderboard</h2>
    <p class="muted" style="font-size:16px">Every pair meets on seeds ${LEAGUE_SEEDS.join(", ")} — ${duels} duels in all.
    Each duel plays the 30 orders twice with seats swapped, so both seat orders count.
    League points: 3 per win, 1 per draw. Fully deterministic: this table never changes.</p>`;
  $("league-table").innerHTML = `<table><thead><tr><th># Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
    <th>League pts</th><th>Avg score / duel</th><th>Avg margin</th></tr></thead><tbody>` +
    rows.map((r, i) => `<tr><td><span style="color:${r.bot.color}">●</span> <strong>${i + 1}. ${esc(r.bot.name)}</strong>
      <span class="muted">${esc(r.bot.tagline)}</span></td><td>${r.played}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td>
      <td><strong style="font-size:20px">${r.points}</strong></td><td>${(r.score / r.played).toFixed(1)}</td>
      <td class="${r.margin >= 0 ? "pos" : "neg"}">${(r.margin / r.played).toFixed(1)}</td></tr>`).join("") +
    `</tbody></table>`;
  $("league-matrix").innerHTML = `<h2 class="screen">Head-to-head average margin</h2>
    <p class="muted">Row bot's average duel margin against the column bot (both seat orders, ${LEAGUE_SEEDS.length} seeds).</p>
    <table class="matrix"><thead><tr><th></th>${builtinBots.map((b) => `<th>${esc(b.name)}</th>`).join("")}</tr></thead><tbody>` +
    builtinBots.map((x) => `<tr><td><strong>${esc(x.name)}</strong></td>` + builtinBots.map((y) => {
      const v = matrix[x.id][y.id];
      return v === null ? `<td class="muted">—</td>` : `<td class="${v >= 0 ? "pos" : "neg"}">${v > 0 ? "+" : ""}${v.toFixed(1)}</td>`;
    }).join("") + `</tr>`).join("") + `</tbody></table>`;
}

// ---------- Version comparison ----------
const versions = { x: params.get("x") || "taktik-v1", y: params.get("y") || "taktik",
  seed: Number(params.get("vseed") || 7000) };
function compareVersions(xId, yId, baseSeed) {
  const opponents = builtinBots.filter((b) => b.id !== xId && b.id !== yId).slice(0, 3);
  const seeds = [0, 1, 2, 3, 4, 5].map((k) => baseSeed + k);
  const perOpponent = [], changed = [];
  let xTotal = 0, yTotal = 0, xWins = 0, yWins = 0;
  for (const opp of opponents) {
    let xs = 0, ys = 0, osX = 0, osY = 0;
    for (const seed of seeds) {
      const logX = runDuel(seed, bot(xId), opp);
      const logY = runDuel(seed, bot(yId), opp);
      xs += logX.totals[xId]; ys += logY.totals[yId];
      osX += logX.totals[opp.id]; osY += logY.totals[opp.id];
      if (logX.winner === xId) xWins++;
      if (logY.winner === yId) yWins++;
      const rowsX = flatDuelRows(logX), rowsY = flatDuelRows(logY);
      rowsX.forEach((rx, i) => {
        const ry = rowsY[i];
        const cat = (r, me) => r.winnerBot === me ? "won +" + r.profit : r.winnerBot ? "lost" : "nobody";
        if (cat(rx, xId) !== cat(ry, yId)) changed.push({ opp: opp.name, seed, leg: rx.leg, order: rx.order,
          size: rx.size, ceiling: rx.ceiling, xResult: cat(rx, xId), yResult: cat(ry, yId) });
      });
    }
    xTotal += xs; yTotal += ys;
    perOpponent.push({ opp, xs, ys, osX, osY, diff: ys - xs });
  }
  return { opponents, seeds, perOpponent, changed, xTotal, yTotal, xWins, yWins };
}
function renderVersions() {
  $("versions-controls").innerHTML = `
    <label>Version X<select id="ver-x">${botOptions(versions.x)}</select></label>
    <label>Version Y<select id="ver-y">${botOptions(versions.y)}</select></label>
    <label>Base seed<input type="number" id="ver-seed" value="${versions.seed}"></label>
    <button class="action" id="ver-run">⇄ Compare on identical tasks</button>
    <span class="muted">Same 3 opponents, same 6 seeds each, both seat orders — only the version changes.</span>`;
  $("ver-run").onclick = () => { versions.x = $("ver-x").value; versions.y = $("ver-y").value;
    versions.seed = Number($("ver-seed").value || 7000); renderVersions(); };
  const r = compareVersions(versions.x, versions.y, versions.seed);
  const xName = bot(versions.x).name, yName = bot(versions.y).name;
  const diff = r.yTotal - r.xTotal;
  $("versions-stage").innerHTML = `<div class="panel"><h2 class="screen">${esc(xName)} → ${esc(yName)}: did the new version help?</h2>
    <div class="kpi-row">
      <div class="kpi"><div class="v">${r.xTotal}</div><div class="k">${esc(xName)} total · ${r.xWins} duel wins</div></div>
      <div class="kpi"><div class="v">${r.yTotal}</div><div class="k">${esc(yName)} total · ${r.yWins} duel wins</div></div>
      <div class="kpi"><div class="v ${diff >= 0 ? "pos" : "neg"}">${diff >= 0 ? "+" : ""}${diff}</div>
        <div class="k">difference (Y − X) over ${r.opponents.length * r.seeds.length} matched duels</div></div>
    </div>
    <table style="margin-top:14px"><thead><tr><th>Opponent (same seeds ${r.seeds[0]}–${r.seeds[r.seeds.length - 1]})</th>
      <th>${esc(xName)} score</th><th>opp vs X</th><th>${esc(yName)} score</th><th>opp vs Y</th><th>Diff Y−X</th></tr></thead><tbody>` +
    r.perOpponent.map((p) => `<tr><td><strong>${esc(p.opp.name)}</strong></td><td>${p.xs}</td><td>${p.osX}</td>
      <td>${p.ys}</td><td>${p.osY}</td><td class="${p.diff >= 0 ? "pos" : "neg"}"><strong>${p.diff >= 0 ? "+" : ""}${p.diff}</strong></td></tr>`).join("") +
    `</tbody></table></div>`;
  $("versions-changed").innerHTML = `<h2 class="screen">Orders where the result changed (${r.changed.length})</h2>
    <p class="muted">Identical order, identical opponent, identical seed — the version alone flipped these.</p>
    <table><thead><tr><th>Opponent</th><th>Seed</th><th>Leg · order</th><th>Size</th><th>Ceiling</th>
    <th>${esc(xName)} (X)</th><th>${esc(yName)} (Y)</th></tr></thead><tbody>` +
    r.changed.slice(0, 14).map((c) => `<tr class="changed"><td>${esc(c.opp)}</td><td>${c.seed}</td>
      <td>L${c.leg} · #${c.order}</td><td>${c.size}</td><td>${c.ceiling}</td><td>${esc(c.xResult)}</td>
      <td><strong>${esc(c.yResult)}</strong></td></tr>`).join("") + `</tbody></table>`;
}

// ---------- Developer ----------
function renderDeveloper() {
  const example = `function bid(state) {
  // state.order.size 1..5, state.order.ceiling 8..28
  // state.cost = 3 * size, state.capacity = units left
  if (state.maxProfit < 3) return null;      // pass
  if (state.ordersLeft <= 5) return state.cost + 1;
  return state.cost + Math.ceil(state.maxProfit * 0.4);
}`;
  $("developer-stage").innerHTML = `<div class="grid2">
    <div class="panel"><h2 class="screen">&lt;/&gt; Bot interface</h2>
      <p class="muted">A bot is a JavaScript function that receives only the visible state
      (order size, ceiling, own capacity — never the opponent's) and returns an integer bid or <code>null</code> to pass.</p>
      <pre class="code">${esc(describeBotInterface().join("\n"))}</pre>
      <h2 class="screen">Example bot</h2><pre class="code">${esc(example)}</pre>
      <p class="muted">To add a built-in bot, drop an object like the ones in <code>src/bots.js</code>
      into <code>builtinBots</code> — it joins the Arena, Replay, Leaderboard and comparison automatically.</p></div>
    <div class="panel"><h2 class="screen">Try your own bot, live</h2>
      <label class="muted"><strong>Name</strong> <input type="text" id="custom-name" value="MyBot"></label>
      <textarea class="code" id="custom-code" style="margin-top:10px">${esc(example)}</textarea>
      <p><button class="action" id="custom-load">Load bot into Arena</button> <span id="custom-msg" class="muted"></span></p>
      <h2 class="screen">Duel log: JSON export / import</h2>
      <p class="muted">Export the current Arena duel as a full JSON log (seed, both legs, every bid,
      hash). Import one back and it opens in Replay with its hash verified.</p>
      <p><button class="action" id="log-export">⬇ Export duel log JSON</button>
         <button class="ghost" id="log-copy">Copy JSON</button></p>
      <textarea class="code" id="log-import-text" placeholder="Paste a duel log JSON here, or choose a file below…"></textarea>
      <p><input type="file" id="log-import-file" accept=".json,application/json">
         <button class="action" id="log-import">Import into Replay</button> <span id="log-msg" class="muted"></span></p>
    </div></div>`;
  $("custom-load").onclick = () => {
    try {
      const b = makeCustomBot($("custom-name").value, $("custom-code").value);
      const i = customBots.findIndex((c) => c.id === b.id);
      if (i >= 0) customBots[i] = b; else customBots.push(b);
      arena.a = b.id; arena.step = 0; refreshArena(); showView("arena");
    } catch (err) { $("custom-msg").textContent = "⚠ " + err.message; }
  };
  $("log-export").onclick = () => {
    const blob = new Blob([exportDuelLogJson(arena.log)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-duel-seed-${arena.log.seed}-${shortLogHash(arena.log)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
  };
  $("log-copy").onclick = async () => { await navigator.clipboard.writeText(exportDuelLogJson(arena.log));
    $("log-msg").textContent = "Copied ✓"; };
  $("log-import-file").onchange = async (e) => {
    if (e.target.files[0]) $("log-import-text").value = await e.target.files[0].text();
  };
  $("log-import").onclick = () => {
    try {
      const { log, hashOk } = importDuelLogJson($("log-import-text").value);
      replay.log = log; replay.a = log.botA; replay.b = log.botB; replay.seed = log.seed; replay.step = 17;
      replay.imported = hashOk ? `Imported log verified ✓ hash #${shortLogHash(log)} matches its contents.`
        : "⚠ Imported, but hash does NOT match contents — log was edited.";
      refreshReplay(); showView("replay");
    } catch (err) { $("log-msg").textContent = "⚠ " + err.message; }
  };
}

// ---------- Tabs / boot ----------
function showView(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
}
document.querySelectorAll(".tab").forEach((t) => t.onclick = () => showView(t.dataset.view));
refreshArena();
refreshReplay();
renderLeague();
renderVersions();
renderDeveloper();
showView(params.get("view") || "arena");
