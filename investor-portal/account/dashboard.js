/* Investor dashboard. Draws one investor's account from the database rows it is given.
   Every tab is drawn once; a click only shows, slides or fades what is already there.
   All sums are in calc.js. All investor data and fund wording come from Supabase, never from this file. */
(function(){
'use strict';
const C = window.WYC_CALC, root = document.documentElement, $ = (id) => document.getElementById(id);
const { statements: STATEMENTS = false, agreements: AGREEMENTS = false } = window.WYC_SHOW || {}, DOCS = STATEMENTS || AGREEMENTS;   // switched in config.js
const FEED = 'https://data-api.binance.vision/api/v3/', NS = 'http://www.w3.org/2000/svg';
const EASE = 'cubic-bezier(.22,1,.36,1)', calm = matchMedia('(prefers-reduced-motion: reduce)');
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ── Small helpers ──
function h(tag, cls, ...kids){ const n = document.createElement(tag); if(cls) n.className = cls; n.append(...kids.filter((k) => k != null)); return n; }
function icon(id, size = 18){ const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + id); s.append(u); return s; }
const say = (id, text) => { $(id).textContent = text; };
const show = (el, on) => { (typeof el === 'string' ? $(el) : el).hidden = !on; };
const N0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }), N2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sign = (n, zero) => n < 0 ? '−' : zero ? '' : '+';
const usd = (n) => (Math.round(n) < 0 ? '−' : '') + '$' + N0.format(Math.abs(Math.round(n)));
const sUsd = (n) => sign(Math.round(n), !Math.round(n)) + '$' + N0.format(Math.abs(Math.round(n)));
const usd2 = (n) => '$' + N2.format(n), sUsd2 = (n) => sign(n, !n) + '$' + N2.format(Math.abs(n));
const pct = (r) => { const v = Math.round(r * 1000) / 10; return sign(v, !v) + Math.abs(v).toFixed(1) + '%'; };
const plain = (n) => String(Math.round(n * 100) / 100);
const parts = (day) => { const d = new Date(day * 86400000); return { d: d.getUTCDate(), m: d.getUTCMonth(), y: d.getUTCFullYear() }; };
const short = (day) => { const p = parts(day); return p.d + ' ' + MON[p.m].slice(0, 3); };
const mid = (day) => short(day) + ' ' + parts(day).y;
const long = (day) => { const p = parts(day); return p.d + ' ' + MON[p.m] + ' ' + p.y; };
const count = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const and = (list) => list.length < 3 ? list.join(' and ') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
// Wording that still has [brackets] is unfinished, so investors never see it.
const open = (s) => /[[\]]/.test(s || '');
const done = (s) => (s || '').replace(/\[[^\]]*(\]|$)/g, '[]').split(/(?<=[.!?])\s+/).filter((x) => x && !open(x)).join(' ');
const ready = (o) => o && Object.values(o).every((v) => typeof v !== 'string' || !open(v)) && Object.values(o).some((v) => typeof v === 'string' && v.trim());

// ── Day / Night ──
const themeBtns = [...document.querySelectorAll('#themes button')];
const markTheme = () => themeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.set === root.dataset.theme)));
themeBtns.forEach((b) => b.addEventListener('click', () => {
  if(b.dataset.set === root.dataset.theme) return;
  slide(b, 'aria-pressed', 'true'); root.dataset.theme = b.dataset.set; markTheme();
  try{ sessionStorage.setItem('wyc-theme', b.dataset.set); }catch(e){}
}));
markTheme();
// The browser works out the other colours once, unseen, so the first real switch is as quick as the rest.
function warmTheme(){ const now = root.dataset.theme; root.classList.add('still'); root.dataset.theme = now === 'dark' ? 'light' : 'dark'; getComputedStyle(document.body).color; root.dataset.theme = now; getComputedStyle(document.body).color; root.classList.remove('still'); }
say('year', new Date().getFullYear());

// The new thumb starts where the old one was and slides home.
function slide(btn, attr, value){
  const old = btn.parentElement.querySelector(`[${attr}="${value}"]`);
  if(!old || old === btn || calm.matches) return;
  const f = old.getBoundingClientRect(), g = btn.getBoundingClientRect();
  btn.querySelector('.thumb').animate([{ transform: `translateX(${f.left - g.left}px) scaleX(${f.width / g.width})` }, { transform: 'none' }], { duration: 480, easing: EASE });
}

