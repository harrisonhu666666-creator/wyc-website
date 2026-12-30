// The spreadsheet box: reading a CSV and finding the columns. Invented names only. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const need = createRequire(import.meta.url), { csv, read } = need('../investor-portal/admin/sheet.js'), { pick, tables } = need('../investor-portal/admin/columns.js'), { compare, saveMove } = need('../investor-portal/admin/checks.js');
const file = (text, name = 'values.csv') => new File([text], name), one = async (text) => pick((await read(file(text))).sheets[0].rows);

test('csv: quotes, commas in amounts, line ends, a mark at the start', () => {
  assert.deepEqual(csv('\uFEFFa,"b, ""c""",d\r\n1,"2\n3",\n'), [['a', 'b, "c"', 'd'], ['1', '2\n3', ''], ['']]);
  assert.deepEqual(csv('a;b\n1;2')[1], ['1', '2']);
  assert.throws(() => csv('a,"b\n1,2'));
});
test('columns are found under a title, in any order', async () => {
  const got = await one('Weekly values,,,\n,,,\nDate,Account Value,Fund,INVESTOR \n2026-12-28,"$29,595.35",Fund One,Sam  Reed\n');
  assert.deepEqual(got.rows, [{ line: 4, investor: 'Sam Reed', fund: 'Fund One', day: '2026-12-28', value: 29595.35, shown: '$29,595.35' }]);
});
test('unclear amounts are refused, never guessed', async () => {
  const got = await one('Investor,Date,Value\nA,2026-12-28,"25,00"\nB,2026-12-28,\nC,2026-12-28,-5\nD,2026-12-28,25k\nE,2026-12-28,0\n');
  assert.deepEqual(got.rows.map((r) => r.value), [null, null, null, null, 0]);
});
test('dates: many ways to write one day', async () => {
  const got = await one('Investor,Date,Value\n' + ['2026-12-28', '12/28/2026', '12/28/26', '28 Dec 2026', '28-Dec-26', '"December 28, 2026"', '2026-12-28 00:00:00'].map((d) => 'A,' + d + ',1').join('\n'));
  assert.deepEqual(new Set(got.rows.map((r) => r.day)), new Set(['2026-12-28']));
});
test('dates: the file decides between month first and day first', async () => {
  const days = async (...d) => (({ rows, note }) => [rows.map((r) => r.day), note])(await one('Investor,Date,Value\n' + d.map((x) => 'A,' + x + ',1').join('\n')));
  assert.deepEqual(await days('05/12/2026', '28/12/2026'), [['2026-12-05', '2026-12-28'], '']);
  assert.deepEqual(await days('05/12/2026', '05/28/2026'), [['2026-05-12', '2026-05-28'], '']);
  const [d, note] = await days('05/12/2026'); assert.deepEqual(d, ['2026-05-12']); assert.match(note, /month\/day/);
  const [m, said] = await days('28/12/2026', '12/28/2026'); assert.deepEqual(m, [null, null]); assert.match(said, /one way/);
});
test('dates that do not exist, and Excel day counts', () => {
  const rows = (d, old) => pick([['Investor', 'Date', 'Value'], ['A', d, 1]], old).rows[0].day;
  assert.equal(rows('2026-02-30'), null); assert.equal(rows('soon'), null); assert.equal(rows(12), null); assert.equal(rows('12 foo 2026'), null);
  assert.equal(rows(46384), '2026-12-28'); assert.equal(rows(46384.75), '2026-12-28'); assert.equal(rows(46384 - 1462, true), '2026-12-28');
});
test('Excel amounts are rounded to cents', () => assert.equal(pick([['Name', 'Date', 'Balance'], ['A', 46384, 29595.349999999999]]).rows[0].value, 29595.35));
test('missing or doubled columns are said, not guessed', async () => {
  assert.match((await one('Investor,Value\nA,1')).problem, /No columns/); assert.match((await one('Investor,Date,Value,Balance\nA,2026-12-28,1,2')).problem, /“Value” and “Balance”/);
});
test('files that are not a spreadsheet are refused', async () => {
  await assert.rejects(read(file('hello', 'a.pdf')), (e) => /Excel/.test(e.say));
  await assert.rejects(read(file(new Uint8Array([0xD0, 0xCF, 1, 2]), 'a.xls')), (e) => /password/.test(e.say));
  await assert.rejects(read(file('PK', 'a.xlsx')), (e) => /could not be opened/.test(e.say));
});

