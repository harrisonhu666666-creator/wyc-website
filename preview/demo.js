/* Made-up investors for previewing the portal on this computer. Not part of the website:
   the deploy never copies this folder, and app.js asks for it only on 127.0.0.1 with ?demo=.
   It stands in for Supabase with the same calls, so the real page code runs unchanged.
   Real fund wording is private, so the words below are placeholders. If the git-ignored file
   notes/dashboard-wording.json exists on this computer, the preview uses that instead. */
(function(){
'use strict';
const TODAY = '2026-12-30', KEY = 'wyc-demo-db', C = window.WYC_CALC, iso = C.toIso, day = C.toDay;
const uid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

const PLACEHOLDER = {
  terms: { lock_months: 2, notice_count: 45, notice_unit: 'days', paid_days: 7, statement_days: 12, investor_share: 75, profit_note: 'Sample terms. Each investor sees the terms they signed.' },
  funds: [
    { name: 'Sample Fund A', about: 'Sample wording. The real text is written in the admin page.', risk: 'High. You could lose some or all of your money.', better_when: 'Sample wording.', worse_when: 'Sample wording.' },
    { name: 'Sample Fund B', about: 'Sample wording for a second fund.', risk: 'Higher than Sample Fund A. You could lose some or all of your money.', better_when: 'Sample wording.', worse_when: 'Sample wording.' }],
  strategy: { kicker: 'What we do with your money', headline: 'Sample headline goes here', pills: ['Sample label', 'Another label'],
    drawing: { title: 'Sample drawing title', up: 'Sample up label', down: 'Sample down label', none: 'Sample gap label', caption: 'A drawing of the idea, not real trades or prices.' },
    steps: [{ t: 'First step', d: 'Sample wording.' }, { t: 'Second step', d: 'Sample wording.' }, { t: 'Third step', d: 'Sample wording.' }],
    limits: [{ t: 'First limit', d: 'Sample wording.' }, { t: 'Second limit', d: 'Still to be written: [number]. Investors do not see this line yet.' }],
    past: [{ name: 'Sample Fund A', when: 'Since 2026', how: 'Sample wording', now: 'Running' }] },
  note: { label: 'Note for November', title: 'Sample note title', body: 'Sample wording for the monthly note.' }
};

// ── People ──
// Growth per month, then day by day with small made-up wobbles, so the preview looks like a real account.
const M = ['2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01', '2026-12-28'].map(day);
const seed = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
function growth(ret, amp, z){
  const out = new Map([[M[0], 1]]); let base = 1;
  for(let i = 0; i < 7; i++){
    const len = M[i + 1] - M[i], q = ret[i], walk = [0], off = M[i] - M[0];
    for(let j = 1; j <= len; j++) walk[j] = walk[j - 1] + seed(off + j + z * 500);
    for(let j = 1; j <= len; j++) out.set(M[i] + j, base * Math.exp(Math.log(1 + q / 100) * j / len + (q ? amp : 0) * (walk[j] - walk[len] * j / len)));
    base *= 1 + q / 100;
  }
  return out;
}
const PEOPLE = [
  { key: 'a', name: 'Alex Morgan', shows: 'daily values, one fund', every: 1, funds: { 0: [5, -2.5, 8, 3.5, -2, 4, 1.5] }, moves: [['2026-06-01', 0, 25000]] },
  { key: 'b', name: 'Jordan Lee', shows: 'two funds, one locked', every: 1, payout: 'USDT', funds: { 0: [0, 0, 0, 3.5, -2, 4, 1.5], 1: [0, 0, 0, 0, 0, 9, -2.5] }, moves: [['2026-09-01', 0, 50000], ['2026-11-01', 1, 20000]] },
  { key: 'c', name: 'Casey Quinn', shows: 'overall loss while locked, some days missing', every: 1, gaps: true, lock: 3, funds: { 0: [0, 0, 0, 0, -3, -6, 1.2] }, moves: [['2026-10-15', 0, 20000]] },
  { key: 'd', name: 'Robin Hale', shows: 'first week', every: 1, funds: { 0: [0, 0, 0, 0, 0, 0, 3] }, moves: [['2026-12-22', 0, 10000]] },
  { key: 'e', name: 'Taylor Brooks', shows: 'money in, no value yet', every: 0, funds: { 0: [0, 0, 0, 0, 0, 0, 0] }, moves: [['2026-12-29', 0, 15000]] },
  { key: 'f', name: 'Jamie Fox', shows: 'nothing yet', every: 0, funds: {}, moves: [], blank: true },
  { key: 'g', name: 'Morgan Ellis', shows: 'mid-month deposit, a withdrawal, few values', every: 7, funds: { 0: [2, 3.1, -1.4, 4.2, 1.1, -2.2, 2.4] }, moves: [['2026-06-08', 0, 40000], ['2026-08-13', 0, 10000], ['2026-11-18', 0, -15000]] },
  { key: 'h', name: 'Sam Rivers', shows: 'months with no values', every: 1, only: ['2026-10-01', '2026-10-31', '2026-11-30'], funds: { 0: [2, 5, 4, 3, -3, 4, 0] }, moves: [['2026-06-15', 0, 30000]] }
];

function build(words){
  const db = { profiles: [{ id: uid(1), full_name: 'Demo Admin', email: 'admin@example.com', role: 'admin', created_at: '2026-06-01T09:00:00Z' }],
    funds: words.funds.map((f, i) => ({ id: 'fund-' + (i + 1), sort: i, ...f })), portal_content: [{ key: 'strategy', value: words.strategy }, { key: 'note', value: words.note }],
    documents: [], money_moves: [], account_values: [], investor_terms: [] };
  let n = 100;
  PEOPLE.forEach((p, i) => {
    const id = uid(i + 10), first = p.name.split(' ')[0].toLowerCase();
    db.profiles.push({ id, full_name: p.name, email: first + '@example.com', role: 'investor', created_at: '2026-06-01T09:00:00Z' });
    if(!p.blank) db.investor_terms.push({ investor_id: id, ...words.terms, ...(p.lock ? { lock_months: p.lock } : {}), signed_on: p.moves[0][0], payout_in: p.payout || 'US dollars' });
    p.moves.forEach(([on, f, amt]) => db.money_moves.push({ id: uid(n++), investor_id: id, fund_id: 'fund-' + (f + 1), kind: amt < 0 ? 'out' : 'in', amount: Math.abs(amt), moved_on: on, unlock_on: amt < 0 ? null : C.addMonths(on, p.lock || words.terms.lock_months) }));
    for(const f in p.funds){
      if(!p.every) continue;
      const g = growth(p.funds[f], +f ? 0.026 : 0.012, +f), mine = p.moves.filter((m) => m[1] === +f), from = day(mine[0][0]);
      for(let d = M[7]; d >= from; d -= p.every){
        if(p.only && !p.only.includes(iso(d))) continue;
        if((d === from && p.every > 1) || (p.gaps && d < M[7] && seed(d) > 0.1)) continue;
        // money added is worth what it was on its day; money taken out leaves at that day's value
        const v = mine.filter((m) => day(m[0]) <= d).reduce((s, m) => s + m[2] * g.get(d) / g.get(day(m[0])), 0);
        db.account_values.push({ id: uid(n++), investor_id: id, fund_id: 'fund-' + (+f + 1), value_on: iso(d), value: Math.round(v * 100) / 100, source: 'file' });
      }
    }
    if(p.moves.length && p.every){
      const names = ['June', 'July', 'August', 'September', 'October', 'November'], start = Math.max(0, +p.moves[0][0].slice(5, 7) - 6);
      names.slice(start).forEach((m, k) => db.documents.push({ id: uid(n++), investor_id: id, kind: 'statement', title: 'Monthly statement', period: m + ' 2026', storage_path: id + '/' + m + '.pdf', created_at: `2026-${String(start + k + 7).padStart(2, '0')}-10T17:00:00Z` }));
      db.documents.push({ id: uid(n++), investor_id: id, kind: 'agreement', title: 'Signed agreement', period: '', storage_path: id + '/agreement.pdf', created_at: p.moves[0][0] + 'T17:00:00Z' });
    }
  });
  return db;
}

// ── The stand-in for Supabase ──
function client(db, meId){
  const save = () => { try{ sessionStorage.setItem(KEY, JSON.stringify(db)); }catch(e){} };
  const isAdmin = () => (db.profiles.find((p) => p.id === meId) || {}).role === 'admin';
  const mayRead = (t, r) => isAdmin() || t === 'funds' || t === 'portal_content' || (t === 'profiles' ? r.id : r.investor_id) === meId;
  const wait = (v) => new Promise((ok) => setTimeout(ok, 60, v));
  function from(t){
    const q = { op: 'read', where: [], sort: [], lo: 0, hi: Infinity };
    const run = () => {
      const hit = (r) => q.where.every(([k, v]) => String(r[k]) === String(v));
      if(q.op !== 'read' && !isAdmin()) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
      if(q.op === 'add'){
        for(const row of [].concat(q.rows)){
          const keys = q.on ? q.on.split(',') : [{ portal_content: 'key', investor_terms: 'investor_id' }[t] || 'id'];
          const old = q.up && db[t].find((r) => keys.every((k) => String(r[k]) === String(row[k])));
          if(old) Object.assign(old, row); else db[t].push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...row });
        }
        save(); return { data: null, error: null };
      }
      if(q.op === 'edit'){ db[t].filter(hit).forEach((r) => Object.assign(r, q.rows)); save(); return { data: null, error: null }; }
      if(q.op === 'del'){ db[t] = db[t].filter((r) => !hit(r)); save(); return { data: null, error: null }; }
      let list = db[t].filter((r) => mayRead(t, r) && hit(r)).map((r) => ({ ...r }));
      list.sort((a, b) => { for(const [k, up] of q.sort){ const x = a[k] ?? '', y = b[k] ?? ''; if(x !== y) return (x < y ? -1 : 1) * (up ? 1 : -1); } return 0; });
      list = list.slice(q.lo, q.hi + 1);
      return { data: q.one ? list[0] || null : list, error: null };
    };
    const api = { select: () => api, eq: (k, v) => { q.where.push([k, v]); return api; }, order: (k, o) => { q.sort.push([k, !o || o.ascending !== false]); return api; }, range: (a, b) => { q.lo = a; q.hi = b; return api; },
      maybeSingle: () => { q.one = true; return api; }, insert: (rows) => { q.op = 'add'; q.rows = rows; return api; }, upsert: (rows, o) => { q.op = 'add'; q.up = true; q.rows = rows; q.on = o && o.onConflict; return api; },
      update: (rows) => { q.op = 'edit'; q.rows = rows; return api; }, delete: () => { q.op = 'del'; return api; }, then: (ok, no) => wait().then(run).then(ok, no) };
    return api;
  }
  const file = () => URL.createObjectURL(new Blob(['Preview file. Made-up investor, no real data.'], { type: 'text/plain' }));
  return { from,
    auth: { getSession: async () => ({ data: { session: { user: { id: meId, email: (db.profiles.find((p) => p.id === meId) || {}).email } } } }), signOut: async () => { sessionStorage.removeItem('wyc-demo'); sessionStorage.removeItem(KEY); } },
    storage: { from: () => ({ createSignedUrl: async () => wait({ data: { signedUrl: file() }, error: null }), upload: async () => wait({ data: {}, error: null }), remove: async () => ({ data: [], error: null }) }) },
    functions: { invoke: async () => wait({ data: { error: 'Sign-in links are off in the preview.' }, error: null }) } };
}

