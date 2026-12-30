/* The live ETH market panel on the Overview. Real market prices from Binance's public feed.
   It is given the feed and nothing else: it never sees the account, and the account chart never sees it.
   The price arrives every 5 seconds from the same timer as the price in the header (dashboard.js). Candles reload every minute. */
(function(){
'use strict';
const $ = (id) => document.getElementById(id), box = $('mk'), svg = $('mk-svg'), hit = $('mk-hit');
const MIN = 60000, RANGES = { d: ['15m', 96, 15 * MIN], w: ['2h', 84, 120 * MIN], m: ['8h', 90, 480 * MIN] };                 // candle size, how many, how long one lasts
const H = 330, VOL = 54, GAP = 16, TAG = 84, FRESH = 20000, OLD = 5 * MIN;                                                // TAG: room on the right for the price tag
const one = (n) => n.toFixed(1) + '%', say = (id, t) => { const e = $(id); if(e.textContent !== t) e.textContent = t; };
const f1 = (n) => Math.round(n * 10) / 10;

function start({ feed, slide, nextFrame, usd, usd2, calm }){
  let range = 'd', geo = null, at = -1, seen = 0, price = 0, busy = false, calmDays = 0, waiting = 0; const data = {}, got = {};

  async function load(){
    if(document.hidden || busy) return; busy = true;
    await Promise.all(Object.keys(RANGES).map(async (k) => { try{ const rows = await feed(`klines?symbol=ETHUSDT&interval=${RANGES[k][0]}&limit=${RANGES[k][1]}`); if(!rows.length) return; data[k] = rows.map((r) => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[7] })); got[k] = Date.now(); }catch(e){} }));
    busy = false; if(Date.now() - calmDays > 60 * MIN) feed('klines?symbol=ETHUSDT&interval=1d&limit=92').then(days).catch(() => {});
    show();
  }
  // Shown only while both the price and the candles are fresh.
  function show(fresh){
    const now = Date.now(), first = box.hidden, ok = now - seen < FRESH && now - (got[range] || 0) < OLD;
    if(ok){ const b = data[range][data[range].length - 1]; if(now < b.t + RANGES[range][2]){ b.c = price; b.h = Math.max(b.h, price); b.l = Math.min(b.l, price); } }
    if(!ok && now < waiting) return;                                    // coming back to the page: give the new price a moment
    box.hidden = !ok; box.style.visibility = ''; if(ok) draw(fresh || first);
  }

  const bar = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); return `M${f1(x + r)} ${f1(y)}h${f1(w - 2 * r)}q${f1(r)} 0 ${f1(r)} ${f1(r)}v${f1(h - 2 * r)}q0 ${f1(r)} ${f1(-r)} ${f1(r)}h${f1(2 * r - w)}q${f1(-r)} 0 ${f1(-r)} ${f1(-r)}v${f1(2 * r - h)}q0 ${f1(-r)} ${f1(r)} ${f1(-r)}z`; };
  function put(id, list){                                               // labels are touched only when they change
    const key = list.map((x) => x.join()).join('|'), e = $(id); if(e.dataset.key === key) return; e.dataset.key = key;
    e.replaceChildren(...list.map(([side, px, t]) => { const s = document.createElement('span'), d = side === 'top' ? document.createElement('div') : s; s.textContent = t; if(d !== s) d.append(s); d.style[side] = px + 'px'; return d; }));
  }
  function draw(fresh){
    const s = data[range], W = $('mk-plot').clientWidth; if(!s || !W) return;
    const lo0 = Math.min(...s.map((b) => b.l)), hi0 = Math.max(...s.map((b) => b.h)), pad = (hi0 - lo0) * 0.05 || 1, lo = lo0 - pad, hi = hi0 + pad, top = H - VOL - GAP;
    const y = (v) => (hi - v) / (hi - lo) * top, step = (W - TAG) / s.length, w = Math.max(1.5, step * 0.62), big = Math.max(1, ...s.map((b) => b.v)), d = { up: '', dn: '', vup: '', vdn: '' };
    geo = { s, y, step, W }; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    s.forEach((b, i) => {
      const x = (i + 0.5) * step, k = b.c >= b.o ? 'up' : 'dn', v = Math.max(1, b.v / big * VOL);
      d[k] += bar(x - 0.6, y(b.h), 1.2, Math.max(1, y(b.l) - y(b.h)), 0) + bar(x - w / 2, y(Math.max(b.o, b.c)), w, Math.max(1.5, Math.abs(y(b.o) - y(b.c))), Math.min(1.5, w / 3)); d['v' + k] += bar(x - w / 2, H - v, w, v, 0);
    });
    for(const k in d) $('mk-' + k).setAttribute('d', d[k]);
    let k = 0; for(let p = 1; !k; p *= 10) k = [1, 2, 2.5, 5].map((n) => n * p).find((n) => (hi - lo) / n <= 5) || 0;
    const ticks = []; for(let v = Math.ceil(lo / k) * k; v <= hi; v += k) if(y(v) > 4) ticks.push(['top', f1(y(v)), k % 1 ? usd2(v) : usd(v)]);
    put('mk-ticks', ticks);
    const n = W < 460 ? 3 : 6; put('mk-x', Array.from({ length: n }, (_, i) => { const j = Math.round((i + 0.5) / n * s.length), t = new Date(s[j].t); return ['left', f1((j + 0.5) * step), range === 'd' ? t.toLocaleTimeString('en-US', { hour: 'numeric' }) : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })]; }));
    const z = s[s.length - 1]; $('mk-last').style.transform = `translateY(${y(z.c)}px)`; say('mk-last-t', usd2(z.c));
    hit.setAttribute('aria-valuemax', s.length - 1); if(at >= 0) point(at); else if(document.activeElement !== hit) tell(s.length - 1);
    if(fresh && !calm.matches) svg.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  const when = (b) => { const d = new Date(b.t); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
  function tell(i){ const b = geo.s[i]; hit.setAttribute('aria-valuenow', i); hit.setAttribute('aria-valuetext', when(b) + ', ' + usd2(b.c)); }
  function point(i){
    at = i; const on = i >= 0 && !!geo; $('mk-tip').classList.toggle('on', on); $('mk-rule').classList.toggle('on', on); if(!on) return;
    const b = geo.s[i], x = (i + 0.5) * geo.step; say('mk-tip-v', usd2(b.c)); say('mk-tip-d', when(b)); tell(i);
    const w = $('mk-tip').offsetWidth; $('mk-rule').style.transform = `translateX(${x}px)`; $('mk-tip').style.transform = `translate(${Math.max(0, Math.min(geo.W - w, x - w / 2))}px,-6px)`;
  }

  // How far ETH moves in a day: 90 finished days, the last 30 drawn.
  function days(rows){
    const s = rows.slice(0, -1), mv = s.slice(1).map((r, i) => (+r[4] / +s[i][4] - 1) * 100); if(mv.length < 90) return;
    const avg = (a) => a.reduce((n, v) => n + Math.abs(v), 0) / a.length, m = mv.slice(-30), a30 = avg(m), a90 = avg(mv), top = Math.max(0.1, ...m.map(Math.abs)), r = a30 / a90; calmDays = Date.now();
    say('mk-avg', one(a30)); say('mk-mood', r > 1.1 ? 'Wilder than usual' : r < 0.9 ? 'Calmer than usual' : 'About usual'); say('mk-usual', `Up or down, on average, in the last 30 days. The 90-day average is ${one(a90)}.`);
    $('mk-days').replaceChildren(...m.map((v, i) => { const d = document.createElement('i'); d.className = v < 0 ? 'dn' : 'up'; d.style.height = Math.max(4, Math.abs(v) / top * 100) + '%'; d.title = new Date(+s[s.length - 30 + i][0]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) + ': ' + (v < 0 ? '−' : '+') + one(Math.abs(v)); return d; }));
    $('mk-side').hidden = false;
  }

  document.querySelectorAll('#mk-range button').forEach((b) => b.addEventListener('click', () => {
    if(b.dataset.r === range || !data[b.dataset.r]) return;
    slide(b, 'aria-pressed', 'true'); document.querySelectorAll('#mk-range button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); range = b.dataset.r; point(-1); nextFrame(() => show(true));
  }));
  let want = null, left = null;                                         // pointer moves are answered once per frame
  const move = (e) => { if(!geo) return; if(want === null) requestAnimationFrame(() => { if(left === null) left = hit.getBoundingClientRect().left; const i = Math.max(0, Math.min(geo.s.length - 1, Math.floor((want - left) / geo.step))); want = null; if(i !== at) point(i); }); want = e.clientX; };
  const leave = () => { left = null; if(at >= 0) requestAnimationFrame(() => point(-1)); };
  hit.addEventListener('pointerenter', () => { left = null; }); hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', (e) => { left = null; move(e); });
  hit.addEventListener('pointerleave', (e) => { if(e.pointerType !== 'touch') leave(); }); hit.addEventListener('pointercancel', leave); hit.addEventListener('blur', leave);
  document.addEventListener('pointerdown', (e) => { if(e.target !== hit) leave(); });
  hit.addEventListener('keydown', (e) => { if(!geo) return; const n = geo.s.length - 1, now = at < 0 ? n : at, to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: n }[e.key]; if(to === undefined) return; e.preventDefault(); point(Math.max(0, Math.min(n, to))); });
  new ResizeObserver(() => { left = null; if(!box.hidden) draw(); }).observe($('mk-plot'));
  document.addEventListener('visibilitychange', () => { if(!document.hidden) load(); });
  setInterval(load, MIN); load();

  return {
    price(j){                                                           // one answer from the shared timer
      const p = +j.lastPrice, c = +j.priceChangePercent, lo = +j.lowPrice, hi = +j.highPrice; price = p; seen = Date.now();
      say('mk-now', usd2(p)); say('mk-chg', (c < 0 ? '−' : '+') + one(Math.abs(c)) + ' in 24h'); say('mk-lo', usd2(lo)); say('mk-hi', usd2(hi)); say('mk-vol', usd(+j.quoteVolume / 1e6) + ' million');
      $('mk-at').style.left = Math.max(0, Math.min(100, (p - lo) / (hi - lo || 1) * 100)) + '%'; show();
    },
    wait(){ waiting = Date.now() + 9000; box.style.visibility = 'hidden'; },                         // back on the page after a while: keep the space, show nothing old
    hide(){ box.hidden = true; }
  };
}
window.WYC_MARKET = { start };
})();
