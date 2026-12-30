/* What Harrison's spreadsheet looks like. This is the one place that knows its columns:
   if the file changes, change this file and nothing else.
   pick(rows) takes the cells of one sheet and gives back plain values:
     { rows: [{ line, investor, fund, day, value, shown, unsure, other, typed }], note }   or   { problem }
   tables(sheets) does that for a whole file and gives back every sheet that could be the right one. */
(function(root, make){ if(typeof module === 'object' && module.exports) module.exports = make(require('../calc.js')); else root.WYC_COLUMNS = make(root.WYC_CALC); })(this, function(C){
'use strict';
// The heading of each column, in small letters. Any one of the names will do. The fund may be left out.
const NAMES = {
  investor: ['investor', 'investor name', 'name', 'full name', 'client', 'email'],
  fund: ['fund', 'fund name', 'strategy'],
  day: ['date', 'as of', 'day', 'week ending'],
  value: ['value', 'account value', 'balance', 'account balance', 'ending balance']
};
const SAID = { investor: 'the investor', fund: 'the fund', day: 'the date', value: 'the value' };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const clean = (x) => String(x == null ? '' : x).normalize('NFKC').trim().replace(/\s+/g, ' ');

function iso(y, m, d){                                      // a real date, or null
  if(y < 100) y += 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}
// Excel keeps a date as a count of days. In text, 12/28/2026 can mean month first or day first: the file decides.
function readDay(cell, dayFirst, from1904){
  if(typeof cell === 'number') return cell > 30000 && cell < 80000 ? new Date(Date.UTC(1899, 11, 30) + (Math.floor(cell) + (from1904 ? 1462 : 0)) * 864e5).toISOString().slice(0, 10) : null;
  const t = clean(cell).toLowerCase(); let m;
  if((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ t]\d.*)?$/))) return iso(+m[1], +m[2], +m[3]);
  if((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) return dayFirst ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
  const word = (w) => MONTHS.indexOf(w.slice(0, 3)) + 1;
  if((m = t.match(/^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{2}|\d{4})$/))) return iso(+m[3], word(m[2]), +m[1]);
  if((m = t.match(/^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/))) return iso(+m[3], word(m[1]), +m[2]);
  return null;
}

function pick(rows, from1904){
  let at = -1, col = null;
  for(let i = 0; i < Math.min(rows.length, 30) && at < 0; i++){
    const heads = (rows[i] || []).map((x) => clean(x).toLowerCase()), found = {};
    for(const k in NAMES) found[k] = heads.flatMap((t, j) => NAMES[k].includes(t) ? [j] : []);
    if(!found.investor.length || !found.day.length || !found.value.length) continue;
    const twice = Object.keys(found).find((k) => found[k].length > 1);
    if(twice) return { near: true, problem: 'Two columns could be ' + SAID[twice] + ': “' + found[twice].map((j) => clean(rows[i][j])).join('” and “') + '”. Rename one of them.' };
    at = i; col = Object.fromEntries(Object.keys(found).map((k) => [k, found[k][0]]));
  }
  if(at < 0) return { problem: 'No columns found for the investor, the date and the value. The top row needs the headings Investor, Date and Value.' };
  const cell = (r, k) => col[k] === undefined ? '' : r[col[k]], body = rows.slice(at + 1);
  const pairs = body.map((r) => clean(cell(r || [], 'day')).match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d+$/)).filter(Boolean);
  const dayFirst = pairs.some((m) => +m[1] > 12), monthFirst = pairs.some((m) => +m[2] > 12);
  // Excel turns the typed dates it understands into its own and leaves the rest as text. Then either kind can have its day and month swapped.
  const kinds = body.map((r) => cell(r || [], 'day')).filter((x) => clean(x)), unsure = kinds.some((x) => typeof x === 'number') && kinds.some((x) => typeof x !== 'number' && (readDay(x) || readDay(x, true)));
  const mixed = dayFirst && monthFirst, note = mixed ? 'Some dates are month first and some are day first. Use one way in the whole file.' : unsure ? 'Some dates are Excel dates and some are typed text, so check every date. Nothing is ticked for you.' : pairs.some((m) => +m[1] !== +m[2]) && !dayFirst && !monthFirst ? 'Dates were read as month/day/year, but they could be day first. Check every date. Those rows are not ticked for you.' : '';
  const out = [];
  body.forEach((r, i) => {
    if(!r || (!clean(cell(r, 'investor')) && !clean(cell(r, 'value')))) return;      // an empty line
    const v = cell(r, 'value'), d = cell(r, 'day');
    // 07/12/2026 can be 12 July or 7 December. When no other date in the file settles it, the other reading goes along.
    const day = readDay(d, dayFirst, from1904), flip = !dayFirst && !monthFirst && typeof d !== 'number' ? readDay(d, true) : null, two = flip && flip !== day;
    out.push({ line: at + i + 2, investor: clean(cell(r, 'investor')), fund: clean(cell(r, 'fund')), day: mixed && /^\d{1,2}[/.-]\d{1,2}[/.-]\d+$/.test(clean(d)) ? null : day,
      value: typeof v === 'number' ? (isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null) : C.readMoney(clean(v)), shown: clean(v), ...(unsure ? { unsure } : {}), ...(two ? { other: flip, typed: clean(d) } : {}) });
  });
  return { rows: out, note };
}
function tables(sheets, from1904){
  const all = sheets.map((s) => ({ name: s.name, ...pick(s.rows, from1904) })), fit = all.filter((t) => t.near || (t.rows && t.rows.length));
  if(fit.length && fit.some((t) => t.rows)) return { tables: fit };
  return { problem: fit.length ? fit[0].problem : all.some((t) => t.rows) ? 'There are headings but no values under them.' : all.length ? all[0].problem : 'This file is empty.' };
}
return { pick, tables };
});
