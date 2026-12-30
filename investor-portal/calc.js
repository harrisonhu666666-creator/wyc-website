/* Every sum on the investor dashboard, in one place. No page code and no data in here.
   Tested by tests/calc.test.mjs (node --test tests/).

   What goes in
     moves   money in and out: { kind:'in'|'out', fund_id, amount, moved_on, unlock_on }
     values  recorded account values: { fund_id, value_on, value }
             A value is the end of that day, including any money that moved that day.
   Rules
     - Gain = value − money in + money out. A deposit is never a gain.
     - Profit on a locked deposit is locked too, until that deposit unlocks.
     - Nothing is invented: between two recorded values the only thing added is money that really moved.
     - A month gets a return only when it has a value near its start and its end. A longer or shorter stretch keeps its own dates.
     - Return is time-weighted: worked out between each pair of recorded values, then multiplied together.
       Money that moves between two values counts for the days it was there (Modified Dietz): money added from
       the start of its day, money taken out until the end of its day.
     - If most of the money was there for only a small part of the time, that would turn a small gain into a huge
       percentage. The return is then worked out on the most money there was, and is never below −100%. */
(function(root, make){
  const api = make();
  if(typeof module === 'object' && module.exports) module.exports = api; else root.WYC_CALC = api;
})(typeof self !== 'undefined' ? self : this, function(){
'use strict';

const DAY = 86400000, NEAR = 4;                            // how many days from a month's end a value may be and still close that month
const toDay = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
const toIso = (day) => new Date(day * DAY).toISOString().slice(0, 10);
const monthOf = (day) => { const d = new Date(day * DAY); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const monthEnd = (m) => Math.round(Date.UTC(Math.floor(m / 12), (m % 12) + 1, 0) / DAY);
const cents = (n) => Math.round(n * 100) / 100;
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

function addMonths(iso, n){
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();   // 30 Nov + 3 months = 28 Feb
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

// What one fund is worth on a day: the last recorded value, plus money moved since.
function fundAt(f, day){
  let base = 0, from = -Infinity;
  for(const v of f.values){ if(v.day > day) break; base = v.value; from = v.day; }
  for(const m of f.moves) if(m.day > from && m.day <= day) base = Math.max(0, base + m.net);   // one move at a time: an emptied fund starts again from 0
  return cents(base);
}

/* What each deposit in one fund has grown to by `today`. The parts always add up to the fund's value. Money taken out
   comes from unlocked deposits first, then from the one that unlocks soonest.
   Between two recorded values nobody knows on which day the account grew, and that changes the split when money moved
   in between. So the simple cases are worked out (all the growth before, between or after the moves) and the one that
   leaves the least unlocked is kept. This is still an estimate: if the account both fell and rose in between, the true
   amount can be lower. Only a value recorded on the day the money moves makes the split exact. */
function deposits(f, today){
  const lastRec = f.values.length ? f.values[f.values.length - 1].day : -Infinity, total = (lots) => sum(lots, (l) => l.value), open = (lots) => sum(lots, (l) => l.unlock <= today ? l.value : 0);
  const days = [...new Set([...f.values.map((v) => v.day), ...f.moves.map((m) => m.day)])].filter((d) => d <= today && (d > lastRec || f.values.some((v) => v.day === d))).sort((a, b) => a - b);
  const apply = (lots, m) => {
    if(m.net > 0){ lots.push({ move: m, unlock: m.unlock_on ? toDay(m.unlock_on) : -Infinity, value: m.net }); return; }
    let left = -m.net; for(const l of lots.slice().sort((a, b) => a.unlock - b.unlock || a.move.day - b.move.day)){ const take = Math.min(left, l.value); l.value -= take; left -= take; }
  };
  const when = (m) => m.net > 0 ? m.day - 1 : m.day;                                    // in at the start of its day, out at the end of it
  let lots = [], from = -Infinity;
  for(const day of days){
    const flows = f.moves.filter((m) => m.day > from && m.day <= day).sort((a, b) => when(a) - when(b)), v1 = fundAt(f, day), at = [from, ...flows.map(when), day], all = sum(flows, (m) => m.net); let best = null, sofar = 0;
    for(let k = 0; k <= flows.length; k++){                                             // all the growth between move k and the next one
      if(k) sofar += flows[k - 1].net;
      if(at[k + 1] <= at[k]) continue;
      const now = lots.map((l) => ({ ...l })); flows.slice(0, k).forEach((m) => apply(now, m));
      const held = total(now), need = v1 - (all - sofar); if(held <= 0 || need < 0) continue;
      now.forEach((l) => { l.value *= need / held; }); flows.slice(k).forEach((m) => apply(now, m));
      if(Math.abs(total(now) - v1) < 0.01 && (!best || open(now) < open(best))) best = now;
    }
    if(!best){                                                                          // the numbers fit none of these: share it out by size
      best = lots; flows.forEach((m) => apply(best, m)); const held = total(best);
      if(held > 0) best.forEach((l) => { l.value *= v1 / held; }); else if(v1 > 0 && best.length) best.reduce((a, b) => b.unlock > a.unlock ? b : a).value = v1;
    }
    lots = best; from = day;
  }
  return lots;
}

// Return over one stretch, from the end of day `from` to the end of day `to`. flows: [{day, net}], in date order, with from < day <= to.
function stretch(v0, v1, from, to, flows){
  const net = sum(flows, (m) => m.net), gain = cents(v1 - v0 - net);
  if(v0 <= 0 && flows.length) from = Math.min(...flows.map((m) => m.day)) - 1;   // money only starts working when it arrives
  if(v1 <= 0 && flows.length) to = Math.max(...flows.map((m) => m.day));         // and stops when the last of it leaves
  let run = v0, most = v0;
  for(const m of flows){ run += m.net; most = Math.max(most, run); }
  let base = v0 + sum(flows, (m) => m.net * (to - m.day + (m.net > 0 ? 1 : 0)) / (to - from));
  if(base < most / 2 || gain < -base) base = most;
  return { gain, net: cents(net), r: base > 0 ? gain / base : 0 };
}
const chain = (list) => list.reduce((p, x) => p * (1 + x.r), 1) - 1;

function account(input){
  const today = toDay(input.today);
  const moves = input.moves.map((m) => ({ ...m, amount: +m.amount, day: toDay(m.moved_on), net: (m.kind === 'out' ? -1 : 1) * +m.amount }))
    .filter((m) => m.day <= today && m.amount > 0).sort((a, b) => a.day - b.day || b.net - a.net);
  if(!moves.length) return { state: 'empty', moves: [], funds: [], series: [], stretches: [], months: [], value: 0, put: 0, out: 0, gain: 0, locked: 0, free: 0, unlocks: [] };

  const first = moves[0].day, funds = [];
  for(const id of [...new Set(moves.map((m) => m.fund_id))]){
    const mine = moves.filter((m) => m.fund_id === id);
    funds.push({ id, moves: mine, values: input.values.filter((v) => v.fund_id === id).map((v) => ({ day: toDay(v.value_on), value: +v.value }))
      .filter((v) => v.day >= mine[0].day && v.day <= today).sort((a, b) => a.day - b.day) });
  }
  const recorded = [...new Set(funds.flatMap((f) => f.values.map((v) => v.day)))].sort((a, b) => a - b);
  const lastRec = recorded.length ? recorded[recorded.length - 1] : null;
  const at = (day) => cents(sum(funds, (f) => fundAt(f, day)));
  // Everything was taken out and new money came later: the account was worth 0 in between, and that is known too.
  const emptied = moves.filter((m, i) => m.net < 0 && i + 1 < moves.length && moves[i + 1].net > 0 && moves[i + 1].day > m.day && at(m.day) === 0 && !recorded.some((d) => d >= m.day && d < moves[i + 1].day)).map((m) => m.day);

  // Points on the chart: the first deposit, every recorded value, and money that moved after the last value.
  const days = [...new Set([first, ...recorded, ...emptied, ...moves.filter((m) => lastRec === null || m.day > lastRec).map((m) => m.day)])].sort((a, b) => a - b);
  const series = days.map((day) => ({ day, value: at(day), recorded: recorded.includes(day) || emptied.includes(day), dot: false }));
  // Dots mark when the investor was told: the first deposit, the last recorded value of each month, and the latest one.
  series.forEach((p) => { const i = recorded.indexOf(p.day); p.dot = p.day === first || (i >= 0 && (i === recorded.length - 1 || monthOf(recorded[i + 1]) !== monthOf(p.day))); });

  const stretches = [];
  series.forEach((p, i) => {
    const q = series[i - 1], flows = moves.filter((m) => m.day <= p.day && (!q || m.day > q.day));
    stretches.push({ ...stretch(q ? q.value : 0, p.value, q ? q.day : p.day, p.day, flows), at: p.day, recorded: p.recorded });
  });

  /* Rows of the month table, cut at recorded values. A row is a month only when the account has a value within
     NEAR days of both the start and the end of that month (the first deposit counts as a value). Anything else keeps
     its own dates, m is null, and it is never counted or averaged as a month. */
  const lastDay = series[series.length - 1].day, now = monthOf(today), near = (day, m) => Math.abs(day - monthEnd(m)) <= NEAR;
  // With two funds, a day only counts when every fund that holds money has a value close to it.
  const fresh = (f, day) => fundAt(f, day) === 0 || f.values.some((v) => v.day <= day && v.day >= day - NEAR) || f.moves.some((m) => m.net > 0 && m.day <= day && m.day >= day - NEAR && fundAt(f, m.day - 1) === 0);
  const marks = series.filter((p) => (p.recorded || p.day === first) && funds.every((f) => fresh(f, p.day))).map((p) => p.day), cuts = [first, ...emptied];
  for(let m = monthOf(first) - 1; m <= monthOf(lastDay); m++){
    const close = monthEnd(m), late = (d) => moves.some((x) => x.day > close && x.day <= d) ? 9 : 0;   // rather not a day that already holds next month's money
    const best = marks.filter((d) => near(d, m)).sort((a, b) => Math.abs(a - close) + late(a) - Math.abs(b - close) - late(b) || a - b)[0]; if(best === undefined) continue;
    const next = recorded.find((d) => d > best) ?? Infinity;                             // money that moved after that value but before the month ended stays in its month
    cuts.push(Math.max(best, ...moves.filter((x) => x.day <= close && x.day < next).map((x) => x.day)));
  }
  if(lastRec !== null && monthOf(lastRec) !== monthOf(lastDay)) cuts.push(lastRec);
  cuts.push(lastDay);
  const ends = [...new Set(cuts)].filter((d) => d > first).sort((a, b) => a - b), months = [];
  if(!ends.length) ends.push(first);
  let begin = first, valued = first;                         // where this row starts, and the last day with a known value (ETH is compared from there)
  ends.forEach((end, i) => {
    const inside = (day) => day <= end && (i ? day > begin : true), list = stretches.filter((s) => inside(s.at)), mine = moves.filter((x) => inside(x.day));
    const start = i ? at(begin) : 0, close = at(end), net = cents(sum(mine, (x) => x.net)), known = list.filter((s) => s.recorded || s.gain);   // taking out more than the last value also shows a gain
    const starts = near(begin, monthOf(begin)) ? monthOf(begin) + 1 : near(begin, monthOf(begin) - 1) ? monthOf(begin) : null;   // the month that begins here
    const open = monthOf(end) === now && (starts === now || (!i && monthOf(first) === now)), whole = !open && starts !== null && starts < now && near(end, starts), to = known.length ? Math.max(...known.map((s) => s.at)) : valued;
    months.push({ m: open ? now : whole ? starts : null, open, whole, start, in: cents(sum(mine.filter((x) => x.net > 0), (x) => x.net)), out: cents(-sum(mine.filter((x) => x.net < 0), (x) => x.net)), net,
      gain: cents(close - start - net), end: close, r: known.length ? chain(list) : null, from: valued, to, first: begin, last: end });
    begin = end; valued = to;
  });

  // This week: against the value about 7 days before the last one. If the last one is old, it is no longer "this week".
  let week = null;
  if(lastRec !== null){
    const back = series.filter((p) => p.day <= lastRec - 5 && (p.recorded || p.day === first));
    let from = back.length ? back.reduce((b, p) => Math.abs(p.day - (lastRec - 7)) <= Math.abs(b.day - (lastRec - 7)) ? p : b).day : first;
    const list = stretches.filter((s) => s.at > from && s.at <= lastRec), gap = lastRec - from;
    if(!list.length || !back.length) list.unshift(...stretches.filter((s) => s.at === from));
    week = { from, to: lastRec, gain: cents(sum(list, (s) => s.gain)), r: chain(list), kind: !back.length ? 'first' : gap <= 9 && today - lastRec <= 9 ? 'week' : 'longer' };
  }

  const put = cents(sum(moves.filter((m) => m.net > 0), (m) => m.net)), out = cents(-sum(moves.filter((m) => m.net < 0), (m) => m.net));
  const value = series[series.length - 1].value;
  const held = [];                                         // deposits still locked. The profit on a locked deposit is locked with it
  const outFunds = funds.map((f) => {
    const v = fundAt(f, today), mine = deposits(f, today).filter((l) => l.unlock > today && l.value >= 0.005), locked = Math.min(v, cents(sum(mine, (l) => l.value))); held.push(...mine);
    return { id: f.id, value: v, asOf: f.values.length ? f.values[f.values.length - 1].day : null, share: value > 0 ? v / value : 0, locked: cents(locked), free: cents(v - locked) };
  });
  const gain = cents(value - put + out);
  return {
    state: lastRec === null ? 'waiting' : 'live',
    moves, series, stretches, months, week, value, put, out, gain, gainPct: put > 0 ? gain / put : 0,
    first, updated: lastRec, funds: outFunds, twr: chain(stretches), worst: worstFall(stretches.map((s) => s.r)),
    locked: cents(sum(outFunds, (f) => f.locked)), free: cents(sum(outFunds, (f) => f.free)),
    unlocks: held.map((l) => ({ day: l.unlock, amount: l.move.net, value: cents(l.value), fund_id: l.move.fund_id })).sort((a, b) => a.day - b.day)
  };
}

// The biggest drop from a high to a later low. Given the return between every two recorded values, so a fall inside a month counts too.
function worstFall(rs){
  let v = 1, top = 1, w = 0;
  for(const r of rs){ v *= 1 + r; top = Math.max(top, v); w = Math.min(w, v / top - 1); }
  return w;
}

/* ETH prices are asked for from one fixed day, 1,000 days at a time, so every investor's request is the same and
   says nothing about when they joined. An account older than this simply shows no ETH comparison. */
const ETH_FROM = toDay('2024-01-01');
function ethPages(today){ const out = []; for(let d = ETH_FROM; d <= today; d += 1000) out.push(d); return out; }

// ETH over exactly the same days as the account. prices: Map(day → close in USDT).
function eth(acc, prices){
  const at = (day) => { for(let d = day; d > day - 4; d--) if(prices.has(d)) return prices.get(d); return null; };
  const move = (a, b) => { const x = at(a), y = at(b); return x && y ? y / x - 1 : null; };
  if(acc.state !== 'live' || !at(acc.first) || !at(acc.updated)) return null;
  const line = [];                                         // the same money, moved on the same days, but held in ETH
  let units = 0;
  for(let d = acc.first; d <= acc.series[acc.series.length - 1].day; d++){
    const p = at(d); if(!p) return null;
    const before = units * p;
    for(const m of acc.moves) if(m.day === d) units = Math.max(0, units + m.net / p);
    line.push({ day: d, before, value: units * p });
  }
  const months = acc.months.map((m) => m.r === null ? null : m.to === m.from ? 0 : move(m.from, m.to));
  const known = acc.series.filter((p) => p.recorded || p.day === acc.first).map((p) => p.day);   // the same days the account's own fall is measured on
  const done = acc.months.map((m, i) => ({ r: m.r, e: months[i], whole: m.whole })).filter((x) => x.whole && x.r !== null && x.e !== null);
  const side = (list) => list.length ? { n: list.length, me: sum(list, (x) => x.r) / list.length, eth: sum(list, (x) => x.e) / list.length } : null;
  return { line, months, total: move(acc.first, acc.updated), week: move(acc.week.from, acc.week.to), worst: worstFall(known.slice(1).map((d, i) => move(known[i], d) || 0)),
    up: side(done.filter((x) => x.e > 0)), down: side(done.filter((x) => x.e < 0)) };
}

/* Smooth line through real points: monotone cubic, so it never goes above or below the points it joins.
   The curve runs through the account without its money moves, and each move is then added as a straight step
   on its own day, so a deposit can never look like growth.
   Returns pieces of { c:[x0,y0, x1,y1, x2,y2, x3,y3] } (a curve) and { step:{day,a,b,net,moves} }. x is the day, y is dollars. */
function curve(points, moves){
  const n = points.length, netTo = (day, incl) => sum(moves.filter((m) => incl ? m.day <= day : m.day < day), (m) => m.net);
  const X = points.map((p) => p.day), P = points.map((p) => p.value - netTo(p.day, true)), t = tangents(X, P), out = [];
  for(let i = 0; i < n - 1; i++){
    const h = X[i + 1] - X[i];
    let seg = [X[i], P[i], X[i] + h / 3, P[i] + t[i] * h / 3, X[i + 1] - h / 3, P[i + 1] - t[i + 1] * h / 3, X[i + 1], P[i + 1]];
    let net = netTo(X[i], true);
    const inside = [...new Set(moves.filter((m) => m.day > X[i] && m.day <= X[i + 1]).map((m) => m.day))].sort((a, b) => a - b);
    for(const day of inside){
      let [a, b] = day < X[i + 1] ? split(seg, (day - seg[0]) / (seg[6] - seg[0])) : [seg, null];   // x is even along each piece, so this is exact
      out.push({ c: a.map((v, k) => k % 2 ? v + net : v) });
      const today = moves.filter((m) => m.day === day), add = sum(today, (m) => m.net), y = a[7] + net;
      out.push({ step: { day, a: y, b: y + add, net: add, moves: today } });
      net += add; seg = b;
      if(!seg) break;
    }
    if(seg) out.push({ c: seg.map((v, k) => k % 2 ? v + net : v) });
  }
  return out;
}
function tangents(x, y){
  const n = x.length, h = [], m = [], t = new Array(n).fill(0);
  if(n < 2) return t;
  for(let i = 0; i < n - 1; i++){ h[i] = x[i + 1] - x[i]; m[i] = (y[i + 1] - y[i]) / h[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for(let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / m[i - 1] + (h[i] + 2 * h[i - 1]) / m[i]);
  return t;
}
function split(c, t){
  const mix = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const p = [[c[0], c[1]], [c[2], c[3]], [c[4], c[5]], [c[6], c[7]]];
  const a = mix(p[0], p[1]), b = mix(p[1], p[2]), d = mix(p[2], p[3]), e = mix(a, b), f = mix(b, d), g = mix(e, f);
  return [[...p[0], ...a, ...e, ...g], [...g, ...f, ...d, ...p[3]]];
}

// Round axis lines around the numbers, with room at the top for the value label.
function axis(values, headroom){
  const lo0 = Math.min(...values), hi0 = Math.max(...values), span = Math.max(hi0 - lo0, hi0 * 0.02, 1);
  let step = 1;
  for(let p = 1; ; p *= 10){ const s = [1, 2, 2.5, 5].map((k) => k * p).find((k) => span / k <= 4.2); if(s){ step = s; break; } }
  const lo = Math.max(0, Math.floor((lo0 - span * 0.06) / step) * step), hi = Math.ceil((hi0 + span * headroom) / step) * step;
  const ticks = []; for(let i = 0; lo + i * step <= hi + step / 1e6; i++) ticks.push(lo + i * step);
  return { lo, hi, step, ticks };
}

// An axis that hugs the values, so movement is easy to see: a little room below and above, and up to 6 round labels inside it.
function closeAxis(values){
  const lo0 = Math.min(...values), hi0 = Math.max(...values), span = Math.max(hi0 - lo0, hi0 * 0.02, 20), lo = Math.max(0, lo0 - span * 0.06), hi = hi0 + span * 0.1;
  let step = 1;
  for(let p = 1; ; p *= 10){ const s = [1, 2, 2.5, 5].map((k) => k * p).find((k) => (hi - lo) / k <= 5.5); if(s){ step = s; break; } }
  const ticks = []; for(let i = Math.ceil(lo / step - 1e-9); i * step <= hi; i++) ticks.push(i * step);
  return { lo, hi, step, ticks };
}

// Working days (weekends and US federal holidays skipped), for "the statement arrives by".
function holidays(y){
  const nth = (m, wd, n) => { const f = new Date(Date.UTC(y, m, 1)).getUTCDay(); return Date.UTC(y, m, 1 + (wd - f + 7) % 7 + (n - 1) * 7) / DAY; };
  const lastMon = (m) => { const l = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m + 1, 0) / DAY - (l.getUTCDay() + 6) % 7; };
  const fixed = (m, d) => { const t = Date.UTC(y, m, d) / DAY, w = new Date(t * DAY).getUTCDay(); return w === 6 ? t - 1 : w === 0 ? t + 1 : t; };
  return new Set([fixed(0, 1), nth(0, 1, 3), nth(1, 1, 3), lastMon(4), fixed(5, 19), fixed(6, 4), nth(8, 1, 1), nth(9, 1, 2), fixed(10, 11), nth(10, 4, 4), fixed(11, 25)]);
}
function workingDay(m, n){                                 // the n-th working day of month m
  let day = monthEnd(m - 1), off = holidays(Math.floor(m / 12));
  while(n > 0){ day++; const w = new Date(day * DAY).getUTCDay(); if(w !== 0 && w !== 6 && !off.has(day)) n--; }
  return day;
}

/* Check one typed value before it is saved. Returns { change, problem, warn }.
   problem = cannot be saved. warn = looks unusual, save only after a second look.
   'moved' = money moved since the value before, and this value fits better if some of that money is left out. */
function checkValue(input, limit = 0.1){
  const { value, on, today } = input, day = toDay(on);
  const moves = input.moves.map((m) => ({ day: toDay(m.moved_on), net: (m.kind === 'out' ? -1 : 1) * +m.amount })).sort((a, b) => a.day - b.day);
  const values = input.values.map((v) => ({ day: toDay(v.value_on), value: +v.value })).sort((a, b) => a.day - b.day);
  if(!(value >= 0) || !isFinite(value)) return { problem: 'Enter a number, such as 25000.' };
  if(day > toDay(today)) return { problem: 'That date is in the future.' };
  if(!moves.length || day < moves[0].day) return { problem: 'No money was in this fund on that date.' };
  const before = values.filter((v) => v.day < day), same = values.find((v) => v.day === day), later = values.some((v) => v.day > day);
  const expect = fundAt({ moves, values: before }, day), change = expect > 0 ? value / expect - 1 : null, warn = [];
  const from = before.length ? before[before.length - 1].day : -Infinity, since = moves.filter((m) => m.day > from && m.day <= day);
  const without = [...since.map((m) => m.net), sum(since, (m) => m.net)].map((n) => expect - n).filter((n) => n > 0 && Math.abs(n - expect) >= 0.01);   // what it would be with one move, or all of them, not counted
  if(without.some((n) => Math.abs(value - n) <= Math.min(Math.abs(value - expect), Math.abs(n - expect)))) warn.push('moved');
  if(change !== null && Math.abs(change) > limit) warn.push('jump');
  if(change === null && value > 0) warn.push('empty');
  if(same && same.value !== value) warn.push('replaces');
  if(later) warn.push('older');
  return { change, expect, since, replaces: same ? same.value : null, warn };
}

// A typed amount: 29595, 29,595.35 or $29,595.35. Anything unclear (such as 25,00) is refused, not guessed.
function readMoney(text){
  const t = String(text).trim().replace(/^\$\s*/, '');
  return /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(t) ? +t.replace(/,/g, '') : null;
}

return { readMoney, toDay, toIso, monthOf, monthEnd, addMonths, account, eth, ethPages, curve, axis, closeAxis, workingDay, checkValue, worstFall };
});
