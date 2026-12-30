// Every sum on the investor dashboard. Run: node --test tests/
// All people, dates and amounts here are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../investor-portal/calc.js');

const mv = (moved_on, amount, fund_id = 'a', unlock_on = null, kind = 'in') => ({ kind, fund_id, amount, moved_on, unlock_on });
const val = (value_on, value, fund_id = 'a') => ({ fund_id, value_on, value });
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const acc = (today, moves, values) => { const a = C.account({ today, moves, values }); check(a); return a; };
// True for every account, whatever happened in it.
function check(a){
  if(a.state === 'empty') return;
  near(a.gain, a.value - a.put + a.out, 0.011);
  near(a.locked + a.free, a.value, 0.011);
  near(a.months.reduce((s, m) => s + m.gain, 0), a.gain, 0.011);
  near(a.stretches.reduce((s, m) => s + m.gain, 0), a.gain, 0.011);
  near(a.months.reduce((p, m) => p * (1 + (m.r ?? 0)), 1) - 1, a.twr, 1e-9);
  a.months.forEach((m, i) => { near(m.start + m.net + m.gain, m.end, 0.011); if(i) near(m.start, a.months[i - 1].end, 0.011); });
}

test('one deposit that grows', () => {
  const a = acc('2026-12-30', [mv('2026-11-02', 10000)], [val('2026-11-30', 10500), val('2026-12-21', 10395), val('2026-12-28', 10602.9)]);
  assert.equal(a.state, 'live'); assert.equal(a.value, 10602.9); assert.equal(a.gain, 602.9);
  near(a.gainPct, 0.06029); near(a.twr, 0.06029);
  near(a.months[0].r, 0.05); near(a.months[1].r, 10602.9 / 10500 - 1);
  assert.equal(a.week.kind, 'week'); near(a.week.r, 0.02); assert.equal(a.week.gain, 207.9);
  near(a.worst, -0.01);                                                      // the dip in the middle of December
});

test('overall loss', () => {
  const a = acc('2026-12-30', [mv('2026-10-01', 20000)], [val('2026-10-31', 19000), val('2026-11-30', 17100), val('2026-12-28', 18000)]);
  assert.equal(a.gain, -2000); near(a.gainPct, -0.1); near(a.twr, -0.1); near(a.worst, 0.95 * 0.9 - 1);
});

test('first week: one value only, compared with the deposit', () => {
  const a = acc('2026-12-30', [mv('2026-12-22', 5000)], [val('2026-12-28', 5050)]);
  assert.equal(a.gain, 50); near(a.twr, 0.01); assert.equal(a.week.kind, 'week'); near(a.week.r, 0.01);
  const b = acc('2026-12-30', [mv('2026-12-26', 5000)], [val('2026-12-28', 5050)]);
  assert.equal(b.week.kind, 'first'); near(b.week.r, 0.01); assert.equal(b.week.gain, 50);
});

test('a value on the day of the first deposit', () => {
  const a = acc('2026-12-30', [mv('2026-12-28', 5000)], [val('2026-12-28', 4990)]);
  assert.equal(a.gain, -10); near(a.twr, -0.002); near(a.week.r, -0.002); assert.equal(a.week.gain, -10);
});

test('no data yet: nothing, or money in but no value', () => {
  assert.equal(acc('2026-12-30', [], []).state, 'empty');
  const a = acc('2026-12-30', [mv('2026-12-29', 7000)], []);
  assert.equal(a.state, 'waiting'); assert.equal(a.value, 7000); assert.equal(a.gain, 0); assert.equal(a.week, null); assert.equal(a.months[0].r, null);
});

test('money dated in the future is not counted', () => {
  assert.equal(acc('2026-12-30', [mv('2027-01-04', 7000)], []).state, 'empty');
});

test('mid-month deposit is not profit', () => {
  // 10,000 grows 2% to 10,200; 5,000 arrives; the lot grows 1%.
  const a = acc('2026-12-30', [mv('2026-11-02', 10000), mv('2026-11-16', 5000)], [val('2026-11-16', 15200), val('2026-11-30', 15352)]);
  assert.equal(a.gain, 352); near(a.twr, (1 + 200 / (10000 + 5000 / 14)) * 1.01 - 1);   // the 5,000 was there for the last of 14 days
  assert.equal(a.months[0].in, 15000); assert.equal(a.months[0].gain, 352);
});