// ── Tabs ──
// While statements and agreements are switched off there is no Documents tab, and #documents opens the Overview.
document.querySelectorAll('#tabs [data-go="documents"]').forEach((b) => { b.hidden = false; }); if(!DOCS) document.querySelectorAll('[data-go="documents"],[data-tab="documents"]').forEach((x) => x.remove());
const tabBtns = [...document.querySelectorAll('#tabs button')], names = tabBtns.map((b) => b.dataset.go);
let tab = names.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
let openTab = () => {};
const nextFrame = (fn) => requestAnimationFrame(() => setTimeout(fn, 0));
function goTo(name, push){
  if(name === tab) return;
  const btn = tabBtns.find((b) => b.dataset.go === name), nav = btn.parentElement;
  const left = nav.scrollLeft + btn.getBoundingClientRect().left - nav.getBoundingClientRect().left - 40;
  slide(btn, 'aria-current', 'page');
  tab = name; paintTab(); nextFrame(openTab);                                          // header now, panel a frame later: two short steps
  nav.scrollTo({ left, behavior: calm.matches ? 'auto' : 'smooth' });
  if(push) history.pushState(null, '', '#' + name);
}
function paintTab(){
  tabBtns.forEach((b) => b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  document.querySelectorAll('#heads .head').forEach((x) => x.classList.toggle('on', x.dataset.tab === tab));
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]'); if(!b) return;
  goTo(b.dataset.go, true);
  if(!b.closest('#tabs') && scrollY > 60) scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
});
addEventListener('popstate', () => goTo(names.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview', false));

// ── Live ETH price: shown only while it is fresh ──
async function feed(path){
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try{ const r = await fetch(FEED + path, { signal: stop.signal, referrerPolicy: 'no-referrer', credentials: 'omit' }); if(!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); }
}
// One price every 5 seconds for the whole page: the header and the market panel. Nothing is asked for while the page is hidden.
function livePrice(){
  const FRESH = 20000, market = window.WYC_MARKET.start({ feed, slide, nextFrame, usd, usd2, calm }); let seen = 0, busy = false;
  const old = () => Date.now() - seen > FRESH, drop = () => { if(old()){ show('price', false); market.hide(); } };
  async function tick(){
    if(document.hidden || busy) return;
    busy = true;
    try{
      const j = await feed('ticker/24hr?symbol=ETHUSDT'), p = +j.lastPrice, c = +j.priceChangePercent;
      if(!(p > 0) || !isFinite(c)) throw new Error('bad price');
      seen = Date.now(); say('price-now', usd2(p)); say('price-move', pct(c / 100) + ' in 24h'); show('price', true); market.price(j);
    }catch(e){ drop(); }
    busy = false;
  }
  tick(); setInterval(() => { if(!document.hidden && !busy) drop(); tick(); }, 5000);
  document.addEventListener('visibilitychange', () => { if(document.hidden) return; if(old()){ show('price', false); market.wait(); } tick(); });
}
async function ethCloses(today){
  const map = new Map(), pages = await Promise.all(C.ethPages(today).map((d) => feed('klines?symbol=ETHUSDT&interval=1d&limit=1000&startTime=' + d * 86400000)));
  pages.flat().forEach((r) => map.set(Math.round(r[0] / 86400000), +r[4]));
  return map;
}

// ── Start ──
async function start(ctx){
  const { sb, who, isAdmin, viewId } = ctx, id = viewId || who.user.id;
  $('signout').addEventListener('click', ctx.signOut);
  show('toadmin', isAdmin);
  livePrice();
  setTimeout(() => root.classList.add('nightready'), 1500);   // fetch the other glass picture once the page is up
  if(!who.profile){ say('msg', 'Your account is not set up yet. Please email ' + ctx.contact + '.'); show('msg', true); return; }

  // Rows come 1,000 at a time at most, so ask until there are no more.
  const all = async (make) => { const out = []; for(let i = 0; ; i += 1000){ const { data, error } = await make().range(i, i + 999); if(error) throw error; out.push(...data); if(data.length < 1000) return out; } };
  const one = async (q) => { const { data, error } = await q; if(error) throw error; return data; };
  let d;
  try{
    const [profile, moves, values, terms, docs, funds, content] = await Promise.all([
      viewId ? one(sb.from('profiles').select('id, full_name, email').eq('id', id).maybeSingle()) : who.profile,
      all(() => sb.from('money_moves').select('id, fund_id, kind, amount, moved_on, unlock_on').eq('investor_id', id).order('moved_on').order('id')),
      all(() => sb.from('account_values').select('id, fund_id, value_on, value').eq('investor_id', id).order('value_on').order('id')),
      one(sb.from('investor_terms').select('*').eq('investor_id', id).maybeSingle()),
      !DOCS ? [] : all(() => sb.from('documents').select('id, kind, title, period, storage_path, created_at').eq('investor_id', id).order('created_at', { ascending: false }).order('id')),
      one(sb.from('funds').select('*').order('sort').order('id')),
      one(sb.from('portal_content').select('key, value'))
    ]);
    d = { profile, moves, values, terms: terms || {}, docs, funds, content: Object.fromEntries(content.map((c) => [c.key, c.value])) };
  }catch(e){ console.error(e); say('msg', 'Your account could not be loaded. Please reload the page.'); show('msg', true); return; }
  if(!d.profile){ say('msg', 'That investor was not found.'); show('msg', true); return; }
  if(viewId){ const a = h('a', null, 'Back to admin'); a.href = '/investor-portal/admin/'; $('viewing').append('This is what ' + (d.profile.full_name || 'this investor') + ' sees. ', a); show('viewing', true); }

  const acc = C.account({ moves: d.moves, values: d.values, today: ctx.today });
  const V = { ...ctx, ...d, acc, now: C.toDay(ctx.today), fundName: (x) => { const f = d.funds.find((y) => y.id === x); return f && !open(f.name) ? f.name : 'Your fund'; }, email: d.profile.email || (viewId ? '' : who.user.email) };
  // Every balance and return is counted before WYC takes its share of profit, and the page says so beside each one.
  const cut = V.terms.investor_share == null ? null : 100 - V.terms.investor_share; V.before = cut === 0 ? '' : 'efore WYC’s ' + (cut === null ? '' : plain(cut) + '% ') + 'share of profit';
  V.weekly = acc.state === 'live' && acc.week.kind !== 'longer'; show('weekly', V.weekly);   // only say "every week" when it is true
  V.name = d.profile.full_name || V.email; V.latest = !STATEMENTS ? undefined : d.docs.filter((x) => x.kind === 'statement').sort((a, b) => periodOf(b) - periodOf(a))[0];

  // ETH prices usually arrive with the account. If they are slow, the page opens and they join when ready.
  let eth = null;
  const prices = acc.state === 'live' ? ethCloses(V.now).then((m) => { eth = C.eth(acc, m); }).catch(() => {}) : Promise.resolve();
  await Promise.race([prices, new Promise((ok) => setTimeout(ok, 900))]);
  const early = eth;
  heads(V, eth); overview(V, eth); performancePage(V, eth); strategy(V); accountPage(V); if(DOCS) documentsPage(V);
  if(ctx.demo){ $('foot-l').replaceWith(h('span', null)); ctx.demo(document.querySelector('.foot').firstChild); }
  const panels = [...document.querySelectorAll('main .tab')];
  openTab = () => panels.forEach((x) => x.classList.toggle('on', x.dataset.tab === tab));
  paintTab(); openTab();
  const nav = $('tabs'), cur = nav.querySelector('[aria-current]'); nav.scrollLeft = cur.offsetLeft - nav.offsetLeft - 40;
  // Lay out the closed tabs one at a time while nothing is happening, so the first click on each is quick.
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 60)), rest = panels.filter((x) => x.dataset.tab !== tab);
  const warm = () => { const x = rest.shift(); if(!x){ warmTheme(); return; } x.classList.add('warm'); x.offsetHeight; idle(() => { x.classList.remove('warm'); idle(warm); }); };
  setTimeout(warm, 1300);
  if(!early) prices.then(() => { if(eth){ heads(V, eth, true); chart.addEth(eth); weekBars(V, eth); performancePage(V, eth); } });
}

