/* Admin tools: account values, money in and out, terms, corrections, wording.
   Only the admin can save: the database rules (supabase/dashboard.sql) decide that, not this page.
   Invites, documents and the list of investors stay in app.js. */
(function(){
'use strict';
const C = window.WYC_CALC, $ = (id) => document.getElementById(id);
const usd = (n) => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const pct = (r) => (r < 0 ? '−' : '+') + (Math.abs(r) * 100).toFixed(1) + '%';
const nice = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const texts = (x) => typeof x === 'string' ? [x] : Object.values(x || {}).flatMap(texts);
const PART = 'Saved. Wording with [brackets] stays hidden from investors.';
const NO_NUMBER = 'Enter a number, such as 25000 or 29,595.35.';

function h(tag, props, ...kids){ const e = document.createElement(tag); for(const k in props || {}) k in e ? e[k] = props[k] : e.setAttribute(k, props[k]); e.append(...kids.flat().filter((x) => x != null)); return e; }
const button = (text, act, quiet) => { const b = h('button', { type: 'button', className: 'ghost' + (quiet ? ' quiet' : ''), textContent: text }); b.addEventListener('click', act); return b; };
const field = (label, name, value, props = {}) => { const { rows, ...rest } = props; return h('label', { className: 'field' }, h('span', { textContent: label }), h(rows ? 'textarea' : 'input', { name, ...(rows ? { rows } : { type: 'text', autocomplete: 'off' }), ...rest, value: value ?? '' })); };
const say = (id, text) => { $(id).textContent = text || ''; };
function problem(error){
  if(/does not exist|schema cache/i.test(error.message || '')) return 'The new tables are not in Supabase yet. Run supabase/dashboard.sql there first.';
  if(error.code === '42501') return 'Not saved: only the admin can change this. Please sign in again.';
  if(error.code === '23505') return 'Not saved: there is already a value for that day.';
  return 'Not saved: ' + (error.message || 'please try again.');
}
// One save at a time per button, so a double click can never add money twice.
async function saving(btn, work){
  if(btn.disabled) return; const label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
  try{ return await work(); } catch(e){ console.error(e); return 'Not saved: we can’t reach the service. Please try again.'; } finally { btn.disabled = false; btn.textContent = label; }
}

function start({ sb, today }){
  let people = [], funds = [], moves = [], values = [], terms = [], content = {}, ready = false;
  const nameOf = (id) => (people.find((p) => p.id === id) || {}).full_name || '(no name)';
  const fundOf = (id) => (funds.find((f) => f.id === id) || {}).name || id;
  const of = (list, who, fund) => list.filter((x) => x.investor_id === who && x.fund_id === fund);

  async function all(table, ...order){                                // Supabase hands out at most 1,000 rows at a time
    const out = [];
    for(let i = 0; ; i += 1000){
      let q = sb.from(table).select('*'); order.forEach((k) => { q = q.order(k, { ascending: true }); });
      const { data, error } = await q.range(i, i + 999); if(error) throw error;
      out.push(...data); if(data.length < 1000) return out;
    }
  }
  async function load(){
    try{
      const got = await Promise.all([all('funds', 'sort', 'id'), all('money_moves', 'moved_on', 'id'), all('account_values', 'value_on', 'id'), all('investor_terms', 'investor_id'), all('portal_content', 'key')]);
      [funds, moves, values, terms] = got; content = Object.fromEntries(got[4].map((x) => [x.key, x.value])); ready = true;
    }catch(e){ console.error(e); ready = false; say('msg', problem(e).replace(/^Not saved/, 'Could not load the accounts')); }
    return ready;
  }

  // ── Which tool is open ──
  const nav = [...document.querySelectorAll('#tools button')];
  function open(name){
    nav.forEach((b) => { const on = b.dataset.tool === name; b.setAttribute('aria-pressed', String(on)); $('tool-' + b.dataset.tool).hidden = !on; });
    try{ history.replaceState(null, '', '#' + name); }catch(e){}
  }
  nav.forEach((b) => b.addEventListener('click', () => open(b.dataset.tool)));
  const asked = location.hash.slice(1); if(nav.some((b) => b.dataset.tool === asked)) open(asked);

  // ── Account values: they come from the spreadsheet, and one can be corrected by hand ──
  const STALE = 9;                                                     // days without a new value before it is worth a look
  const lastOf = (who, fund) => of(values, who, fund).at(-1), count = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const same = (x) => String(x || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

  /* Compare rows of { line, investor, fund, day, value } with what is saved. This is the only way in for new values,
     so another source can be plugged in here. Returns what can be saved, what is already saved and what can't be used. */
  function compare(rows){
    const fresh = [], bad = [], seen = new Map(); let already = 0;
    rows.slice().sort((a, b) => (a.day || '') < (b.day || '') ? -1 : (a.day || '') > (b.day || '') ? 1 : a.line - b.line).forEach((x) => {
      const no = (why) => bad.push({ line: x.line, text: 'Line ' + x.line + ', ' + (x.investor || 'no name') + ': ' + why });
      const who = people.filter((p) => x.investor && (same(p.full_name) === same(x.investor) || same(p.email) === same(x.investor)));
      if(who.length !== 1) return no(who.length ? 'two investors have this name. Use the email instead.' : 'no investor with this name. Check the spelling against the Investors list.');
      const id = who[0].id, mine = [...new Set(moves.filter((y) => y.investor_id === id).map((y) => y.fund_id))];
      if(!mine.length) return no('no deposit has been entered. Add it under Money in and out first.');
      const fund = x.fund ? funds.find((f) => same(f.name) === same(x.fund)) : mine.length === 1 ? { id: mine[0] } : null;
      if(!fund) return no(x.fund ? 'no fund is called “' + x.fund + '”.' : 'in more than one fund, so the file needs a Fund column.');
      if(!x.day) return no('the date could not be read.');
      if(x.value === null) return no(x.shown ? '“' + x.shown + '” is not a clear amount.' : 'the value is empty.');
      const key = id + '|' + fund.id + '|' + x.day, twin = seen.get(key);
      if(twin !== undefined){ if(twin !== x.value) no('a second, different value for ' + nice(x.day) + '. Only the first one is used.'); return; }
      seen.set(key, x.value);
      const saved = of(values, id, fund.id), old = saved.find((v) => v.value_on === x.day);
      if(old && +old.value === x.value){ already++; return; }
      // Compare with the last value that looks right, whether it is saved or comes earlier in this file.
      const base = [...saved, ...fresh.filter((f) => f.row.investor_id === id && f.row.fund_id === fund.id && !f.warn.length).map((f) => f.row)], c = C.checkValue({ value: x.value, on: x.day, today, moves: of(moves, id, fund.id), values: base });
      if(c.problem) return no(c.problem.charAt(0).toLowerCase() + c.problem.slice(1));
      const warn = [], before = base.filter((v) => v.value_on < x.day).sort((a, b) => a.value_on < b.value_on ? -1 : 1).at(-1);
      if(c.warn.includes('jump')) warn.push('A change of ' + pct(c.change) + '. Expected near ' + usd(c.expect) + '. Was money added or taken out and not entered yet?');
      if(c.warn.includes('empty')) warn.push('This account was at $0 before. Has the deposit been entered?');
      if(c.warn.includes('replaces')) warn.push('Replaces ' + usd(c.replaces) + (old.source === 'correction' ? ', which you entered by hand.' : ', already saved for that day.'));
      else if(c.warn.includes('older')) warn.push('Newer values are already saved. This one would be added before them.');
      fresh.push({ row: { investor_id: id, fund_id: fund.id, value_on: x.day, value: x.value, source: 'file' }, warn, before, change: c.change });
    });
    return { fresh, bad: bad.sort((a, b) => a.line - b.line).map((x) => x.text), already };
  }
  let found = null, reading = 0;
  function closeFile(){ found = null; reading++; $('file-box').hidden = true; $('file').value = ''; }
  function countFile(){ const n = found.fresh.filter((x) => x.tick.checked).length, b = $('file-save'); b.textContent = n ? 'Save ' + count(n, 'value') : 'Nothing to save'; b.disabled = !n; }
  async function takeFile(file){
    closeFile(); const mine = reading; say('values-msg', 'Reading…');
    if(!ready && !(await load())){ say('values-msg', 'The accounts could not be loaded, so nothing can be compared yet. Reload the page.'); return; }
    let got, sheet;
    try{
      const book = await window.WYC_SHEET.read(file);
      for(const s of book.sheets){ const t = window.WYC_COLUMNS.pick(s.rows, book.from1904); if(!got || (got.problem && t.rows)){ got = t; sheet = s.name; } if(t.rows) break; }
      if(!got) got = { problem: 'This file is empty.' }; else if(got.rows && !got.rows.length) got = { problem: 'There are headings but no values under them.' };
    }catch(e){ if(!e.say) console.error(e); got = { problem: e.say || 'This file could not be read. Open it in Excel and save it again as .xlsx.' }; }
    if(mine !== reading) return;
    if(got.problem){ say('values-msg', got.problem); $('file').value = ''; return; }
    say('values-msg', ''); found = compare(got.rows); const { fresh, bad, already } = found;
    say('file-line', fresh.length ? count(fresh.length, 'new value') : 'No new values');
    say('file-from', [file.name + (sheet && sheet !== file.name ? ', sheet “' + sheet + '”' : ''), already ? count(already, 'value') + ' already saved' : '', got.note].filter(Boolean).join(' · '));
    $('file-bad').hidden = !bad.length; $('file-bad').replaceChildren(...(bad.length ? [h('li', { textContent: count(bad.length, 'line') + ' can’t be saved:' }), ...bad.map((t) => h('li', { textContent: t }))] : []));
    fresh.sort((a, b) => !!b.warn.length - !!a.warn.length || nameOf(a.row.investor_id).localeCompare(nameOf(b.row.investor_id)) || (a.row.value_on < b.row.value_on ? -1 : 1));
    $('file-rows').replaceChildren(...fresh.map((x) => {
      x.tick = h('input', { type: 'checkbox', checked: !x.warn.length }); x.tick.addEventListener('change', countFile);
      return h('li', { className: 'row' }, h('label', { className: 'row-text pickrow' }, x.tick, h('span', null, h('span', { className: 'row-title', textContent: nameOf(x.row.investor_id) + ' · ' + fundOf(x.row.fund_id) }),
        h('span', { className: 'row-meta', textContent: nice(x.row.value_on) + ' · ' + (x.before ? 'last ' + usd(+x.before.value) + ' on ' + nice(x.before.value_on) : 'first value') }), ...x.warn.map((t) => h('span', { className: 'row-warn', textContent: t + ' Tick to save it anyway.' })))),
        h('span', { className: 'newval' }, h('b', { textContent: usd(x.row.value) }), x.change === null ? null : h('span', { textContent: pct(x.change) })));
    }));
    countFile(); $('file-box').hidden = false; $('file-box').scrollIntoView({ block: 'start' });
  }
  $('file').addEventListener('change', () => { const f = $('file').files[0]; if(f) takeFile(f); });
  const box = $('drop'); let over = 0;
  // A file dropped beside the box would make the browser leave this page, so catch it everywhere.
  ['dragover', 'drop'].forEach((n) => window.addEventListener(n, (e) => { if([...(e.dataTransfer?.types || [])].includes('Files') && e.target !== $('file') ) e.preventDefault(); }));
  box.addEventListener('dragenter', () => { over++; box.classList.add('over'); }); box.addEventListener('dragleave', () => { if(--over <= 0){ over = 0; box.classList.remove('over'); } });
  box.addEventListener('drop', (e) => { e.preventDefault(); over = 0; box.classList.remove('over'); const f = e.dataTransfer.files; if(f.length > 1){ say('values-msg', 'Drop one file at a time.'); return; } if(f[0]) takeFile(f[0]); });
  $('file-cancel').addEventListener('click', () => { closeFile(); say('values-msg', 'Nothing was saved.'); });
  $('file-save').addEventListener('click', async () => {
    const rows = found.fresh.filter((x) => x.tick.checked).map((x) => x.row); let done = false; if(!rows.length) return;
    // All of them in one request: either every value is saved or none is.
    const note = await saving($('file-save'), async () => { const { error } = await sb.from('account_values').upsert(rows, { onConflict: 'investor_id,fund_id,value_on' }); if(error) return problem(error); done = true; await load(); draw(); return count(rows.length, 'value') + ' saved. Investors see ' + (rows.length === 1 ? 'it' : 'them') + ' now.'; });
    if(done) closeFile(); say('values-msg', note); $('values-msg').scrollIntoView({ block: 'center' });
  });

  async function saveValue(btn, row, ok){
    let done = false; const note = await saving(btn, async () => { const { error } = await sb.from('account_values').upsert([row], { onConflict: 'investor_id,fund_id,value_on' }); if(error) return problem(error); done = true; await load(); draw(); return ok; });
    say('values-msg', note); if(done) $('values-msg').scrollIntoView({ block: 'center' }); return done;
  }
  // The box that opens under a row: a date, a value, and a second press when something looks wrong.
  function correct(li, who, fund, on, value){
    const form = h('form', { noValidate: true }, h('div', { className: 'pair' }, field('Value at the end of that day', 'value', value, { inputMode: 'decimal' }), field('Date', 'on', on, { type: 'date', max: today }))), save = h('button', { type: 'submit', className: 'ghost', textContent: 'Save' }), warns = h('ul', { className: 'warns', hidden: true }), note = h('p', { className: 'msg', role: 'status' });
    let seen = ''; form.append(warns, h('div', { className: 'row-actions' }, save, button('Cancel', drawValues, true)), note); li.className = 'row edit'; li.replaceChildren(h('span', { className: 'row-title', textContent: nameOf(who) + ' · ' + fundOf(fund) }), form); form.querySelector('input').focus();
    form.addEventListener('input', () => { seen = ''; warns.hidden = true; save.textContent = 'Save'; note.textContent = ''; });
    form.addEventListener('submit', (e) => {
      e.preventDefault(); const v = C.readMoney(form.value.value), day = form.on.value, c = v === null ? { problem: NO_NUMBER } : !day ? { problem: 'Pick a date.' } : C.checkValue({ value: v, on: day, today, moves: of(moves, who, fund), values: of(values, who, fund) });
      if(c.problem){ note.textContent = c.problem; return; }
      const lines = [];
      if(c.warn.includes('jump')) lines.push('That is ' + pct(c.change) + ' from ' + usd(c.expect) + '. Check the number of digits, and whether money was added or taken out and not entered yet.');
      if(c.warn.includes('empty')) lines.push('This account was at $0 before. Has the deposit been entered?');
      if(c.warn.includes('replaces')) lines.push('This replaces ' + usd(c.replaces) + ', already saved for that day.');
      if(lines.length && seen !== lines.join()){ seen = lines.join(); warns.replaceChildren(...lines.map((t) => h('li', { textContent: t }))); warns.hidden = false; save.textContent = 'Save anyway'; return; }
      saveValue(save, { investor_id: who, fund_id: fund, value_on: day, value: v, source: 'correction' }, usd(v) + ' saved for ' + nameOf(who) + ' on ' + nice(day) + '. The investor sees it now.');
    });
  }
  function drawValues(){
    const row = (title, meta, ...acts) => h('li', { className: 'row' }, h('div', { className: 'row-text' }, h('span', { className: 'row-title', textContent: title }), h('span', { className: 'row-meta', textContent: meta })), h('div', { className: 'row-actions' }, acts));
    const pairs = [...new Set(moves.map((x) => x.investor_id + '|' + x.fund_id))].map((k) => k.split('|')).filter(([w]) => people.some((x) => x.id === w)).map(([who, fund]) => { const last = lastOf(who, fund); return { who, fund, last, since: of(moves, who, fund).filter((x) => !last || x.moved_on > last.value_on) }; })
      .filter((x) => !(x.last && +x.last.value === 0 && !x.since.length)).sort((a, b) => nameOf(a.who).localeCompare(nameOf(b.who)) || fundOf(a.fund).localeCompare(fundOf(b.fund)));   // closed accounts are left out
    const late = pairs.filter((x) => x.last && C.toDay(today) - C.toDay(x.last.value_on) > STALE);
    $('check-rows').replaceChildren(...late.map((x) => { const li = row(nameOf(x.who) + ' · ' + fundOf(x.fund), 'No new value since ' + nice(x.last.value_on)); li.lastChild.append(button('Enter a value', () => correct(li, x.who, x.fund, today, ''))); return li; }));
    $('check-box').hidden = !late.length;
    $('value-rows').replaceChildren(...(pairs.length ? pairs.map((x) => { const li = row(nameOf(x.who) + ' · ' + fundOf(x.fund), [x.last ? usd(+x.last.value) + ' on ' + nice(x.last.value_on) + (x.last.source === 'correction' ? ' · entered by you' : ' · from your file') : 'No value yet', ...x.since.map((y) => usd(+y.amount) + (y.kind === 'out' ? ' taken out ' : ' added ') + nice(y.moved_on))].join(' · ')); li.lastChild.append(button(x.last ? 'Correct' : 'Enter a value', () => correct(li, x.who, x.fund, x.last ? x.last.value_on : today, x.last ? x.last.value : ''))); return li; }) : [h('li', { className: 'empty', textContent: 'No accounts yet. Add an investor’s first deposit under Money in and out.' })]));
  }

  // ── Money in and out ──
  const m = $('money'); let agreed = '';                               // the warnings the admin has already seen
  m.on.value = today; m.on.max = today;
  function pick(sel, list, empty){ const keep = sel.value; sel.replaceChildren(new Option(list.length ? 'Choose' : empty, ''), ...list.map(([v, t]) => new Option(t, v))); sel.value = list.some(([v]) => v === keep) ? keep : ''; }
  const lockOf = (who) => (terms.find((t) => t.investor_id === who) || {}).lock_months;
  function autoUnlock(){
    const out = m.kind.value === 'out', lock = lockOf(m.investor.value); $('money-unlock').hidden = out;
    m.unlock.value = !out && lock > 0 && m.on.value ? C.addMonths(m.on.value, lock) : '';
    say('money-note', out || !m.investor.value ? '' : lock == null ? 'No lock-up is set in this investor’s terms, so this deposit is not locked unless you pick a date.' : lock === 0 ? 'This investor has no lock-up.' : 'Filled in from this investor’s ' + lock + '-month lock-up. Change it if this deposit is different.');
  }
  ['investor', 'kind', 'on'].forEach((n) => m[n].addEventListener('change', autoUnlock));
  m.addEventListener('input', () => { agreed = ''; $('money-warns').hidden = true; m.querySelector('.go').textContent = 'Save'; say('money-msg', ''); });
  m.addEventListener('submit', async () => {
    const btn = m.querySelector('.go'); if(btn.disabled) return;
    const who = m.investor.value, fund = m.fund.value, out = m.kind.value === 'out', on = m.on.value, unlock = m.unlock.value, amount = C.readMoney(m.amount.value), after = m.after.value.trim() ? C.readMoney(m.after.value) : null;
    const stop = !who ? 'Choose an investor.' : !fund ? 'Choose a fund.' : !amount ? NO_NUMBER : m.after.value.trim() && after === null ? 'The account value is not a clear number.' : !on ? 'Pick a date.' : on > today ? 'That date is in the future.' : !out && unlock && unlock < on ? 'The unlock date is before the deposit.' : '';
    if(stop){ say('money-msg', stop); return; }
    const mv = of(moves, who, fund), vs = of(values, who, fund), warn = [], had = C.account({ today: on, moves: mv, values: vs }), held = had.value;
    if(out && !mv.some((x) => x.kind === 'in' && x.moved_on <= on)){ say('money-msg', 'No money was in this fund on that date.'); return; }
    if(!out && lockOf(who) == null && !unlock) warn.push('No lock-up is set for this investor, so they will see this money as available to take out now. Add their terms first, or pick an unlock date.');
    if(!out && held > 0 && amount > held * 3) warn.push('This is ' + Math.round(amount / held) + ' times what the account holds now, ' + usd(held) + '. Check the number of digits.');
    if(out && amount > held + 0.004) warn.push('This is more than the last known value, ' + usd(held) + '.');
    if(out && amount <= held && amount > had.free + 0.004) warn.push('Only ' + usd(had.free) + ' was unlocked on that date.');
    if(mv.some((x) => x.moved_on === on && x.kind === m.kind.value && +x.amount === amount)) warn.push('The same amount is already entered for that day.');
    if(vs.some((x) => x.value_on > on || (x.value_on === on && after === null))) warn.push('Values are already saved for that day or later. They must already count this money. If they do not, correct them next.');
    if(after !== null){ const c = C.checkValue({ value: after, on, today, moves: [...mv, { kind: m.kind.value, amount, moved_on: on }], values: vs }); if(c.problem){ say('money-msg', c.problem); return; } if(c.warn.includes('jump')) warn.push('The account value is a big change from ' + usd(c.expect) + '. It should include this money.'); if(c.warn.includes('replaces')) warn.push('It replaces ' + usd(c.replaces) + ', already saved for that day.'); }
    if(warn.length && agreed !== warn.join()){ agreed = warn.join(); $('money-warns').replaceChildren(...warn.map((t) => h('li', { textContent: t }))); $('money-warns').hidden = false; btn.textContent = 'Save anyway'; say('money-msg', 'Please check this first.'); return; }
    let saved = false;
    const note = await saving(btn, async () => {
      const a = await sb.from('money_moves').insert({ investor_id: who, fund_id: fund, kind: m.kind.value, amount, moved_on: on, unlock_on: out ? null : unlock || null }); if(a.error) return problem(a.error);
      saved = true; let tail = '';
      if(after !== null){ const b = await sb.from('account_values').upsert([{ investor_id: who, fund_id: fund, value_on: on, value: after, source: 'correction' }], { onConflict: 'investor_id,fund_id,value_on' }); if(b.error) tail = ' But the account value was not saved. Add it under Account values.'; }
      await load(); draw(); return usd(amount) + (out ? ' taken out of ' : ' added to ') + nameOf(who) + '’s account in ' + fundOf(fund) + '.' + tail;
    });
    if(saved){ m.amount.value = m.after.value = ''; agreed = ''; $('money-warns').hidden = true; btn.textContent = 'Save'; }
    say('money-msg', note);
  });

  // ── Terms ──
  const t = $('terms'), T = ['signed_on', 'lock_months', 'notice_count', 'notice_unit', 'paid_days', 'statement_days', 'investor_share', 'profit_note', 'payout_in']; let termsFor = null;
  function openTerms(p){
    termsFor = p; const now = terms.find((x) => x.investor_id === p.id) || {};
    say('terms-title', 'Terms for ' + (p.full_name || p.email)); T.forEach((k) => { t[k].value = now[k] ?? (k === 'notice_unit' ? 'months' : ''); }); say('terms-msg', '');
    $('terms-box').hidden = false; $('terms-box').scrollIntoView({ block: 'start', behavior: 'smooth' }); t.signed_on.focus({ preventScroll: true });
  }
  t.addEventListener('submit', async () => {
    if(!ready){ say('terms-msg', 'The accounts did not load, so nothing was saved. Please reload the page.'); return; }
    const row = { investor_id: termsFor.id };
    for(const k of T){ if(!t[k].checkValidity()){ say('terms-msg', 'Check “' + t[k].closest('.field').firstElementChild.textContent + '”.'); t[k].focus(); return; } const v = t[k].value.trim(); row[k] = t[k].type === 'number' ? (v === '' ? null : +v) : t[k].type === 'date' ? v || null : v; }
    say('terms-msg', await saving(t.querySelector('.go'), async () => { const { error } = await sb.from('investor_terms').upsert([row], { onConflict: 'investor_id' }); if(error) return problem(error); await load(); draw(); return 'Terms saved for ' + (termsFor.full_name || termsFor.email) + '.'; }));
  });

  // ── Correct a mistake ──
  let shown = 12;
  $('fix-investor').addEventListener('change', () => { shown = 12; say('fix-msg', ''); drawFix(); });
  $('fix-more').firstElementChild.addEventListener('click', () => { shown += 50; drawFix(); });
  function line(table, x, title, meta, fields, read, guard){
    const li = h('li', { className: 'row' }, h('div', { className: 'row-text' }, h('span', { className: 'row-title', textContent: title }), h('span', { className: 'row-meta', textContent: meta })));
    const finish = async (btn, act, ok) => { let done = false; const note = await saving(btn, async () => { const { error } = await act(); if(error) return problem(error); done = true; await load(); draw(); return ok; }); say('fix-msg', note); if(done) $('fix-msg').scrollIntoView({ block: 'center' }); };
    li.append(h('div', { className: 'row-actions' },
      button('Edit', () => {
        const form = h('form', { noValidate: true }, h('div', { className: 'pair' }, fields())), save = h('button', { type: 'submit', className: 'ghost', textContent: 'Save' }), note = h('p', { className: 'msg', role: 'status' });
        const warns = h('ul', { className: 'warns', hidden: true }); let seen = ''; form.append(warns, h('div', { className: 'row-actions' }, save, button('Cancel', drawFix, true)), note); li.className = 'row edit'; li.replaceChildren(form); form.querySelector('input').focus();
        // A new deposit date moves its unlock date too.
        if(form.unlock && lockOf(x.investor_id) > 0) form.on.addEventListener('change', () => { if(form.on.value) form.unlock.value = C.addMonths(form.on.value, lockOf(x.investor_id)); });
        form.addEventListener('input', () => { seen = ''; warns.hidden = true; save.textContent = 'Save'; note.textContent = ''; });
        form.addEventListener('submit', (e) => { e.preventDefault(); const got = read(form); if(typeof got === 'string'){ note.textContent = got; return; } const { warn, ...row } = got;
          if(warn.length && seen !== warn.join()){ seen = warn.join(); warns.replaceChildren(...warn.map((t) => h('li', { textContent: t }))); warns.hidden = false; save.textContent = 'Save anyway'; return; }
          finish(save, () => sb.from(table).update(row).eq('id', x.id), 'Corrected.'); });
      }),
      button('Delete', (e) => { const no = guard && guard(); if(no){ say('fix-msg', no); $('fix-msg').scrollIntoView({ block: 'center' }); return; } if(confirm('Delete “' + title + '”, ' + meta + '? This cannot be undone.')) finish(e.currentTarget, () => sb.from(table).delete().eq('id', x.id), 'Deleted.'); }, true)));
    return li;
  }
  // The first deposit starts the account, so nothing may be recorded before it.
  const startsOk = (x, on) => { const others = of(moves, x.investor_id, x.fund_id).filter((y) => y.id !== x.id), rest = [...others, ...(on ? [{ kind: x.kind, moved_on: on }] : [])].sort((a, b) => a.moved_on < b.moved_on ? -1 : 1), first = rest.find((y) => y.kind === 'in');
    if(rest.some((y) => y.kind === 'out' && (!first || y.moved_on < first.moved_on))) return 'That would leave a withdrawal before the first deposit. Correct the withdrawal first.';
    if(of(values, x.investor_id, x.fund_id).some((v) => !first || v.value_on < first.moved_on)) return 'That would leave account values from before the first deposit. Correct or delete those values first.'; return ''; };
  function drawFix(){
    const who = $('fix-investor').value, mine = moves.filter((x) => x.investor_id === who).reverse(), vals = values.filter((x) => x.investor_id === who).reverse(), none = (s) => [h('li', { className: 'empty', textContent: who ? s : 'Choose an investor.' })];
    const day = (label, name, v, max) => field(label, name, v, { type: 'date', ...(max ? { max } : {}) }), money = (label, name, v) => field(label, name, v, { inputMode: 'decimal' });
    $('fix-moves').replaceChildren(...(mine.length ? mine.map((x) => line('money_moves', x, usd(+x.amount) + (x.kind === 'in' ? ' added' : ' taken out'), [nice(x.moved_on), fundOf(x.fund_id), x.unlock_on ? 'unlocks ' + nice(x.unlock_on) : ''].filter(Boolean).join(' · '),
      () => [money('Amount', 'amount', x.amount), day('Date', 'on', x.moved_on, today), x.kind === 'in' ? day('Unlocks on', 'unlock', x.unlock_on) : null].filter(Boolean),
      (f) => { const amount = C.readMoney(f.amount.value), on = f.on.value, unlock = f.unlock ? f.unlock.value || null : null; return !amount ? NO_NUMBER : !on ? 'Pick a date.' : on > today ? 'That date is in the future.' : unlock && unlock < on ? 'The unlock date is before the deposit.' : startsOk(x, on) || { amount, moved_on: on, unlock_on: unlock, warn: [Math.abs(amount / x.amount - 1) > 0.1 ? 'This changes ' + usd(+x.amount) + ' to ' + usd(amount) + '. Check the number of digits.' : '', f.unlock && on !== x.moved_on && unlock === x.unlock_on ? 'The date changed but the unlock date did not.' : '', f.unlock && !unlock && x.unlock_on ? 'Without an unlock date this money shows as available to take out now.' : '', of(values, x.investor_id, x.fund_id).some((v) => v.value_on >= (on < x.moved_on ? on : x.moved_on)) ? 'Values are already saved for that day or later. They must already count this money correctly.' : ''].filter(Boolean) }; }, () => startsOk(x))) : none('No money in or out yet.')));
    $('fix-values').replaceChildren(...(vals.length ? vals.slice(0, shown).map((x) => line('account_values', x, usd(+x.value), nice(x.value_on) + ' · ' + fundOf(x.fund_id) + (x.source === 'correction' ? ' · entered by you' : ' · from your file'),
      () => [money('Value', 'value', x.value), day('Date', 'on', x.value_on, today)],
      (f) => { const value = C.readMoney(f.value.value), on = f.on.value; if(value === null) return NO_NUMBER; if(!on) return 'Pick a date.'; const c = C.checkValue({ value, on, today, moves: of(moves, x.investor_id, x.fund_id), values: of(values, x.investor_id, x.fund_id).filter((v) => v.id !== x.id) }); return c.problem || { value, value_on: on, source: 'correction', warn: [c.warn.includes('jump') ? 'That is ' + pct(c.change) + ' from ' + usd(c.expect) + '. Check the number of digits.' : '', c.warn.includes('empty') ? 'This account was at $0 before.' : ''].filter(Boolean) }; })) : none('No values yet.')));
    $('fix-more').hidden = vals.length <= shown;
  }

  // ── Wording ──
  // Says which boxes investors cannot see yet.
  function watch(form){
    const mark = (box, open, text) => { const n = box.querySelector(':scope > .hidden-note'); if(open && !n) box.append(h('small', { className: 'hidden-note', textContent: text })); else if(!open && n) n.remove(); };
    const run = () => { const open = (box) => [...box.querySelectorAll('input,textarea')].some((i) => /[[\]]/.test(i.value));
      form.querySelectorAll('.item').forEach((x) => mark(x, open(x), 'This row is hidden from investors until the [brackets] are filled in'));
      form.querySelectorAll('.field').forEach((x) => { if(!x.closest('.item')) mark(x, open(x), 'The sentence with [brackets] is hidden from investors until it is filled in'); }); };
    form.addEventListener('input', run); run();
  }
  const footer = (label) => { const b = h('button', { type: 'submit', className: 'go', textContent: label }), n = h('p', { className: 'msg', role: 'status' }); return [b, n]; };
  function onSave(form, work){ form.addEventListener('submit', async (e) => { e.preventDefault(); const b = form.querySelector('.go'), n = form.querySelector('.msg'); n.textContent = ''; const text = ready ? await saving(b, work) : 'The wording did not load, so nothing was saved. Please reload the page.'; n.textContent = text || ''; }); }
  const F = [['about', 'What it does'], ['risk', 'Risk'], ['better_when', 'Does better when'], ['worse_when', 'Does worse when']];
  function fundForm(f){
    const form = h('form', { className: 'fundbox', noValidate: true }, field('Name', 'title', f.name, { maxLength: 60 }), F.map(([k, l]) => field(l, k, f[k], { rows: 2 })), footer('Save fund')); watch(form);
    onSave(form, async () => {
      const name = form.title.value.trim(); if(!name) return 'Enter the fund’s name.';
      const row = { name, ...Object.fromEntries(F.map(([k]) => [k, form[k].value.trim()])) }; let r;
      if(f.id) r = await sb.from('funds').update(row).eq('id', f.id);
      else { const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); if(!id) return 'Use letters or numbers in the name.'; if(funds.some((x) => x.id === id)) return 'There is already a fund with that name.'; r = await sb.from('funds').insert({ id, sort: funds.length, ...row }); if(!r.error) f.id = id; }
      if(r.error) return problem(r.error); await load(); pickers(); drawValues(); drawFix(); return Object.values(row).some((v) => /[[\]]/.test(v)) ? PART : 'Saved. Investors see it now.';
    });
    return form;
  }
  $('fund-add').addEventListener('click', () => { const f = fundForm({}); $('word-funds').append(f); f.title.focus(); });
  // A list of small rows, such as the steps of a trade.
  function rowsOf(title, keys, list, wide){
    const box = h('div', { className: 'list' }, h('b', { textContent: title })), hold = h('div', { className: 'list' });
    const add = (x) => { const it = h('div', { className: 'item' + (wide ? ' four' : '') }, keys.map(([k, l, n]) => field(l, k, x[k], n ? { rows: n } : {}))); it.append(button('Remove', () => { it.remove(); }, true)); hold.append(it); return it; };
    (list || []).forEach(add); box.append(hold, h('p', { className: 'bar left' }, button('Add a row', () => add({}).querySelector('input').focus())));
    box.read = () => [...hold.children].map((it) => Object.fromEntries(keys.map(([k]) => [k, it.querySelector('[name="' + k + '"]').value.trim()]))).filter((x) => Object.values(x).some(Boolean));
    return box;
  }
  async function putContent(key, value){ const { error } = await sb.from('portal_content').upsert([{ key, value }], { onConflict: 'key' }); if(error) return problem(error); content[key] = value; return key === 'note' && (!value.title || /[[\]]/.test(value.title)) ? 'Saved, but the note is hidden from investors until it has a finished title.' : texts(value).some((v) => /[[\]]/.test(v)) ? PART : 'Saved. Investors see it now.'; }
  function drawWords(){
    $('word-funds').replaceChildren(...funds.map((f) => fundForm({ ...f })));
    const fresh = (id) => { const old = $(id), f = old.cloneNode(false); old.replaceWith(f); return f; };
    const n = content.note || {}, note = fresh('word-note'); note.append(field('Label', 'label', n.label, { placeholder: 'Note for November' }), field('Title', 'head', n.title), field('Text', 'body', n.body, { rows: 3 }), ...footer('Save note')); watch(note);
    onSave(note, () => putContent('note', { ...content.note, label: note.label.value.trim(), title: note.head.value.trim(), body: note.body.value.trim() }));
    const s = content.strategy || {}, d = s.drawing || {}, st = fresh('word-strategy'), D = [['title', 'Drawing: title'], ['up', 'Drawing: rising part'], ['down', 'Drawing: falling part'], ['none', 'Drawing: gap'], ['caption', 'Drawing: small print']];
    const steps = rowsOf('How each trade works', [['t', 'Title'], ['d', 'Text', 2]], s.steps), limits = rowsOf('Limits and risks', [['t', 'Title'], ['d', 'Text', 2]], s.limits), past = rowsOf('Strategies we have run', [['name', 'Strategy'], ['when', 'When'], ['how', 'How it worked'], ['now', 'Now']], s.past, true);
    st.append(field('Small line above the headline', 'kicker', s.kicker), field('Headline', 'headline', s.headline), field('Labels, separated by commas', 'pills', (s.pills || []).join(', ')), h('div', { className: 'pair' }, D.slice(0, 4).map(([k, l]) => field(l, 'dr-' + k, d[k]))), field(D[4][1], 'dr-caption', d.caption, { rows: 2 }), steps, limits, past, ...footer('Save strategy')); watch(st);
    onSave(st, () => putContent('strategy', { ...content.strategy, kicker: st.kicker.value.trim(), headline: st.headline.value.trim(), pills: st.pills.value.split(',').map((x) => x.trim()).filter(Boolean), drawing: { ...(content.strategy || {}).drawing, ...Object.fromEntries(D.map(([k]) => [k, st['dr-' + k].value.trim()])) }, steps: steps.read(), limits: limits.read(), past: past.read() }));
  }

  function pickers(){
    const who = people.map((p) => [p.id, (p.full_name || '(no name)') + (p.email ? ' · ' + p.email : '')]);
    pick(m.investor, who, 'Invite an investor first'); pick(m.fund, funds.map((f) => [f.id, f.name]), 'Add a fund first, under Wording'); pick($('fix-investor'), who, 'Invite an investor first'); autoUnlock();
  }
  function draw(){ pickers(); drawValues(); drawFix(); }
  let first = true;
  return {
    async people(list){ people = list; if(!(await load())) return; draw(); if(first){ first = false; drawWords(); } },
    terms: openTerms
  };
}
window.WYC_ADMIN = { start };
})();