test('deposit between two values counts only for the days it was there', () => {
  const a = acc('2026-12-30', [mv('2026-12-01', 10000), mv('2026-12-11', 7000)], [val('2026-12-07', 10000), val('2026-12-14', 17130)]);
  near(a.twr, 130 / (10000 + 7000 * 4 / 7)); assert.equal(a.gain, 130);
});

test('big moves never give an absurd return', () => {
  const r = (moves, values) => acc('2026-12-30', moves, values).stretches.at(-1).r, out = (d, n) => mv(d, n, 'a', null, 'out');
  for(const from of ['2026-12-14', '2026-12-08']){                          // 50,000 arrives beside 1,000 on the day of the next value
    near(r([mv('2026-12-01', 1000), mv('2026-12-15', 50000)], [val(from, 1000), val('2026-12-15', 49500)]), -1500 / 51000);
    near(r([mv('2026-12-01', 1000), mv('2026-12-15', 50000)], [val(from, 1000), val('2026-12-15', 51400)]), 400 / 51000);
  }
  near(r([mv('2026-12-01', 25000), mv('2026-12-15', 25000)], [val('2026-12-14', 25000), val('2026-12-15', 51000)]), 0.02);
  near(r([mv('2026-12-01', 10000), out('2026-12-15', 9000)], [val('2026-12-14', 10000), val('2026-12-21', 1300)]), 0.03);
  near(r([mv('2026-12-01', 10000), out('2026-12-08', 10500)], [val('2026-12-07', 10000), val('2026-12-17', 100)]), 0.06);
  near(r([mv('2026-12-01', 10000), mv('2026-12-14', 10000)], [val('2026-12-07', 10000), val('2026-12-14', 0)]), -1);   // all of it lost
});

test('any mix of moves: a return is never below −100%, and gains add up', () => {
  let n = 7; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647, day = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  for(let k = 0; k < 3000; k++){
    const moves = [mv(day(0), 100 + Math.round(rnd() * 5e4))], values = [];
    for(let i = 1; i < 60; i++){ if(rnd() < 0.08) moves.push(mv(day(i), 1 + Math.round(rnd() * 9e4), rnd() < 0.3 ? 'b' : 'a', null, rnd() < 0.5 ? 'in' : 'out')); if(rnd() < 0.2) values.push(val(day(i), Math.round(rnd() * 8e4))); }
    moves.forEach((x) => { if(x.kind === 'in' && rnd() < 0.5) x.unlock_on = day(40 + Math.round(rnd() * 60)); });
    const a = acc(day(60), moves, values);
    assert.ok(a.stretches.every((s) => Number.isFinite(s.r) && s.r >= -1) && a.twr >= -1 && a.worst >= -1 && a.value >= 0 && a.free >= 0 && a.locked >= 0 && a.free <= a.value + 0.01 && a.funds.every((f) => f.free >= 0 && f.locked >= 0 && f.free <= f.value), JSON.stringify({ moves, values }));
    near(a.stretches.reduce((t, s) => t + s.gain, 0), a.gain, 0.02); near(a.months.reduce((t, m) => t + m.gain, 0), a.gain, 0.02);
  }
});

test('everything taken out, then new money: it starts again from zero', () => {
  const moves = [mv('2026-09-01', 10000), mv('2026-11-04', 12000, 'a', null, 'out'), mv('2026-12-29', 2000)];
  const a = acc('2026-12-30', moves, [val('2026-10-31', 10400)]); assert.equal(a.value, 2000); assert.equal(a.free, 2000); assert.equal(a.gain, 2000);
  const b = acc('2026-12-30', moves, [val('2026-10-31', 10400), val('2026-12-30', 2020)]); near(b.months.at(-1).r, 0.01); assert.equal(b.months.at(-1).gain, 20); near(b.months.at(-2).r, 1600 / 10400);
  assert.equal(C.checkValue({ value: 2020, on: '2026-12-30', today: '2026-12-30', moves, values: [val('2026-10-31', 10400)] }).expect, 2000);
});

test('an old last value is not called this week', () => {
  const v = [val('2026-11-21', 10000), val('2026-11-28', 10500)];
  assert.equal(acc('2026-11-30', [mv('2026-11-01', 10000)], v).week.kind, 'week'); assert.equal(acc('2026-12-30', [mv('2026-11-01', 10000)], v).week.kind, 'longer');
});