// ── Header ──
function heads(V, eth, onlyPerformance){
  const { acc } = V, first = (V.profile.full_name || '').trim().split(/\s+/)[0], hr = new Date().getHours();
  const hello = (hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : ''), up = acc.updated != null ? 'Updated ' + long(acc.updated) : null;
  const wk = acc.week, st = V.content.strategy || {}, live = acc.state === 'live';
  const set = {
    overview: live ? [hello + '. Your account is worth', usd(acc.value), [sUsd(acc.gain) + ' since you joined', wk.kind === 'first' ? null : pct(wk.r) + (wk.kind === 'week' ? ' this week' : ' since ' + short(wk.from)), up, V.before && 'B' + V.before]]
      : acc.state === 'waiting' ? [hello + '. We have received', usd(acc.value), ['Money in on ' + long(acc.moves[acc.moves.length - 1].day), 'First update on its way']]
      : [hello, 'Your account is being set up', []],
    performance: ['Your return since you joined', live ? pct(acc.twr) : 'Not yet', live ? [eth && eth.total !== null ? 'ETH ' + pct(eth.total) + ' over the same time' : null, up, V.before && 'B' + V.before] : ['Shown after your first update']],
    strategy: [done(st.kicker) || 'What we do with your money', done(st.headline) || 'Our strategy', (st.pills || []).filter((x) => x && !open(x))],
    account: [V.name, acc.state === 'empty' ? 'Your account is being set up' : 'Your account is active', acc.state === 'empty' ? [] : ['Investor since ' + mid(acc.first), and(acc.funds.map((f) => V.fundName(f.id)))]],
    documents: [!STATEMENTS ? 'Your agreement' : AGREEMENTS ? 'Monthly statements and your agreement' : 'Your monthly statements', 'Your documents', V.latest && V.latest.period ? ['Latest: ' + V.latest.period] : []]
  };
  document.querySelectorAll('#heads .head').forEach((box) => {
    if(onlyPerformance && box.dataset.tab !== 'performance') return;
    const [k, big, pills] = set[box.dataset.tab], words = /[a-z]/i.test(big), h1 = h('h1', words ? 'words' : ''), row = h('div', 'pills');
    h1.setAttribute('aria-label', big);
    (words ? big.split(' ') : [...big]).forEach((c, i) => { const s = h('span', null, c); s.setAttribute('aria-hidden', 'true'); s.style.setProperty('--w', (0.06 + i * (words ? 0.07 : 0.045)).toFixed(3) + 's'); h1.append(s); });
    pills.filter(Boolean).forEach((p, i) => { const s = h('span', null, p); s.style.setProperty('--w', (0.25 + i * 0.07).toFixed(2) + 's'); row.append(s); });
    box.replaceChildren(h('p', 'k', k), h1, row);
  });
  if(onlyPerformance) return;
  if(V.name){ say('me', V.name); show('me', true); }
  if(V.latest){ $('latest').firstElementChild.textContent = statementName(V.latest); show('latest', true); }
}
// The month a statement is for, so an old one uploaded late is not called the latest. Without a month, the day it was added decides.
const periodOf = (doc) => { const [, m, y] = (doc.period || '').match(/^\s*([A-Z][a-z]+)\s+(\d{4})\s*$/) || []; return MON.includes(m) ? +y * 12 + MON.indexOf(m) : C.monthOf(C.toDay(doc.created_at)) - 1; };
const statementName = (doc) => { const m = (doc.period || '').trim().split(/\s+/)[0]; return MON.includes(m) ? m + ' statement' : 'Latest statement'; };