window.WYC_DEMO = {
  today: TODAY,
  async createClient(who){
    let db = null; try{ db = JSON.parse(sessionStorage.getItem(KEY)); }catch(e){}
    if(!db){
      let words = PLACEHOLDER;
      try{ const r = await fetch('/notes/dashboard-wording.json', { cache: 'no-store' }); if(r.ok) words = { ...PLACEHOLDER, ...(await r.json()) }; }catch(e){}
      db = build(words); try{ sessionStorage.setItem(KEY, JSON.stringify(db)); }catch(e){}
    }
    const i = PEOPLE.findIndex((p) => p.key === who);
    return client(db, i < 0 ? uid(1) : uid(i + 10));
  },
  // A small switcher under the page, so each case can be opened in one click.
  bar(who, here){
    const box = document.createElement('p'), sel = document.createElement('select');
    box.className = 'demo-bar'; box.append('Preview on this computer. The investors and balances are made up. ETH prices are real. ');
    sel.setAttribute('aria-label', 'Preview as');
    [...PEOPLE.map((p) => [p.key, p.name + ': ' + p.shows]), ['admin', 'Harrison: the admin page']].forEach(([v, t]) => { const o = new Option(t, v); o.selected = v === who; sel.append(o); });
    sel.addEventListener('change', () => { location.href = '/investor-portal/' + (sel.value === 'admin' ? 'admin' : 'account') + '/?demo=' + sel.value; });
    box.append(sel); here.append(box);
  }
};
})();