// One long gap: 10,000 in on 10 Mar, nothing recorded until 1 Aug (+30%), then month ends: −10%, +5%.
const GAP = [[mv('2026-03-10', 10000)], [val('2026-08-01', 13000), val('2026-08-31', 11700), val('2026-09-30', 12285)]];
test('a long stretch is never credited to one month', () => {
  const a = acc('2026-10-20', ...GAP), m = a.months;
  assert.deepEqual(m.map((x) => [x.m, C.toIso(x.first), C.toIso(x.last)]), [[null, '2026-03-10', '2026-08-01'], [2026 * 12 + 7, '2026-08-01', '2026-08-31'], [2026 * 12 + 8, '2026-08-31', '2026-09-30']]);
  near(m[0].r, 0.3); near(m[1].r, -0.1); near(m[2].r, 0.05); assert.deepEqual(m.map((x) => x.whole), [false, true, true]);
  near(a.twr, 0.2285); near(a.worst, -0.1);
  const e = C.eth(a, new Map(Array.from({ length: 230 }, (_, i) => [C.toDay('2026-03-10') + i, 2000 + i]))); assert.equal(e.up.n, 2); near(e.up.me, -0.025); assert.equal(e.down, null);
});
test('weekly values that never land on a month end still give every month its own return', () => {
  for(let shift = 0; shift < 7; shift++){                                   // whichever weekday the values fall on
    const start = C.toDay('2026-02-28'), end = C.toDay('2026-12-07'), worth = (d) => 10000 * Math.pow(1.001, d - start), values = [];
    for(let d = start + 1 + shift; d <= end; d += 7) values.push(val(C.toIso(d), Math.round(worth(d) * 100) / 100));
    const a = acc('2026-12-20', [mv('2026-02-28', 10000)], values), months = a.months.filter((m) => m.whole);
    assert.deepEqual(months.map((m) => m.m % 12), [2, 3, 4, 5, 6, 7, 8, 9, 10]); assert.equal(a.months.length - months.length, a.updated > months.at(-1).last ? 1 : 0);
    months.forEach((m) => { const days = m.last - m.first; assert.ok(days >= 27 && days <= 36); near(m.r, Math.pow(1.001, days) - 1, 1e-5); });
  }
});
test('a fall inside a long stretch still counts as a fall', () => near(acc('2026-10-20', [mv('2026-03-10', 10000)], [val('2026-08-01', 8000), val('2026-08-31', 8080)]).worst, -0.2));
test('a month needs a value near both ends', () => {
  const rows = (today, moves, values) => acc(today, moves, values).months.map((x) => (x.whole ? 'month ' : x.open ? 'so far ' : 'dates ') + C.toIso(x.first).slice(5) + ' ' + C.toIso(x.last).slice(5));
  assert.deepEqual(rows('2026-12-20', [mv('2026-10-01', 100)], [val('2026-10-28', 101), val('2026-12-03', 102), val('2026-12-18', 103)]), ['month 10-01 10-28', 'month 10-28 12-03', 'so far 12-03 12-18']);
  assert.deepEqual(rows('2026-12-20', [mv('2026-10-01', 100)], [val('2026-10-26', 101), val('2026-11-30', 102)]), ['dates 10-01 11-30']);
  assert.deepEqual(rows('2026-12-20', [mv('2026-10-15', 100)], [val('2026-10-31', 101), val('2026-11-30', 102)]), ['dates 10-15 10-31', 'month 10-31 11-30']);
  assert.deepEqual(rows('2026-12-20', [mv('2026-10-01', 100)], [val('2026-10-31', 101), val('2026-11-14', 102)]), ['month 10-01 10-31', 'dates 10-31 11-14']);
  assert.deepEqual(rows('2026-12-20', [mv('2026-12-09', 100)], [val('2026-12-18', 101)]), ['so far 12-09 12-18']);
  assert.deepEqual(rows('2026-12-20', [mv('2026-10-01', 100), mv('2026-12-10', 50)], [val('2026-10-31', 101), val('2026-11-14', 102)]), ['month 10-01 10-31', 'dates 10-31 11-14', 'dates 11-14 12-10']);
});
test('money that arrives just after a month ends is not in that month, if a value allows it', () => {
  const a = acc('2026-12-20', [mv('2026-11-01', 1000), mv('2026-12-01', 500)], [val('2026-11-27', 1010), val('2026-12-01', 1510), val('2026-12-18', 1515)]);
  assert.deepEqual(a.months.map((m) => [m.in, m.end]), [[1000, 1010], [500, 1515]]);
});
test('two funds: one without values stops the total from being a month', () => {
  const moves = [mv('2026-08-31', 1000), mv('2026-08-31', 1000, 'b')], a = ['2026-09-30', '2026-10-31', '2026-11-30'].map((d) => val(d, 1000));
  const x = acc('2026-12-10', moves, [...a, val('2026-11-30', 1600, 'b')]); assert.deepEqual(x.months.map((m) => m.whole), [false]); near(x.months[0].r, 0.3);
  assert.deepEqual(acc('2026-12-10', moves, [...a, ...a.map((v) => ({ ...v, fund_id: 'b' }))]).months.map((m) => m.whole), [true, true, true]);
});