// ── Overview ──
function overview(V, eth){
  const { acc, terms } = V, live = acc.state === 'live', has = acc.state !== 'empty';
  document.querySelectorAll('[data-need="money"]').forEach((x) => { x.hidden = !has; });
  show('ov-wait', !has); say('ov-wait-t', 'Nothing here yet'); say('ov-wait-d', 'Your numbers appear here once your first deposit arrives.');
  if(has){
    chart.draw(V, eth);
    const g = acc.gain, lost = g < 0, inPart = Math.min(acc.put, acc.put + g), whole = Math.max(acc.put, acc.put + g);
    say('gain-t', lost ? 'Your loss so far' : 'Your gain so far'); say('gain', live ? sUsd(g) : '$0'); say('gain-n', live && V.before ? 'B' + V.before + '.' : ''); show('gain-n', live && !!V.before); say('gain-p', live ? pct(acc.gainPct) + ' of what you put in' : 'Starts with your first update');
    $('bar-in').style.width = Math.max(0, inPart / whole * 100) + '%'; say('bar-a', lost ? (acc.out ? 'Left or taken out' : 'Left') : 'You put in'); say('bar-b', lost ? 'Loss' : live ? 'Gain' : '');
    $('money-facts').replaceChildren(...[['You put in', usd(acc.put)], [acc.updated != null ? 'Worth on ' + short(acc.series[acc.series.length - 1].day) : 'Worth now', usd(acc.value)], ['Taken out', usd(acc.out)], ['Investor since', MON[parts(acc.first).m].slice(0, 3) + ' ' + parts(acc.first).y]].map(([a, b]) => h('div', null, h('span', 'small', a), h('b', null, b))));

    show('week-card', live);
    if(live){ const w = acc.week; say('week-t', w.kind === 'week' ? 'This week' : w.kind === 'first' ? 'Your first days' : 'Since ' + long(w.from)); say('week-usd', sUsd(w.gain)); say('week-p', pct(w.r)); say('week-n', 'Left of the line is a loss. Right is a gain.' + (V.before ? ' B' + V.before + '.' : '')); weekBars(V, eth); }

    // Where the money is
    const R = 2 * Math.PI * 60, colors = ['var(--s1)', 'var(--s2)', 'var(--s4)', 'var(--eth)'], ring = document.createElementNS(NS, 'g'); let off = 0;
    ring.setAttribute('transform', 'rotate(-90 74 74)'); ring.setAttribute('fill', 'none'); ring.setAttribute('stroke-width', '22');
    const shown = acc.funds.filter((f) => f.value > 0), late = new Set(shown.map((f) => f.asOf)).size > 1;
    $('fund-list').replaceChildren(...shown.map((f, i) => {
      const c = document.createElementNS(NS, 'circle'), len = f.share * R, col = colors[i % 4], dot = h('i');
      [['cx', 74], ['cy', 74], ['r', 60], ['stroke-dasharray', (shown.length === 1 ? R : Math.max(1, len - 4)) + ' ' + R], ['stroke-dashoffset', -off]].forEach(([k, v]) => c.setAttribute(k, v));
      c.style.stroke = col; dot.style.background = col; ring.append(c); off += len;
      return h('li', null, dot, h('div', null, h('span', null, V.fundName(f.id)), h('span', 'small', usd(f.value) + (late && f.asOf != null ? ' on ' + short(f.asOf) : ''))), h('b', null, Math.round(f.share * 100) + '%'));
    }));
    $('ring').replaceChildren(ring); show($('ring'), shown.length > 0);

    // Taking money out
    const next = acc.unlocks[0], notice = noticeText(terms);
    say('free', usd(acc.free));
    $('out-facts').replaceChildren(...facts([['Still locked', usd(acc.locked)], ['Next unlock', next ? mid(next.day) : 'None'], ['Notice needed', notice]]));
    say('out-note', acc.updated != null ? 'Based on ' + parts(acc.updated).d + ' ' + MON[parts(acc.updated).m] + (V.before ? ', b' + V.before : '') + '. ' + (acc.locked > 0 ? 'Profit on a locked deposit is locked with it. ' : '') + 'What you receive depends on the value on the day you take it out.' : (acc.locked > 0 ? 'Profit on a locked deposit is locked with it. ' : '') + 'What you receive depends on the value on the day you take it out.');
  }
  // Monthly note
  const n = V.content.note || {}, title = done(n.title);
  show('note', !!title); say('note-k', done(n.label)); say('note-t', title); say('note-d', done(n.body));
  if(V.latest){ const s = statementName(V.latest); say('note-go', 'Open the ' + (s === 'Latest statement' ? 'latest statement' : s)); show('note-go', true); }
  // What happens next
  const list = [];
  if(has && !live) list.push(['Soon', 'Your first update']);
  const lastM = has ? C.monthOf(V.now) : null;
  if(STATEMENTS && has && terms.statement_days != null){
    // the statement for last month until it is due, then the one for this month
    let m = C.monthOf(V.now) - 1, by = C.workingDay(m + 1, terms.statement_days);
    const got = V.latest && V.latest.period === MON[((m % 12) + 12) % 12] + ' ' + Math.floor(m / 12);
    if(got || by < V.now || m < C.monthOf(acc.first)){ m = lastM; by = C.workingDay(m + 1, terms.statement_days); }
    list.push(['By ' + short(by), MON[m % 12] + ' statement arrives here']);
  }
  acc.unlocks.slice(0, 4).forEach((u) => list.push([short(u.day), 'Your ' + usd(u.amount) + ' deposit in ' + V.fundName(u.fund_id) + ' and any profit on it are no longer locked']));
  if(acc.free > 0) list.push(['Any day', 'Ask to take money out.' + (terms.notice_count > 0 ? ' It is paid ' + (terms.paid_days ? 'within ' + count(terms.paid_days, 'business day') + ' after ' + noticeText(terms) + '’ notice.' : noticeText(terms) + ' after you ask.') : terms.paid_days ? ' It is paid within ' + count(terms.paid_days, 'business day') + '.' : '')]);
  show('next-card', list.length > 0);
  $('next').replaceChildren(...list.map(([a, b]) => h('div', 'next', h('b', null, a), h('span', null, b))));
}
const noticeText = (t) => t.notice_count == null ? '' : t.notice_count === 0 ? 'None' : count(t.notice_count, (t.notice_unit || 'months').replace(/s$/, ''));
const facts = (list) => list.filter((x) => x[1]).map(([a, b]) => h('div', null, h('span', null, a), h('b', null, b)));

// A bar from the middle: left is a loss, right is a gain.
function bar(name, r, max, color){
  const w = Math.min(50, Math.abs(r) / max * 50), i = h('i');
  i.style.cssText = `left:${r < 0 ? 50 - w : 50}%;width:${w}%;background:${color};transform-origin:${r < 0 ? 'right' : 'left'}`;
  return h('div', 'bar', h('div', null, h('span', null, name), h('b', null, pct(r))), h('div', 'track', i));
}
function weekBars(V, eth){
  const r = V.acc.week.r, e = eth && eth.week, max = Math.max(0.1, Math.abs(r), Math.abs(e || 0));
  $('week-bars').replaceChildren(...[bar('Your account', r, max, 'var(--s1)'), eth && e !== null ? bar('ETH', e, max, 'var(--eth)') : null].filter(Boolean));
}

