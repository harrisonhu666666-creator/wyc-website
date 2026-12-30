/* The two checks that protect saved money, kept apart from the page so they can be tested:
   compare() decides which lines of a file may be saved, saveMove() makes sure one entry is saved once. */
(function(root, make){ if(typeof module === 'object' && module.exports) module.exports = make(require('../calc.js')); else root.WYC_CHECKS = make(root.WYC_CALC); })(this, function(C){
'use strict';
const usd = (n) => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const pct = (r) => (r < 0 ? '−' : '+') + (Math.abs(r) * 100).toFixed(1) + '%';
const nice = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const REWRITE = 'If that is the right one, write the month as a word in the file and drop it again.';
const same = (x) => String(x || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

// Money moved, but the new value looks as if it was not counted. Says what moved, what was expected and what the investor would see.
function movedText(c, value){
  const list = c.since.map((m) => usd(Math.abs(m.net)) + (m.net < 0 ? ' was taken out on ' : ' was added on ') + nice(C.toIso(m.day))), off = value - c.expect;
  return list.join(', ') + ', so this should be near ' + usd(c.expect) + '. ' + usd(value) + ' looks as if ' + (list.length > 1 ? 'some of that money' : 'that money') + ' is not counted, and the investor would see a ' + usd(Math.abs(off)) + (off < 0 ? ' loss.' : ' gain.');
}

/* Compare rows of { line, investor, fund, day, value, unsure, other } with what is saved. This is the only way in for new values,
   so another source can be plugged in here. Returns what can be saved, what is already saved and what can't be used. */
function compare(rows, { people, funds, moves, values, today }){
  const fresh = [], bad = [], good = [], days = new Map(), of = (list, who, fund) => list.filter((y) => y.investor_id === who && y.fund_id === fund); let already = 0;
  const no = (x, why) => bad.push({ line: x.line, text: 'Line ' + x.line + ', ' + (x.investor || 'no name') + ': ' + why });
  rows.forEach((x) => {
    const who = people.filter((p) => x.investor && (same(p.full_name) === same(x.investor) || same(p.email) === same(x.investor)));
    if(who.length !== 1) return no(x, who.length ? 'two investors have this name. Use the email instead.' : 'no investor with this name. Check the spelling against the Investors list.');
    const id = who[0].id, mine = [...new Set(moves.filter((y) => y.investor_id === id).map((y) => y.fund_id))];
    if(!mine.length) return no(x, 'no deposit has been entered. Add it under Money in and out first.');
    const fund = x.fund ? funds.find((f) => same(f.name) === same(x.fund)) : mine.length === 1 ? { id: mine[0] } : null;
    if(!fund) return no(x, x.fund ? 'no fund is called “' + x.fund + '”.' : 'in more than one fund, so the file needs a Fund column.');
    if(!x.day) return no(x, 'the date could not be read.');
    if(x.value === null) return no(x, x.shown ? '“' + x.shown + '” is not a clear amount.' : 'the value is empty.');
    const key = id + '|' + fund.id + '|' + x.day; good.push({ x, id, fund: fund.id, key }); days.set(key, [...(days.get(key) || []), x]);
  });
  const used = new Set();
  good.sort((a, b) => a.x.day < b.x.day ? -1 : a.x.day > b.x.day ? 1 : a.x.line - b.x.line).forEach(({ x, id, fund, key }) => {
    // Two different values for one person, fund and day: the file can't say which is right, so neither is used.
    const all = days.get(key), other = all.find((y) => y.value !== x.value);
    if(other) return no(x, usd(x.value) + ' for ' + nice(x.day) + ', but line ' + other.line + ' says ' + usd(other.value) + ' for the same day. Neither is used. Fix the file and drop it again.');
    if(used.has(key)) return; used.add(key);
    const saved = of(values, id, fund), old = saved.find((v) => v.value_on === x.day);
    if(old && +old.value === x.value){ already++; return; }
    // Compare with the last value that looks right, whether it is saved or comes earlier in this file.
    const base = [...saved, ...fresh.filter((f) => f.row.investor_id === id && f.row.fund_id === fund && !f.warn.length).map((f) => f.row)], c = C.checkValue({ value: x.value, on: x.day, today, moves: of(moves, id, fund), values: base });
    if(c.problem) return no(x, c.problem.charAt(0).toLowerCase() + c.problem.slice(1) + (x.other ? ' “' + x.typed + '” was read as ' + nice(x.day) + ', but it could mean ' + nice(x.other) + '. ' + REWRITE : ''));
    const warn = [], before = base.filter((v) => v.value_on < x.day).sort((a, b) => a.value_on < b.value_on ? -1 : 1).at(-1);
    if(x.unsure) warn.push('Check the date. This file mixes Excel dates and typed dates, so the day and month may be swapped.');
    if(x.other) warn.push('“' + x.typed + '” was read as ' + nice(x.day) + ', but it could mean ' + nice(x.other) + '. ' + REWRITE);
    if(c.warn.includes('moved')) warn.push(movedText(c, x.value));
    else if(c.warn.includes('jump')) warn.push('A change of ' + pct(c.change) + '. Expected near ' + usd(c.expect) + '. Was money added or taken out and not entered yet?');
    if(c.warn.includes('empty') && !c.warn.includes('moved')) warn.push('This account was at $0 before. Has the deposit been entered?');
    if(c.warn.includes('replaces')) warn.push('Replaces ' + usd(c.replaces) + (old.source === 'correction' ? ', which you entered by hand.' : ', already saved for that day.'));
    else if(c.warn.includes('older')) warn.push('Newer values are already saved. This one would be added before them.');
    fresh.push({ row: { investor_id: id, fund_id: fund, value_on: x.day, value: x.value, source: 'file' }, warn, before, change: c.change });
  });
  return { fresh, bad: bad.sort((a, b) => a.line - b.line).map((x) => x.text), already };
}

/* Save one deposit or withdrawal, once. The entry gets its id here, before it is sent. If the connection drops, the id
   stays in `memory`, and the next try first looks for it in the database, so an entry that did arrive is never added again.
   Gives back { saved }, { error }, { unsure } (can't tell yet) or { other } (an earlier, different entry had arrived). */
async function saveMove(sb, row, memory){
  const look = async () => { try{ const { data, error } = await sb.from('money_moves').select('*').eq('id', memory.id); return error ? null : data; }catch(e){ return null; } };
  const settle = (x) => { memory.id = null; return ['investor_id', 'fund_id', 'kind', 'moved_on', 'unlock_on'].every((k) => (x[k] || '') === (row[k] || '')) && +x.amount === +row.amount ? { saved: true } : { other: x }; };
  if(memory.id){ const got = await look(); if(!got) return { unsure: true }; if(got.length) return settle(got[0]); }
  else memory.id = crypto.randomUUID();
  let error; try{ ({ error } = await sb.from('money_moves').insert({ id: memory.id, ...row })); }catch(e){ error = { message: String(e && e.message || e) }; }
  if(!error){ memory.id = null; return { saved: true }; }
  if(error.code && error.code !== '23505'){ memory.id = null; return { error }; }      // the database itself said no
  const got = await look(); if(!got) return { unsure: true };
  return got.length ? settle(got[0]) : { error };
}
return { compare, saveMove, movedText, usd, pct, nice };
});