test('deposit after the last value: worth more, gained nothing', () => {
  const a = acc('2026-12-30', [mv('2026-12-01', 10000), mv('2026-12-29', 5000)], [val('2026-12-28', 10100)]);
  assert.equal(a.value, 15100); assert.equal(a.gain, 100); near(a.twr, 0.01); assert.equal(C.toIso(a.updated), '2026-12-28');
  assert.equal(a.series.at(-1).recorded, false);
});

test('withdrawal is not a loss', () => {
  const a = acc('2026-12-30', [mv('2026-09-01', 10000), mv('2026-12-14', 4000, 'a', null, 'out')], [val('2026-11-30', 11000), val('2026-12-14', 7000), val('2026-12-28', 7070)]);
  assert.equal(a.out, 4000); assert.equal(a.gain, 1070); near(a.twr, 1.1 * 1.01 - 1); near(a.gainPct, 0.107);
});

test('everything taken out, then money comes back', () => {
  const a = acc('2026-12-30', [mv('2026-09-01', 10000), mv('2026-11-04', 10500, 'a', null, 'out'), mv('2026-12-03', 2000)],
    [val('2026-10-31', 10400), val('2026-11-09', 0), val('2026-12-07', 2020)]);
  assert.equal(a.gain, 520); near(a.twr, 1.04 * (1 + 100 / 10400) * 1.01 - 1, 1e-9); assert.equal(a.value, 2020);
});

test('month end between two values keeps the deposit in its own month', () => {
  const a = acc('2026-12-30', [mv('2026-11-02', 10000), mv('2026-11-30', 5000)], [val('2026-11-28', 10100), val('2026-12-05', 15200)]);
  assert.equal(a.months[0].in, 15000); assert.equal(a.months[0].end, 15100); assert.equal(a.months[1].in, 0); assert.equal(a.months[1].gain, 100);
});

test('a month with no value is not a month of its own', () => {
  const a = acc('2026-12-30', [mv('2026-10-01', 10000)], [val('2026-10-31', 10100), val('2026-12-28', 10201)]);
  assert.deepEqual(a.months.map((m) => m.whole), [true, false]); assert.equal(a.months[1].m, null); near(a.months[1].r, 0.01); assert.equal(a.week.kind, 'longer');
});

test('two funds, one locked', () => {
  const a = acc('2026-12-30', [mv('2026-09-01', 50000, 'a', '2026-12-01'), mv('2026-11-02', 20000, 'b', '2027-02-02')],
    [val('2026-12-28', 52000, 'a'), val('2026-12-28', 21000, 'b')]);
  assert.equal(a.value, 73000); assert.equal(a.gain, 3000); assert.equal(a.locked, 21000); assert.equal(a.free, 52000); assert.equal(a.unlocks[0].amount, 20000);   // the 1,000 profit is locked too
  near(a.funds[0].share + a.funds[1].share, 1); assert.deepEqual(a.unlocks.map((u) => C.toIso(u.day)), ['2027-02-02']);
});