// ── The chart ──
const chart = (() => {
  const H = 400, TAG = 44, NEAR = 48, FAR = 130, plot = $('plot'), hit = $('hit'), views = {}, btns = [...document.querySelectorAll('#views button')];
  let acc, base, view = 'account', W = 0, capW = 150, at = 0, marks = [], pts = [], pieces = [], band = [], x = () => 0;
  const y = (v, a) => (a.hi - v) / (a.hi - a.lo);                                       // 0 top, 1 bottom
  const f1 = (n) => (Math.round(n * 10) / 10);
  // Paths are drawn once, on the Account scale. Another view only stretches them.
  const path = (pieces) => { const X = (d) => f1(x(d) * 1000), Y = (v) => f1(y(v, base) * 300); let s = '';
    for(const p of pieces){ if(p.step){ s += `L${X(p.step.day)} ${Y(p.step.b)}`; continue; } if(!s) s = `M${X(p.c[0])} ${Y(p.c[1])}`; s += `C${X(p.c[2])} ${Y(p.c[3])} ${X(p.c[4])} ${Y(p.c[5])} ${X(p.c[6])} ${Y(p.c[7])}`; } return s; };
  const ends = (pieces) => pieces.flatMap((p) => p.step ? [p.step.a, p.step.b] : [p.c[1], p.c[7]]);

  function draw(V, eth){
    acc = V.acc; const s = acc.series, ok = s.length > 1, first = s[0].day, last = s[s.length - 1].day;
    [plot, $('xaxis'), $('views')].forEach((e) => { e.hidden = !ok; });
    const card = plot.parentElement, old = card.querySelector('.wait'); if(old) old.remove();
    if(!ok){ card.append(h('p', 'mid wait', 'Your line starts here with your next update.')); return; }
    x = (d) => (d - first) / (last - first);
    pieces = C.curve(s, acc.moves); const steps = pieces.filter((p) => p.step).map((p) => p.step);
    base = views.account = C.closeAxis(ends(pieces));   // ETH and Money in keep wider axes of their own
    const line = path(pieces); $('p-acc').setAttribute('d', line); $('p-area').setAttribute('d', line + 'L1000 9000L0 9000Z');
    // Money in: a staircase
    let net = acc.moves.filter((m) => m.day === first).reduce((t, m) => t + m.net, 0), stairs = `M0 ${f1(y(net, base) * 300)}`; const nets = [net];
    steps.forEach((p) => { stairs += `H${f1(x(p.day) * 1000)}`; net += p.net; nets.push(net); stairs += `V${f1(y(net, base) * 300)}`; });
    $('p-money').setAttribute('d', stairs + 'H1000'); views.money = C.axis([...ends(pieces), ...nets], 0.3);
    // Labels on deposits and withdrawals. When there are many, close ones share a label.
    const groups = []; steps.forEach((p) => { const g = groups[groups.length - 1]; if(steps.length > 4 && g && x(p.day) - x(g.day) < 0.12){ g.net += p.net; g.n++; g.day = p.day; g.a = p.a; g.b = p.b; } else groups.push({ ...p, n: 1 }); });
    marks = groups.map((g) => ({ ...g, el: h('span', 'mark', (g.net < 0 ? 'Took out ' : 'Added ') + usd(Math.abs(g.net)) + (g.n > 1 ? ' (' + g.n + ' times)' : '')) }));
    $('marks').replaceChildren(...marks.map((m) => m.el));
    if(eth) addEth(eth);
    pts = s.filter((p) => p.dot); ticks(); at = pts.length - 1; hit.setAttribute('aria-valuemax', at);
    new ResizeObserver(() => { const w = plot.clientWidth; if(!w || w === W) return; W = w; marks.forEach((m) => { m.w = m.el.offsetWidth; }); xLabels(); dots(); trace(); place(); }).observe(plot);
  }
  // Where the line runs: its lowest and highest value in every 4 pixels, so the value tag can keep clear of it.
  function trace(){
    band = Array.from({ length: Math.ceil(W / 4) + 1 }, () => [Infinity, -Infinity]); let last = null;
    const put = (day, v) => { const c = Math.round(x(day) * W / 4), a = last || [c, v]; for(let i = a[0]; i <= c; i++){ const b = band[i], w = c === a[0] ? v : a[1] + (v - a[1]) * (i - a[0]) / (c - a[0]); b[0] = Math.min(b[0], w, i === c ? v : w); b[1] = Math.max(b[1], w); } last = [c, v]; };
    for(const p of pieces){ if(p.step){ put(p.step.day, p.step.a); put(p.step.day, p.step.b); continue; } const c = p.c, n = Math.max(1, Math.ceil((x(c[6]) - x(c[0])) * W / 4));
      for(let i = 0; i <= n; i++){ const t = i / n, u = 1 - t; put(c[0] + (c[6] - c[0]) * t, u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7]); } }
  }
  // A small dot on every report date. Only if two would touch is one left out; the pointer still finds them all.
  function dots(){
    const GAP = 11, px = (p) => x(p.day) * W, end = pts[pts.length - 1], keep = [];
    pts.forEach((p) => { if(!keep.length || p === end || (px(p) - px(keep[keep.length - 1]) >= GAP && px(end) - px(p) >= GAP)) keep.push(p); });
    const d = keep.map((p) => `M${f1(x(p.day) * 1000)} ${f1(y(p.value, base) * 300)}h.01`).join(''); $('p-ring').setAttribute('d', d); $('p-dots').setAttribute('d', d);
  }
  function addEth(eth){
    if(!base) return;
    const pieces = C.curve(eth.line, acc.moves);
    $('p-eth').setAttribute('d', path(pieces)); views.eth = C.axis([...acc.series.map((p) => p.value), ...eth.line.map((p) => p.value)], 0.3);
    btns.find((b) => b.dataset.view === 'eth').hidden = false; ticks();
  }
  function ticks(){
    $('ticks').replaceChildren(...Object.entries(views).map(([k, a]) => { const g = h('div', 'ticks' + (k === view ? ' on' : '')); g.dataset.view = k;
      g.append(...a.ticks.map((v) => { const l = h('div', null, h('span', null, a.hi >= 5000 && a.step >= 100 ? '$' + plain(v / 1000) + 'k' : '$' + N0.format(v))); l.style.top = y(v, a) * 100 + '%'; return l; })); return g; }));
  }
  function xLabels(){
    const first = acc.series[0].day, last = acc.series[acc.series.length - 1].day, days = last - first, list = [];
    if(days < 62){ const step = Math.max(1, Math.ceil(days / Math.min(4, Math.floor(W / 64)))); for(let d = first; d < last; d += step) list.push([d, short(d)]); }   // whole days, evenly spaced
    else { const step = Math.max(1, Math.ceil(42 / (W * 30.4 / days))); for(let m = C.monthOf(first), i = 0; m <= C.monthOf(last); m++, i++) if(i % step === 0){ const d = Math.max(first, C.monthEnd(m - 1) + 1); list.push([d, parts(d).m === 0 ? String(parts(d).y) : MON[parts(d).m].slice(0, 3)]); } }
    let prev = -99;
    $('xaxis').replaceChildren(...list.map(([d, name]) => { const px = x(d) * W; if(px - prev < 34 || px > W - 24) return null; prev = px; const e = h('span', null, name); e.style.left = px + 'px'; return e; }).filter(Boolean));
  }
  function place(){                                                                     // everything that moves with the view or the pointer
    const a = views[view], p = pts[at], px = x(p.day) * W, py = y(p.value, a) * H, half = capW / 2;
    $('rule').style.transform = `translateX(${px}px)`; $('dot').style.transform = `translate(${px}px,${py}px)`;
    const put = [];
    marks.forEach((m) => { const mx = x(m.day) * W, left = mx - m.w - 8 >= 0, X = left ? mx - m.w - 8 : Math.min(mx + 8, W - m.w); let Y = Math.max(0, Math.min(H - 28, (y(m.a, a) + y(m.b, a)) / 2 * H - 14));
      for(let k = 0; k < 8 && put.some((q) => Math.abs(q[1] - Y) < 30 && X < q[0] + q[2] + 4 && q[0] < X + m.w + 4); k++) Y = Y + 32 > H - 28 ? 0 : Y + 32;
      put.push([X, Y, m.w]); m.el.style.transform = `translate(${X}px,${Y}px)`; });
    // The value tag stays beside its dot. Of the places there, it takes one that is clear of the line, the dots and the labels; if there is none, the one that covers least.
    const clampX = (X) => Math.max(-20, Math.min(W - capW, X)), rows = band.map(([lo, hi]) => lo <= hi ? [y(hi, a) * H, y(lo, a) * H] : null);
    let spot = [clampX(px - half), 0], best = Infinity;
    const tryAt = (X, Y, more) => {
      if(Y < -22 || Y > H - TAG) return;
      const dx = Math.max(X - px, 0, px - X - capW), dy = Math.max(Y - py, 0, py - Y - TAG), gap = Math.hypot(dx, dy); if(gap < 8 || gap > (dx ? NEAR : FAR)) return;                 // further off only when the dot's own marker line runs through it
      let hidden = 0; for(let i = Math.max(0, Math.floor((X - 4) / 4)); i <= Math.min(rows.length - 1, Math.ceil((X + capW + 4) / 4)); i++) if(rows[i] && rows[i][1] > Y - 4 && rows[i][0] < Y + TAG + 4) hidden++;
      pts.forEach((q) => { const qx = x(q.day) * W, qy = y(q.value, a) * H; if(q !== p && qx > X - 5 && qx < X + capW + 5 && qy > Y - 5 && qy < Y + TAG + 5) hidden += 10; });
      if(put.some((q) => X < q[0] + q[2] + 4 && q[0] < X + capW + 4 && Y < q[1] + 32 && q[1] < Y + TAG + 4)) hidden += 40;
      const far = gap + Math.abs(X + half - px) * 0.2 + more + (hidden && 1000 + hidden * 20); if(far < best){ best = far; spot = [X, Y]; }
    };
    const xs = [...new Set([px - half, ...Array.from({ length: Math.ceil((capW + 40) / 8) + 1 }, (_, i) => px - capW - 20 + i * 8)].map(clampX))];
    for(const X of xs){                                                                  // just above or just below the line, or right at the dot
      let top = py, low = py; for(let i = Math.max(0, Math.floor((X - 4) / 4)); i <= Math.min(rows.length - 1, Math.ceil((X + capW + 4) / 4)); i++) if(rows[i]){ top = Math.min(top, rows[i][0]); low = Math.max(low, rows[i][1]); }
      tryAt(X, top - 12 - TAG, 0); tryAt(X, low + 12, 12); tryAt(X, py - 12 - TAG, 0); tryAt(X, py + 12, 12);
    }
    if(best >= 1000) for(const X of xs) for(let d = 16; d <= NEAR; d += 5){ tryAt(X, py - d - TAG, 0); tryAt(X, py + d, 12); }
    if(best >= 1000) for(const X of xs) for(let Y = py - TAG; Y <= py; Y += 8) tryAt(X, Y, 6);                       // beside the dot
    $('cap').style.transform = `translate(${spot[0]}px,${spot[1]}px)`;
  }
  function label(){
    const p = pts[at], v = usd(p.value), d = short(p.day);
    say('cap-v', v); say('cap-d', d); hit.setAttribute('aria-valuenow', at); hit.setAttribute('aria-valuetext', long(p.day) + ', ' + v);
  }
  function pick(i){ if(i === at) return; at = i; label(); place(); }
  function setView(btn){
    if(btn.dataset.view === view) return;
    slide(btn, 'aria-pressed', 'true'); view = btn.dataset.view;
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    nextFrame(stretch);
  }
  function stretch(){
    const a = views[view], s = (base.hi - base.lo) / (a.hi - a.lo), t = (a.hi - base.hi) / (a.hi - a.lo) * 300;
    plot.classList.add('gliding'); clearTimeout(stretch.t); stretch.t = setTimeout(() => plot.classList.remove('gliding'), 660);
    plot.querySelectorAll('.scale').forEach((g) => { g.style.transform = `translateY(${t}px) scaleY(${s})`; });
    $('ticks').childNodes.forEach((g) => g.classList.toggle('on', g.dataset.view === view));
    $('p-eth').classList.toggle('on', view === 'eth'); $('p-money').classList.toggle('on', view === 'money');
    $('legend2').classList.toggle('off', view === 'account');
    if(view !== 'account') say('legend2-t', view === 'eth' ? 'The same money in ETH' : acc.out ? 'What you put in, less what you took out' : 'What you put in');
    place();
  }
  btns.forEach((b) => b.addEventListener('click', () => setView(b)));
  let box = null, want = null;                                                          // pointer moves are answered once per frame
  const move = (e) => { if(!acc || !W) return; const cx = e.clientX; if(want === null) requestAnimationFrame(() => { if(!box) box = hit.getBoundingClientRect(); const t = (want - box.left) / box.width, s = pts; want = null; let b = 0; s.forEach((p, i) => { if(Math.abs(x(p.day) - t) < Math.abs(x(s[b].day) - t)) b = i; }); pick(b); }); want = cx; };
  const leave = () => { box = null; if(acc) requestAnimationFrame(() => pick(pts.length - 1)); };
  hit.addEventListener('pointerenter', () => { box = null; }); hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', (e) => { box = null; move(e); }); hit.addEventListener('pointerleave', (e) => { if(e.pointerType !== 'touch') leave(); });
  hit.addEventListener('pointercancel', leave); document.addEventListener('pointerdown', (e) => { if(e.target !== hit) leave(); });   // a tap stays until the next tap elsewhere, or a scroll
  addEventListener('scroll', () => { box = null; }, { passive: true });
  hit.addEventListener('keydown', (e) => { const n = pts.length - 1, to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: n }[e.key]; if(to === undefined) return; e.preventDefault(); pick(Math.max(0, Math.min(n, to))); });
  hit.addEventListener('blur', leave);
  new ResizeObserver((e) => { const w = $('cap').offsetWidth; if(w && w !== capW){ capW = w; if(acc && W) place(); } }).observe($('cap'));
  return { draw: (V, eth) => { draw(V, eth); if(base) label(); }, addEth };
})();