// ── What may be saved ──
const have = { people: [{ id: 'p1', full_name: 'Ann Alder', email: 'ann@example.com' }, { id: 'p2', full_name: 'Ben Birch', email: 'ben@example.com' }], funds: [{ id: 'oak', name: 'Oak Fund' }], today: '2026-12-30',
  moves: ['p1', 'p2'].map((p) => ({ investor_id: p, fund_id: 'oak', kind: 'in', amount: 10000, moved_on: '2026-11-02' })), values: [] };
const line = (n, investor, day, value, more) => ({ line: n, investor, fund: '', day, value, shown: String(value), ...more });
test('two different values for one person and day: both are held, with the reason', () => {
  for(const values of [[], [{ investor_id: 'p1', fund_id: 'oak', value_on: '2026-12-28', value: 10100, source: 'file' }]]){
    const got = compare([line(2, 'Ann Alder', '2026-12-28', 10100), line(3, 'Ben Birch', '2026-12-28', 10050), line(4, 'ann@example.com', '2026-12-28', 10200)], { ...have, values });
    assert.deepEqual(got.fresh.map((f) => f.row.investor_id), ['p2']); assert.equal(got.already, 0); assert.equal(got.bad.length, 2);
    assert.match(got.bad[0], /^Line 2, Ann Alder: \$10,100 for 28 Dec 2026, but line 4 says \$10,200 .* Neither is used/); assert.match(got.bad[1], /^Line 4.*line 2 says \$10,100/);
  }
  const twice = compare([line(2, 'Ann Alder', '2026-12-28', 10100), line(3, 'Ann Alder', '2026-12-28', 10100)], have); assert.equal(twice.fresh.length, 1); assert.equal(twice.bad.length, 0);   // the same line twice is fine
});
test('every sheet that fits is offered, never just the first', () => {
  const head = ['Investor', 'Date', 'Value'], s = (name, ...rows) => ({ name, rows });
  assert.deepEqual(tables([s('Cover', ['Hello']), s('Week 1', head, ['A', 46384, 1]), s('Empty', head), s('Week 2', head, ['A', 46384, 2])]).tables.map((t) => t.name), ['Week 1', 'Week 2']);
  assert.equal(tables([s('Cover', ['Hello']), s('Only', head, ['A', 46384, 1])]).tables.length, 1);
  const unclear = tables([s('Good', head, ['A', 46384, 1]), s('Doubled', [...head, 'Balance'], ['A', 46384, 1, 2])]).tables; assert.equal(unclear.length, 2); assert.match(unclear[1].problem, /Two columns/);
  assert.match(tables([s('Empty', head)]).problem, /no values/); assert.match(tables([s('Cover', ['Hello'])]).problem, /No columns/); assert.match(tables([]).problem, /empty/);
});
test('Excel dates mixed with typed dates: a warning on every row, nothing ticked', () => {
  for(const typed of ['28/12/2026', '12/28/2026', '28 Dec 2026']){
    const got = pick([['Investor', 'Date', 'Value'], ['Ann Alder', 46363, 10100], ['Ben Birch', typed, 10050]]); assert.match(got.note, /check every date/); assert.ok(got.rows.every((r) => r.unsure));
    const { fresh } = compare(got.rows, have); assert.equal(fresh.length, 2); assert.ok(fresh.every((f) => /Check the date/.test(f.warn[0])));   // a row with a warning starts unticked
  }
  assert.equal(pick([['Investor', 'Date', 'Value'], ['A', 46363, 1], ['Total', '', 5], ['Note', 'all funds', 5]]).note, '');                // words are not dates
});
test('money moved but the new value does not count it: unticked, with the reason', () => {
  const moves = [...have.moves, { investor_id: 'p1', fund_id: 'oak', kind: 'in', amount: 500, moved_on: '2026-12-28' }], values = [{ investor_id: 'p1', fund_id: 'oak', value_on: '2026-12-21', value: 10000, source: 'file' }];
  const [bad] = compare([line(2, 'Ann Alder', '2026-12-28', 10020)], { ...have, moves, values }).fresh;
  assert.deepEqual(bad.warn, ['$500 was added on 28 Dec 2026, so this should be near $10,500. $10,020 looks as if that money is not counted, and the investor would see a $480 loss.']);
  assert.deepEqual(compare([line(2, 'Ann Alder', '2026-12-28', 10520)], { ...have, moves, values }).fresh[0].warn, []);
  // everything taken out, but the file still has the old value: one clear reason
  const gone = [...have.moves, { investor_id: 'p1', fund_id: 'oak', kind: 'out', amount: 10000, moved_on: '2026-12-22' }], [left] = compare([line(2, 'Ann Alder', '2026-12-28', 10050)], { ...have, moves: gone, values }).fresh;
  assert.equal(left.warn.length, 1); assert.match(left.warn[0], /\$10,000 was taken out on 22 Dec 2026, so this should be near \$0\..*\$10,050 gain/);
});
test('dates that can be read both ways: unticked, with the date in words', async () => {
  const got = await one('Investor,Date,Value\nAnn Alder,12/07/2026,10100\nBen Birch,12/12/2026,10050\n'); assert.match(got.note, /could be day first/); assert.equal(got.rows[0].other, '2026-07-12'); assert.equal(got.rows[1].other, undefined);
  const { fresh } = compare(got.rows, have); assert.match(fresh[0].warn[0], /“12\/07\/2026” was read as 7 Dec 2026, but it could mean 12 Jul 2026/); assert.deepEqual(fresh[1].warn, []);   // 12 December is the same both ways
  const { bad } = compare((await one('Investor,Date,Value\nAnn Alder,07/12/2026,10100\n')).rows, have); assert.match(bad[0], /No money|no money/); assert.match(bad[0], /read as 12 Jul 2026, but it could mean 7 Dec 2026/);
  for(const clear of ['12/28/2026', '28/12/2026']) assert.ok((await one('Investor,Date,Value\nA,07/12/2026,1\nB,' + clear + ',1\n')).rows.every((r) => !r.other));                 // another date settles it
  assert.ok((await one('Investor,Date,Value\nA,2026-12-07,1\nB,7 Dec 2026,1\n')).rows.every((r) => !r.other));
});
test('a deposit is saved once, even when the connection drops after it arrived', async () => {
  const row = { investor_id: 'p1', fund_id: 'oak', kind: 'in', amount: 5000, moved_on: '2026-12-20', unlock_on: '2027-02-20' };
  const make = () => { const db = [], net = { write: 'ok', read: true }; return { db, net, from: () => ({
    insert: async (r) => { if(net.write === 'lost before') throw new TypeError('Failed to fetch'); if(net.write === 'refused') return { error: { code: '42501', message: 'no' } }; if(db.some((x) => x.id === r.id)) return { error: { code: '23505', message: 'duplicate' } }; db.push(r); return net.write === 'lost after' ? { error: { code: '', message: 'TypeError: Failed to fetch' } } : { error: null }; },
    select: () => ({ eq: async (k, v) => net.read ? { data: db.filter((x) => x[k] === v).map((x) => ({ ...x, amount: '5000.00' })), error: null } : { data: null, error: { code: '', message: 'Failed to fetch' } } }) }) }; };
  // arrived, answer lost, still online enough to look: known at once
  let sb = make(), memory = {}; sb.net.write = 'lost after'; assert.deepEqual(await saveMove(sb, row, memory), { saved: true }); assert.equal(sb.db.length, 1);
  // arrived, then fully offline: can't tell; the next press finds it and adds nothing
  sb = make(); memory = {}; sb.net.write = 'lost after'; sb.net.read = false; assert.deepEqual(await saveMove(sb, row, memory), { unsure: true }); assert.deepEqual(await saveMove(sb, row, memory), { unsure: true });
  sb.net.write = 'ok'; sb.net.read = true; assert.deepEqual(await saveMove(sb, row, memory), { saved: true }); assert.equal(sb.db.length, 1);
  assert.deepEqual(await saveMove(sb, row, memory), { saved: true }); assert.equal(sb.db.length, 2);                                     // a new entry on purpose still works
  // changed on screen before the second press: the first is reported, the second is not added
  sb = make(); memory = {}; sb.net.write = 'lost after'; sb.net.read = false; await saveMove(sb, row, memory); sb.net.write = 'ok'; sb.net.read = true;
  assert.equal(+(await saveMove(sb, { ...row, amount: 6000 }, memory)).other.amount, 5000); assert.equal(sb.db.length, 1); assert.deepEqual(await saveMove(sb, { ...row, amount: 6000 }, memory), { saved: true }); assert.equal(sb.db.length, 2);
  // never arrived: said so, and the retry adds it once
  sb = make(); memory = {}; sb.net.write = 'lost before'; assert.ok((await saveMove(sb, row, memory)).error); sb.net.write = 'ok'; assert.deepEqual(await saveMove(sb, row, memory), { saved: true }); assert.equal(sb.db.length, 1);
  // refused by the database
  sb = make(); memory = {}; sb.net.write = 'refused'; assert.equal((await saveMove(sb, row, memory)).error.code, '42501'); assert.equal(sb.db.length, 0);
});