test('profit on a locked deposit is locked; each deposit grows from its own date', () => {
  const lock = (d, n, until) => mv(d, n, 'a', until), out = (d, n) => mv(d, n, 'a', null, 'out');
  // 10,000 doubles, then 10,000 more arrives and both grow 10%: 22,000 free, 11,000 locked
  const m = [lock('2026-06-01', 10000, '2026-09-01'), lock('2026-11-01', 10000, '2027-02-01')], v = [val('2026-10-31', 20000), val('2026-12-28', 33000)];
  let a = acc('2026-12-30', m, v); assert.equal(a.free, 22000); assert.equal(a.locked, 11000);
  a = acc('2027-02-01', m, v); assert.equal(a.free, 33000); assert.deepEqual(a.unlocks, []);
  // taking out 5,000 comes from the unlocked money, whichever order they were deposited in
  a = acc('2026-12-30', [...m, out('2026-12-29', 5000)], v); assert.equal(a.free, 17000); assert.equal(a.locked, 11000);
  a = acc('2026-12-30', [lock('2026-06-01', 10000, '2027-06-01'), mv('2026-07-01', 10000), out('2026-12-29', 4000)], [val('2026-07-01', 20000), val('2026-12-28', 22000)]); near(a.free, 7000, 0.02); near(a.locked, 11000, 0.02);
  // taking out more than was unlocked leaves less locked, never a negative
  a = acc('2026-12-30', [...m, out('2026-12-29', 25000)], v); assert.equal(a.free, 0); assert.equal(a.locked, 8000);
  a = acc('2026-12-30', [...m, out('2026-12-29', 40000)], v); assert.equal(a.free, 0); assert.equal(a.locked, 0); assert.deepEqual(a.unlocks, []);
  // everything still locked: nothing to take out, in profit or in loss
  for(const x of [10900, 9100]) assert.equal(acc('2026-12-30', [lock('2026-12-01', 10000, '2027-03-01')], [val('2026-12-28', x)]).free, 0);
});

test('loss while locked: never more locked than it is worth', () => {
  const a = acc('2026-12-30', [mv('2026-11-02', 20000, 'a', '2027-02-02')], [val('2026-12-28', 18500)]);
  assert.equal(a.locked, 18500); assert.equal(a.free, 0);
});

test('unlock day itself is unlocked', () => {
  assert.equal(acc('2026-12-30', [mv('2026-09-30', 1000, 'a', '2026-12-30')], [val('2026-12-28', 1000)]).locked, 0);
});

test('one fund updated later than the other keeps its last value', () => {
  const a = acc('2026-12-30', [mv('2026-12-01', 1000, 'a'), mv('2026-12-01', 1000, 'b')], [val('2026-12-14', 1100, 'a'), val('2026-12-14', 1050, 'b'), val('2026-12-28', 1200, 'a')]);
  assert.equal(a.value, 2250); assert.equal(C.toIso(a.funds[1].asOf), '2026-12-14');
});

test('ETH is compared over the same days and on each deposit date', () => {
  const a = acc('2026-12-30', [mv('2026-12-01', 1000), mv('2026-12-03', 1000)], [val('2026-12-05', 2100)]);
  const prices = new Map(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d, i) => [C.toDay(d), [100, 110, 200, 150, 50][i]]));
  const e = C.eth(a, prices);
  near(e.line[1].value, 1100); near(e.line[2].before, 2000); near(e.line[2].value, 3000); near(e.line[4].value, 15 * 50); near(e.total, -0.5);
  assert.equal(C.eth(a, new Map()), null);
});

test('ETH up and down months use finished months only', () => {
  const a = acc('2026-12-30', [mv('2026-10-01', 1000)], [val('2026-10-31', 1010), val('2026-11-30', 1030.2), val('2026-12-28', 1000)]);
  const p = new Map(); for(let d = C.toDay('2026-10-01'); d <= C.toDay('2026-12-28'); d++) p.set(d, 100);
  p.set(C.toDay('2026-10-31'), 120); p.set(C.toDay('2026-11-30'), 90); p.set(C.toDay('2026-12-28'), 180);
  const e = C.eth(a, p);
  assert.equal(e.up.n, 1); near(e.up.me, 0.01); near(e.up.eth, 0.2); assert.equal(e.down.n, 1); near(e.down.eth, -0.25); near(e.down.me, 0.02);
});

test('chart line passes through every recorded value and never beyond', () => {
  const pts = [100, 104, 103, 103, 108, 90].map((value, i) => ({ day: i * 7, value })), c = C.curve(pts, [{ day: 0, net: 100 }]);
  c.forEach((s, i) => { near(s.c[1], pts[i].value); near(s.c[7], pts[i + 1].value);
    const lo = Math.min(pts[i].value, pts[i + 1].value), hi = Math.max(pts[i].value, pts[i + 1].value);
    for(let t = 0; t <= 1; t += 0.02){ const u = 1 - t, y = u*u*u*s.c[1] + 3*u*u*t*s.c[3] + 3*u*t*t*s.c[5] + t*t*t*s.c[7]; assert.ok(y >= lo - 1e-9 && y <= hi + 1e-9); } });
});

