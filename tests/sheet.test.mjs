// The spreadsheet box: reading a CSV and finding the columns. Invented names only. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const need = createRequire(import.meta.url), { csv, read } = need('../investor-portal/admin/sheet.js'), { pick } = need('../investor-portal/admin/columns.js');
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