// ── Performance ──
function performancePage(V, eth){
  const { acc } = V, live = acc.state === 'live';
  document.querySelectorAll('[data-need="live"]').forEach((x) => { x.hidden = !live; });
  document.querySelectorAll('[data-need="eth"]').forEach((x) => { x.hidden = !eth; });
  show('pf-wait', !live); say('eth-source', !live ? '' : eth ? 'ETH prices: Binance Spot ETHUSDT daily closes, over the same days as your recorded values.' : 'ETH prices are not available right now.');
  if(!live) return;
  const list = acc.months.map((m, i) => ({ ...m, e: eth ? eth.months[i] : null })), last = list.filter((m) => m.m !== null && m.r !== null).slice(-6), odd = list.some((m) => m.m === null), sameYear = parts(acc.first).y === parts(V.now).y;
  const name = (m) => m.m === null ? (sameYear ? short : mid)(m.first) + ' to ' + (sameYear ? short : mid)(m.last) : MON[m.m % 12];
  $('bars').closest('section').hidden = !last.length;
  say('bars-t', (last.length === 1 ? (list.length === 1 ? 'Your first month' : 'Latest month') : 'Last ' + last.length + ' months') + (eth ? ', you and ETH' : ''));
  const up = Math.max(0.02, ...last.flatMap((m) => [m.r, m.e || 0])), dn = Math.max(0.02, ...last.flatMap((m) => [-m.r, -(m.e || 0)])), k = Math.min(162 / up, 132 / dn);
  const stick = (v, color) => { const i = h('i'); i.style.height = Math.max(0, v * k) + 'px'; i.style.background = color; return i; };
  $('bars').replaceChildren(...last.map((m) => h('div', 'month',
    h('div', 'up', stick(m.r, 'var(--s1)'), eth ? stick(m.e, 'var(--eth)') : null), h('div', 'dn', stick(-m.r, 'var(--s1)'), eth ? stick(-m.e, 'var(--eth)') : null),
    h('p', null, h('span', null, name(m).slice(0, 3)), h('b', null, pct(m.r)), eth ? h('span', null, m.e === null ? '–' : pct(m.e)) : null))));
  $('bars').setAttribute('aria-label', 'Monthly return. ' + last.map((m) => name(m) + ': you ' + pct(m.r) + (m.e !== null ? ', ETH ' + pct(m.e) : '')).join('. '));

  const full = list.filter((m) => m.whole && m.r !== null);
  const stat = (a, b, c) => h('div', 'stat', h('div', null, h('span', null, a), h('b', null, b)), h('span', 'small', c));
  $('since').replaceChildren(...[
    stat('Your return', pct(acc.twr), (V.before ? 'B' + V.before + '. ' : '') + 'Ignores when you added money, so it can differ from the Overview.'),
    eth && eth.total !== null ? stat('ETH over the same time', pct(eth.total), 'What holding ETH would have done.') : null,
    full.length ? stat('Months that gained', full.filter((m) => m.r > 0).length + ' of ' + full.length, 'How often you finished a month higher.') : null,
    stat('Your worst fall', acc.worst < 0 ? pct(acc.worst) : 'None yet', 'From a high to the low after it, using every recorded value. Money you added or took out does not count.' + (eth && eth.worst < 0 ? ' ETH: ' + pct(eth.worst) + '.' : ''))].filter(Boolean));

  const side = (title, s) => { if(!s) return null; const max = Math.max(0.3, Math.abs(s.me), Math.abs(s.eth)), c = h('section', 'card', h('div', 'stack6', h('h2', null, title), h('p', 'small', s.n === 1 ? '1 month' : 'Average of ' + count(s.n, 'month'))), h('div', 'stack16', bar('Your account', s.me, max, 'var(--s1)'), bar('ETH', s.eth, max, 'var(--eth)'))); c.style.gap = '20px'; return c; };
  $('sides').replaceChildren(...(eth ? [side('When ETH went up', eth.up), side('When ETH went down', eth.down)] : []).filter(Boolean));

  say('months-n', [V.before ? 'Returns, gains and balances are b' + V.before + '.' : '', odd ? 'A row with two dates is longer or shorter than a month, so it is not counted as one.' : ''].filter(Boolean).join(' '));
  const outs = acc.out > 0, cols = ['Month', 'Started with', outs ? 'Added or taken out' : 'Money added', 'Return', 'Gain or loss', 'Ended with', ...(eth ? ['ETH', 'You minus ETH'] : [])];
  table('months', cols, list.slice().reverse().map((m) => [name(m) + (sameYear || m.m === null ? '' : ' ' + Math.floor(m.m / 12)) + (m.open ? ' so far' : ''), usd2(m.start), m.net ? (outs ? sUsd2(m.net) : usd2(m.net)) : '–', m.r === null ? '–' : pct(m.r), m.r === null ? '–' : sUsd2(m.gain), usd2(m.end),
    ...(eth ? [m.e === null ? '–' : pct(m.e), m.e === null || m.r === null ? '–' : pct(m.r - m.e).replace('%', ' pts')] : [])]), 5);
}
function table(id, cols, rows, strong){
  $(id).replaceChildren(h('thead', null, h('tr', null, ...cols.map((c) => { const t = h('th', null, c); t.scope = 'col'; return t; }))),
    h('tbody', null, ...rows.map((r) => h('tr', null, ...r.map((v, i) => { const t = h('td', i === 0 || i === strong ? 's' : null, v); t.dataset.l = i ? cols[i] : ''; return t; })))));
}