test('a deposit is a straight step on its own day, of exactly its size', () => {
  const pts = [{ day: 0, value: 100 }, { day: 7, value: 152 }, { day: 14, value: 153 }], c = C.curve(pts, [{ day: 0, net: 100 }, { day: 3, net: 50 }, { day: 14, net: -5 }]);
  const steps = c.filter((x) => x.step).map((x) => x.step);
  assert.equal(steps.length, 2); near(steps[0].b - steps[0].a, 50); assert.equal(steps[0].day, 3); assert.ok(steps[0].a >= 100 && steps[0].a <= 102);
  near(steps[1].b, 153); near(steps[1].a, 158);
  near(c[2].c[7], 152);
});

test('axis lines are round and hold every value', () => {
  for(const v of [[25000, 29700], [5000], [900, 1010], [1.2e6, 1.9e6], [0, 40], [0]]){
    const a = C.axis(v, 0.27); assert.ok(a.lo <= Math.min(...v) && a.hi >= Math.max(...v) && a.lo >= 0 && a.ticks.length >= 2 && a.ticks.length <= 9, JSON.stringify(a));
  }
  assert.deepEqual(C.axis([25000, 29700], 0.27).ticks, [24000, 26000, 28000, 30000, 32000]);
});

test('dates: adding months and counting working days', () => {
  assert.equal(C.addMonths('2026-11-30', 3), '2027-02-28'); assert.equal(C.addMonths('2026-10-05', 3), '2027-01-05');
  assert.equal(C.toIso(C.workingDay(2027 * 12 + 0, 10)), '2027-01-15');
});

test('typed value check: normal, jump, deposit since, future, replaced, before the first deposit', () => {
  const base = { today: '2026-12-30', moves: [mv('2026-12-01', 1000)], values: [val('2026-12-21', 1100)] };
  assert.deepEqual(C.checkValue({ ...base, value: 1111, on: '2026-12-28' }).warn, []);
  near(C.checkValue({ ...base, value: 1111, on: '2026-12-28' }).change, 0.01);
  assert.deepEqual(C.checkValue({ ...base, value: 11110, on: '2026-12-28' }).warn, ['jump']);
  assert.deepEqual(C.checkValue({ ...base, moves: [...base.moves, mv('2026-12-23', 1000)], value: 2110, on: '2026-12-28' }).warn, []);
  assert.ok(C.checkValue({ ...base, value: 1111, on: '2027-01-02' }).problem);
  assert.ok(C.checkValue({ ...base, value: 1111, on: '2026-11-02' }).problem);
  assert.ok(C.checkValue({ ...base, value: NaN, on: '2026-12-28' }).problem);
  assert.deepEqual(C.checkValue({ ...base, value: 1090, on: '2026-12-21' }).warn, ['replaces']);
  assert.deepEqual(C.checkValue({ ...base, value: 1050, on: '2026-12-14' }).warn, ['older']);
});

test('typed amounts: clear ones are read, unclear ones are refused', () => {
  for(const [t, v] of [['25000', 25000], ['29,595.35', 29595.35], ['$1,000,000', 1e6], [' $ 12.5 ', 12.5], ['0', 0]]) assert.equal(C.readMoney(t), v, t);
  for(const t of ['', '25,00', '25.000,50', '1,0000', '-5', '1e5', '25k', '12.345', 'abc', '1 000']) assert.equal(C.readMoney(t), null, t);
});

