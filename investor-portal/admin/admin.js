/* Admin tools: weekly update, money in and out, terms, corrections, wording.
   Only the admin can save: the database rules (supabase/dashboard.sql) decide that, not this page.
   Invites, documents and the list of investors stay in app.js. */
(function(){
'use strict';
const C = window.WYC_CALC, $ = (id) => document.getElementById(id);
const usd = (n) => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const pct = (r) => (r < 0 ? '−' : '+') + (Math.abs(r) * 100).toFixed(1) + '%';
const nice = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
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

  // ── Weekly update ──
  let rows = [];
  $('week-date').value = today; $('week-date').max = today;
  function drawWeek(){
    const typed = new Map(rows.map((r) => [r.key, r.amount.value]));   // keep what was typed when something else is saved
    const pairs = [...new Set(moves.map((m) => m.investor_id + '|' + m.fund_id))].map((key) => { const [who, fund] = key.split('|'); return { key, who, fund }; }).filter((p) => people.some((x) => x.id === p.who));
    pairs.sort((a, b) => nameOf(a.who).localeCompare(nameOf(b.who)) || fundOf(a.fund).localeCompare(fundOf(b.fund)));
    rows = pairs.map((p) => {
      const mv = of(moves, p.who, p.fund), vs = of(values, p.who, p.fund), last = vs[vs.length - 1], since = mv.filter((m) => !last || m.moved_on > last.value_on);
      if(last && +last.value === 0 && !since.length) return null;     // closed: everything was taken out
      const amount = h('input', { className: 'amount', type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: 'New value' }), on = h('input', { type: 'date', max: today, value: $('week-date').value });
      amount.setAttribute('aria-label', nameOf(p.who) + ', ' + fundOf(p.fund) + ': new value'); on.setAttribute('aria-label', nameOf(p.who) + ', ' + fundOf(p.fund) + ': date'); amount.value = typed.get(p.key) || '';
      const change = h('span', { className: 'change' }), why = h('span', { className: 'why', hidden: true });
      const meta = [last ? 'Last ' + usd(+last.value) + ' on ' + nice(last.value_on) : 'No value yet', ...since.map((m) => usd(+m.amount) + (m.kind === 'out' ? ' taken out ' : ' added ') + nice(m.moved_on))].join(' · ');
      const r = { ...p, mv, vs, amount, on, change, why, box: h('li', { className: 'week' }, h('div', { className: 'row-text' }, h('span', { className: 'row-title', textContent: nameOf(p.who) + ' · ' + fundOf(p.fund) }), h('span', { className: 'row-meta', textContent: meta })), amount, on, change, why) };
      [amount, on].forEach((i) => i.addEventListener('input', () => { say('week-msg', ''); checkWeek(true); }));
      return r;
    }).filter(Boolean);
    $('week-rows').replaceChildren(...(rows.length ? rows.map((r) => r.box) : [h('li', { className: 'empty', textContent: 'No accounts yet. Add an investor’s first deposit under Money in and out.' })]));
    checkWeek(true);
  }
  function checkWeek(changed){
    if(changed) $('week-sure').checked = false;                        // a new number needs a new look
    let good = 0, bad = 0, odd = 0;
    for(const r of rows){
      const text = r.amount.value.trim(); r.out = null; r.change.textContent = ''; r.why.hidden = true; r.box.classList.remove('warn');
      if(!text) continue;
      const v = C.readMoney(text), c = v === null ? { problem: NO_NUMBER } : !r.on.value ? { problem: 'Pick a date.' } : C.checkValue({ value: v, on: r.on.value, today, moves: r.mv, values: r.vs });
      const lines = [];
      if(c.problem){ bad++; lines.push(c.problem); }
      else {
        good++; r.out = { investor_id: r.who, fund_id: r.fund, value_on: r.on.value, value: v }; if(c.change !== null) r.change.textContent = pct(c.change);
        if(c.warn.includes('jump')) lines.push('That is a big change from ' + usd(c.expect) + '. Check the number of digits, and whether money was added or taken out and not entered yet.');
        if(c.warn.includes('empty')) lines.push('This account was at $0 before. Has the deposit been entered?');
        if(c.warn.includes('replaces')) lines.push('This replaces ' + usd(c.replaces) + ', already saved for that day.');
        if(c.warn.includes('older')) lines.push('There is already a newer value. This fills in an earlier day.');
        if(lines.length) odd++;
      }
      if(lines.length){ r.why.textContent = lines.join(' '); r.why.hidden = false; r.box.classList.add('warn'); }
    }
    $('week-tick').hidden = !odd || !!bad; say('week-sure-t', odd === 1 ? 'I checked the marked value and it is right' : 'I checked the ' + odd + ' marked values and they are right');
    $('week-save').disabled = !good || !!bad || (odd > 0 && !$('week-sure').checked); $('week-save').textContent = good ? 'Save all (' + good + ')' : 'Save all';
  }
  $('week-sure').addEventListener('change', () => checkWeek(false));
  $('week-date').addEventListener('change', () => { rows.forEach((r) => { r.on.value = $('week-date').value; }); checkWeek(true); });
  $('week').addEventListener('submit', async () => {
    const btn = $('week-save'), list = rows.filter((r) => r.out).map((r) => r.out); if(btn.disabled || !list.length) return;
    const note = await saving(btn, async () => {
      const { error } = await sb.from('account_values').upsert(list, { onConflict: 'investor_id,fund_id,value_on' });   // all or nothing
      if(error) return problem(error);
      rows.forEach((r) => { r.amount.value = ''; }); await load(); draw(); return list.length + (list.length === 1 ? ' value saved. The investor sees it now.' : ' values saved. Investors see them now.');
    });
    checkWeek(true); say('week-msg', note);
  });
  addEventListener('beforeunload', (e) => { if(rows.some((r) => r.amount.value.trim())) e.preventDefault(); });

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
      if(after !== null){ const b = await sb.from('account_values').upsert([{ investor_id: who, fund_id: fund, value_on: on, value: after }], { onConflict: 'investor_id,fund_id,value_on' }); if(b.error) tail = ' But the account value was not saved. Add it in the weekly update.'; }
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
        form.append(h('div', { className: 'row-actions' }, save, button('Cancel', drawFix, true)), note); li.className = 'row edit'; li.replaceChildren(form); form.querySelector('input').focus();
        form.addEventListener('submit', (e) => { e.preventDefault(); const row = read(form); if(typeof row === 'string'){ note.textContent = row; return; } finish(save, () => sb.from(table).update(row).eq('id', x.id), 'Corrected.'); });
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
      (f) => { const amount = C.readMoney(f.amount.value), on = f.on.value, unlock = f.unlock ? f.unlock.value || null : null; return !amount ? NO_NUMBER : !on ? 'Pick a date.' : on > today ? 'That date is in the future.' : unlock && unlock < on ? 'The unlock date is before the deposit.' : startsOk(x, on) || { amount, moved_on: on, unlock_on: unlock }; }, () => startsOk(x))) : none('No money in or out yet.')));
    $('fix-values').replaceChildren(...(vals.length ? vals.slice(0, shown).map((x) => line('account_values', x, usd(+x.value), nice(x.value_on) + ' · ' + fundOf(x.fund_id),
      () => [money('Value', 'value', x.value), day('Date', 'on', x.value_on, today)],
      (f) => { const value = C.readMoney(f.value.value), on = f.on.value; if(value === null) return NO_NUMBER; if(!on) return 'Pick a date.'; const c = C.checkValue({ value, on, today, moves: of(moves, x.investor_id, x.fund_id), values: [] }); return c.problem || { value, value_on: on }; })) : none('No values yet.')));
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
      if(r.error) return problem(r.error); await load(); pickers(); drawWeek(); drawFix(); return 'Saved. Investors see it now.';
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
  async function putContent(key, value){ const { error } = await sb.from('portal_content').upsert([{ key, value }], { onConflict: 'key' }); if(error) return problem(error); content[key] = value; return 'Saved. Investors see it now.'; }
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
  function draw(){ pickers(); drawWeek(); drawFix(); }
  let first = true;
  return {
    async people(list){ people = list; if(!(await load())) return; draw(); if(first){ first = false; drawWords(); } },
    terms: openTerms
  };
}
window.WYC_ADMIN = { start };
})();