// ── Strategy ──
function strategy(V){
  const s = V.content.strategy || {}, dr = s.drawing || {}, list = (x) => (x || []).filter(ready);
  const steps = list(s.steps), limits = list(s.limits), past = list(s.past), funds = V.funds.filter((f) => !open(f.name));
  const draw = !!done(dr.title);
  show('st-draw', draw); show('st-steps', steps.length > 0); show('st-top', draw || steps.length > 0); show('st-limits', limits.length > 0); show('st-past', past.length > 0);
  show('st-wait', !draw && !steps.length && !limits.length && !past.length && !funds.length);
  if(draw){ say('dr-t', done(dr.title)); say('dr-up', done(dr.up)); say('dr-down', done(dr.down)); say('dr-none', done(dr.none)); say('dr-c', done(dr.caption)); swing(); }
  $('steps').replaceChildren(...steps.map((x, i) => h('div', 'step', h('b', null, i + 1), h('div', null, h('b', null, x.t), h('span', null, x.d)))));
  const point = (t, d) => h('div', 'point', h('b', null, t), h('span', null, d));
  $('limits').replaceChildren(...limits.map((x) => point(x.t, x.d)));
  table('past', ['Strategy', 'When', 'How it worked', 'Now'], past.map((x) => [x.name, x.when, x.how, x.now].map((v) => v || '–')));
  $('all-funds').replaceChildren(...funds.map((f) => {
    const mine = V.acc.funds.find((x) => x.id === f.id && x.value > 0);
    return h('section', 'card fund', h('header', null, h('h3', null, f.name), h('span', 'tag' + (mine ? ' on' : ''), mine ? 'You have ' + usd(mine.value) + ' here' : 'You are not in this fund')), h('p', null, done(f.about)),
      h('div', 'push', ...[['Risk', f.risk], ['Does better when', f.better_when], ['Does worse when', f.worse_when]].filter((x) => done(x[1])).map(([t, d]) => point(t, done(d)))));
  }));
}
function swing(){                                                                       // a drawing of the idea, not prices
  const wave = (x) => 180 - 86 * Math.sin(x * 10.4 - 0.9) - 34 * Math.sin(x * 23 + 0.4), svg = $('swing');
  svg.replaceChildren(...[[0, .225, 1], [.225, .31, 0], [.31, .5, -1], [.5, .57, 0], [.57, .8, 1], [.8, .86, 0], [.86, 1, -1]].flatMap(([a, b, d]) => {
    const line = [...Array(25)].map((_, i) => { const x = a + (b - a) * i / 24; return (i ? 'L' : 'M') + (x * 1000).toFixed(1) + ' ' + wave(x).toFixed(1); }).join(''), color = d > 0 ? 'var(--s1)' : d < 0 ? 'var(--s4)' : 'var(--ink2)', out = [];
    if(d){ const p = document.createElementNS(NS, 'path'); p.setAttribute('d', line + `L${b * 1000} 350L${a * 1000} 350Z`); p.style.cssText = `fill:${color};fill-opacity:.13`; out.push(p); }
    const l = document.createElementNS(NS, 'path'); l.setAttribute('d', line); l.setAttribute('vector-effect', 'non-scaling-stroke'); l.style.cssText = `fill:none;stroke:${color};stroke-width:${d ? 5 : 2.5}px;stroke-linecap:round`; out.push(l); return out;
  }));
}