test('dots sit only on the first deposit, the last recorded value of each month and the latest value', () => {
  const dots = (a) => a.series.filter((p) => p.dot).map((p) => [C.toIso(p.day), p.value]);
  const a = acc('2026-12-30', [mv('2026-10-01', 10000), mv('2026-11-10', 5000), mv('2026-12-20', 2000)], [val('2026-10-31', 10400), val('2026-11-30', 15300)]);
  assert.deepEqual(dots(a), [['2026-10-01', 10000], ['2026-10-31', 10400], ['2026-11-30', 15300]]);   // no dot on money that came after the last value
  assert.equal(a.value, 17300); assert.equal(a.series.length, 4);
  const b = acc('2026-12-30', [mv('2026-10-01', 1000), mv('2026-11-01', 1100, 'a', null, 'out'), mv('2026-12-01', 2000)], [val('2026-10-31', 1100), val('2026-12-28', 2050)]);
  assert.deepEqual(dots(b).map((d) => d[0]), ['2026-10-01', '2026-10-31', '2026-12-28']);              // nor on an emptied account
  // weekly values: one dot a month, and the line still runs through every value
  const weekly = [['2026-10-09', 1010], ['2026-10-16', 990], ['2026-10-23', 1030], ['2026-10-30', 1040], ['2026-11-06', 1000], ['2026-11-27', 1060], ['2026-12-04', 1050], ['2026-12-11', 1070]];
  const c = acc('2026-12-15', [mv('2026-10-02', 1000)], weekly.map(([d, v]) => val(d, v)));
  assert.deepEqual(dots(c), [['2026-10-02', 1000], ['2026-10-30', 1040], ['2026-11-27', 1060], ['2026-12-11', 1070]]);
  for(const [d, v] of weekly) assert.ok(c.series.some((p) => C.toIso(p.day) === d && p.value === v), d);
});