// ── Account ──
function accountPage(V){
  const { acc, terms: t } = V, has = acc.state !== 'empty', fundsIn = acc.funds.map((f) => V.fundName(f.id));
  $('status').replaceChildren(...[...(AGREEMENTS ? [['Agreement', t.signed_on ? 'Signed' : '']] : []), ['Money received', has ? mid(acc.first) : ''], ['Invested', and(fundsIn)], ...(STATEMENTS ? [['Latest statement', V.latest ? V.latest.period || mid(C.toDay(V.latest.created_at)) : '']] : [])]
    .map(([a, b]) => h('li', b ? null : 'todo', h('i', null, icon('tick', 17)), h('div', null, h('b', null, a), h('span', null, b || 'Not yet')))));
  const share = t.investor_share == null ? null : +t.investor_share;
  show('split-card', share !== null);
  if(share !== null){
    $('split-a').style.flex = Math.max(1, share); $('split-b').style.flex = Math.max(1, 100 - share);
    say('split-a', 'You ' + plain(share) + '%'); say('split-b', plain(100 - share) + '%'); show('split-b', share < 100);
    say('split-t', 'On a $1,000 profit, ' + usd(share * 10) + ' is yours and ' + usd(1000 - share * 10) + ' goes to WYC.'); say('split-n', done(t.profit_note)); show('split-n', !!done(t.profit_note));
  }
  const n = acc.unlocks[0], rows = facts([['Lock-up', t.lock_months == null ? '' : t.lock_months === 0 ? 'None' : count(t.lock_months, 'month') + ' per deposit'], ['Next unlock', has && t.lock_months != null ? (n ? mid(n.day) : 'None') : ''], ['Notice to withdraw', noticeText(t)],
    ['Paid after notice ends', t.paid_days == null ? '' : 'Within ' + count(t.paid_days, 'business day')], ...(V.weekly ? [['Account updated', 'Every week']] : acc.updated != null ? [['Last updated', mid(acc.updated)]] : []), ['Monthly statement', !STATEMENTS || t.statement_days == null ? '' : 'Within ' + count(t.statement_days, 'business day')]]);
  $('terms').replaceChildren(...rows); show('terms-card', AGREEMENTS);
  $('details').replaceChildren(...facts([['Name', V.name], ['Funds', fundsIn.join(', ')], ['Email', V.email], ['Paid out in', t.payout_in]]));
  table('moves', ['Date', 'What', 'Fund', 'Amount', 'Unlocks'], has ? acc.moves.slice().reverse().map((m) => [mid(m.day), m.net > 0 ? 'Money in' : 'Money out', V.fundName(m.fund_id), usd(m.amount), m.net < 0 ? '–' : m.unlock_on && C.toDay(m.unlock_on) > V.now ? mid(C.toDay(m.unlock_on)) : 'Unlocked']) : [['No money in or out yet']]);
}

// ── Documents ──
function documentsPage(V){
  show('filters', STATEMENTS && AGREEMENTS);
  const items = V.docs.filter((doc) => doc.kind === 'agreement' ? AGREEMENTS : STATEMENTS).map((doc) => {
    const type = { pdf: 'PDF', xlsx: 'Excel', csv: 'CSV' }[doc.storage_path.split('.').pop().toLowerCase()] || 'File', b = h('button', 'pill soft', icon('down'), h('span', null, type)), i = h('i', null, icon('file', 20)), sub = doc.period || mid(C.toDay(doc.created_at));
    b.type = 'button'; b.setAttribute('aria-label', 'Download ' + doc.title + ', ' + sub);
    b.addEventListener('click', async () => { b.disabled = true; say('docs-msg', ''); const ok = await V.fileLink(doc).catch(() => false); b.disabled = false; if(!ok) say('docs-msg', 'That file could not be opened. Please try again or email ' + V.contact + '.'); });
    const li = h('li', null, i, h('div', null, h('b', null, doc.title), h('span', null, sub)), b); li.dataset.kind = doc.kind; return li;
  });
  const none = h('li', null, h('div', null, h('span', null, 'Nothing here yet. New statements appear when they are ready.')));
  $('docs').append(...items, none);
  const btns = [...document.querySelectorAll('#filters button')];
  const filter = (kind) => { let n = 0; items.forEach((li) => { const on = kind === 'all' || li.dataset.kind === kind; if(on) li.style.setProperty('--w', Math.min(n++, 10) * 0.045 + 's'); li.hidden = !on; }); none.hidden = n > 0; btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind))); };
  btns.forEach((b) => b.addEventListener('click', () => filter(b.dataset.kind))); filter('all');
}

window.WYC_DASHBOARD = { start };
})();