test('all the unlocked money taken out on a day with no value: nothing is left as available', () => {
  const out = (d, n) => mv(d, n, 'a', null, 'out'), locked = mv('2026-11-02', 5000, 'a', '2027-02-02');
  // 8,000 unlocked, then all of it leaves between two values; what remains is the locked deposit, now 6,000
  for(const day of ['2026-11-03', '2026-11-15', '2026-11-29']) for(const took of [8000, 8300, 9000]){
    const a = acc('2026-12-30', [mv('2026-08-01', 8000), locked, out(day, took)], [val('2026-10-31', 8000), val('2026-11-30', 6000)]);
    assert.equal(a.free, 0, day + ' ' + took); assert.equal(a.locked, 6000);
  }
  // A value recorded that same day leaves no doubt: exactly what is left is shown
  const b = acc('2026-12-30', [mv('2026-08-01', 8000), locked, out('2026-11-15', 3000)], [val('2026-10-31', 8000), val('2026-11-15', 10000), val('2026-12-28', 11000)]);
  near(b.free, 5500, 0.02); near(b.locked, 5500, 0.02);
  // Part of it taken out, no value that day: at most what any growth pattern allows
  const c = acc('2026-12-30', [mv('2026-08-01', 8000), locked, out('2026-11-15', 3000)], [val('2026-10-31', 8000), val('2026-11-30', 11000)]);
  assert.ok(c.free <= 5500.01 && c.free > 5000); near(c.free + c.locked, 11000, 0.02);
});
test('when the account only rises or only falls in between, never more available than it could be', () => {
  let n = 11; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
  for(let k = 0; k < 2000; k++){
    // The true account: an unlocked and a locked deposit, daily growth, one withdrawal of unlocked money, then a value
    let open = 1000 + rnd() * 9000, shut = 1000 + rnd() * 9000, turn = Math.floor(rnd() * 27) + 2; const start = [open, shut], g1 = 1 + (rnd() - 0.3) * 0.3, up = g1 >= 1, g2 = up ? 1 + rnd() * 0.3 : 1 - rnd() * 0.3;
    open *= g1; shut *= g1; const took = Math.round(open * rnd() * 100) / 100; open = (open - took) * g2; shut *= g2;
    const a = acc('2026-12-30', [mv('2026-10-31', Math.round(start[0] * 100) / 100), mv('2026-10-31', Math.round(start[1] * 100) / 100, 'a', '2027-01-31'), mv(C.toIso(C.toDay('2026-10-31') + turn), took, 'a', null, 'out')], [val('2026-10-31', Math.round((start[0] + start[1]) * 100) / 100), val('2026-11-30', Math.round((open + shut) * 100) / 100)]);
    assert.ok(a.free <= open + 0.05, JSON.stringify({ k, free: a.free, open, took, start, g1, g2 }));
  }
});
test('a value on the day money moves makes the split exact', () => {
  const m = [mv('2026-12-01', 10000), mv('2026-12-10', 10000, 'a', '2027-03-10')], v = [val('2026-12-07', 10000), val('2026-12-14', 20000)];
  near(acc('2026-12-30', m, v).free, 10000);                                                          // an estimate: 8,889 is possible too
  near(acc('2026-12-30', m, [v[0], val('2026-12-10', 18000), v[1]]).free, 8888.89, 0.01);
});
test('typed value check: money moved since, and the value does not count it', () => {
  const base = { today: '2026-12-30', moves: [mv('2026-10-01', 100000), mv('2026-12-28', 5000)], values: [val('2026-12-21', 100000)] }, at = (value, more) => C.checkValue({ ...base, value, on: '2026-12-28', ...more }).warn;
  assert.deepEqual(at(100200), ['moved']); assert.deepEqual(at(105200), []); assert.deepEqual(at(104000), []); assert.deepEqual(at(108000), []);
  assert.deepEqual(C.checkValue({ ...base, value: 100200, on: '2026-12-27' }).warn, []);                 // the day before the money came
  const out = [base.moves[0], mv('2026-12-23', 5000, 'a', null, 'out')]; assert.deepEqual(at(99900, { moves: out }), ['moved']); assert.deepEqual(at(95100, { moves: out }), []);
  const two = [base.moves[0], mv('2026-12-22', 5000), mv('2026-12-28', 5000)]; assert.deepEqual(at(105100, { moves: two }), ['moved']); assert.deepEqual(at(110100, { moves: two }), []);   // one of two is missing
  assert.deepEqual(at(105000, { moves: [...base.moves, mv('2026-12-24', 5000, 'a', null, 'out')] }), ['moved']);                                                                       // in and out cancel, only one is counted
  assert.deepEqual(at(1002000), ['jump']); assert.deepEqual(at(10020), ['jump']);                        // a wrong digit is a jump, not missing money
  assert.deepEqual(at(9900, { moves: [mv('2026-12-20', 10000)], values: [] }), []);                      // a first value has nothing before it
});
test('a fall in the middle of a month counts, and a withdrawal does not', () => {
  const m = [mv('2026-10-01', 10000)], v = [val('2026-10-14', 11000), val('2026-10-21', 8800), val('2026-10-31', 11000), val('2026-11-30', 11500)];
  const a = acc('2026-12-10', m, v); assert.ok(a.months.every((x) => x.r >= 0)); near(a.worst, -0.2);
  const b = acc('2026-12-10', [...m, mv('2026-11-10', 5000, 'a', null, 'out'), mv('2026-11-20', 2000)], [...v.slice(0, 3), val('2026-11-10', 6000), val('2026-11-20', 8000), val('2026-11-30', 8000)]); near(b.worst, -0.2);
  assert.equal(acc('2026-12-10', [...m, mv('2026-11-10', 5000, 'a', null, 'out')], [val('2026-10-31', 10500), val('2026-11-10', 5500), val('2026-11-30', 5600)]).worst, 0);
  // ETH is measured on the same recorded days: a dip on any other day is not used
  const price = new Map(); for(let d = C.toDay('2026-10-01'); d <= C.toDay('2026-12-10'); d++) price.set(d, 2000); price.set(C.toDay('2026-10-21'), 1500); price.set(C.toDay('2026-10-25'), 500);
  near(C.eth(a, price).worst, -0.25);
});
test('every investor asks for ETH prices from the same fixed days', () => {
  const pages = C.ethPages(C.toDay('2026-12-30')); assert.deepEqual(pages.map(C.toIso), ['2024-01-01', '2026-09-27']);
  assert.equal(C.ethPages.length, 1);                                                    // it takes today and nothing about the investor
  for(const day of ['2026-09-26', '2026-09-27', '2027-12-30']){ const t = C.toDay(day), p = C.ethPages(t); assert.ok(p.at(-1) <= t && t < p.at(-1) + 1000); }
});
test('the account axis hugs the values and has a few round labels', () => {
  const a = C.closeAxis([10000, 10800, 11000]); near(a.lo, 9940); near(a.hi, 11100); assert.deepEqual(a.ticks, [10000, 10250, 10500, 10750, 11000]);
  let n = 5; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
  for(let k = 0; k < 2000; k++){ const v = [100 + rnd() * 10 ** (2 + k % 6), 100 + rnd() * 10 ** (2 + k % 6)], x = C.closeAxis(v); assert.ok(x.lo >= 0 && x.lo <= Math.min(...v) && x.hi >= Math.max(...v) && x.ticks.length >= 2 && x.ticks.length <= 6 && x.ticks.every((t) => t >= x.lo - 1e-6 && t <= x.hi), JSON.stringify([v, x])); }
  assert.ok(C.closeAxis([5000, 5000]).ticks.length >= 2);
});
