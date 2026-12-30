/* Investor Portal: sign-in and accounts, on Supabase.
   Every page sets <body data-page="…">: signin, forgot, set-password, account or admin.
   What each person can see is enforced by the database rules (supabase/schema.sql), not here:
   this file only draws the pages. Sign-in lasts for this browser tab and ends when it closes. */
(function(){
'use strict';

const HASH = new URLSearchParams(location.hash.replace(/^#/, ''));   // read before Supabase clears it
const QUERY = new URLSearchParams(location.search);
const CFG = window.WYC_SUPABASE || {};
const P = '/investor-portal/';
const CONTACT = 'harrisonh@wyccapital.com';
const BUCKET = 'statements';
const MAX_BYTES = 20 * 1024 * 1024;
const TYPES = { 'application/pdf': 'PDF', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel', 'text/csv': 'CSV' };
const page = document.body.dataset.page;
const DEMO = demoName();   // preview with made-up investors, on this computer only
const $ = (id) => document.getElementById(id);

function say(el, text){ if(!el) return; el.textContent = text || ''; if(text) el.hidden = false; }
function el(tag, cls, text){ const n = document.createElement(tag); if(cls) n.className = cls; if(text != null) n.textContent = text; return n; }
function busy(btn, on, label){ if(!btn) return; if(on){ btn.dataset.label = btn.textContent; btn.textContent = label; } else if(btn.dataset.label){ btn.textContent = btn.dataset.label; } btn.disabled = on; }
function niceDate(iso){ try{ return new Date(iso).toLocaleDateString(undefined, { day:'numeric', month:'short', year:'numeric' }); }catch(e){ return ''; } }
function fileName(path){ return String(path).split('/').pop().replace(/^[0-9a-f-]{36}-/i, ''); }
function offline(err){ return err && (err.name === 'AuthRetryableFetchError' || err.status === 0 || /fetch|network|load failed/i.test(err.message || '')); }
const CANT_REACH = 'We can’t reach the sign-in service right now. Please try again in a minute.';

// ── Not set up yet: behave exactly like the closed portal ──
if(!DEMO && !(CFG.url && CFG.key && window.supabase && window.supabase.createClient)){
  closedPortal();
  return;
}

const links = $('links'); if(links) links.hidden = false;

let sb = null;
async function connect(){
  if(DEMO){ await script('/preview/demo.js'); sb = await window.WYC_DEMO.createClient(DEMO); return; }
  sb = window.supabase.createClient(CFG.url, CFG.key, {
    auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true, storage: window.sessionStorage }
  });
}
function script(src){ return new Promise((ok, no) => { const s = el('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }); }
function demoName(){
  if(location.hostname !== '127.0.0.1' || (page !== 'account' && page !== 'admin')) return '';
  try{ const q = QUERY.get('demo'); if(q === 'off') sessionStorage.removeItem('wyc-demo'); else if(q) sessionStorage.setItem('wyc-demo', page === 'admin' ? 'admin' : q); return sessionStorage.getItem('wyc-demo') || ''; }catch(e){ return ''; }
}

async function me(){
  const { data: { session } } = await sb.auth.getSession();
  if(!session) return null;
  const { data: profile } = await sb.from('profiles').select('id, full_name, email, role').eq('id', session.user.id).maybeSingle();
  return { user: session.user, profile: profile || null };
}
function homeFor(who){ return who && who.profile && who.profile.role === 'admin' ? P + 'admin/' : P + 'account/'; }
async function signOut(){ try{ await sb.auth.signOut(); }catch(e){} location.replace(P + '?signed=out'); }

const pages = { signin, forgot, 'set-password': setPassword, account, admin };
if(pages[page]) connect().then(pages[page]).catch((e) => { console.error(e); say($('msg'), offline(e) ? CANT_REACH : 'Something went wrong. Please reload the page.'); });

// ── Sign in ──
async function signin(){
  const form = $('signin'), msg = $('msg');
  const who = await me().catch(() => null);
  if(who){ location.replace(homeFor(who)); return; }
  if(QUERY.get('signed') === 'out') say(msg, 'You are signed out.');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.username.value.trim(), password = form.password.value;
    if(!email || !password){ say(msg, 'Enter your email and password.'); return; }
    const btn = form.querySelector('.go'); busy(btn, true, 'Signing in…'); say(msg, '');
    const { error } = await sb.auth.signInWithPassword({ email, password });
    form.password.value = '';
    if(error){
      busy(btn, false);
      say(msg, offline(error) ? CANT_REACH : error.status === 429 ? 'Too many attempts. Please wait a few minutes and try again.' : 'Those details don’t match an account.');
      return;
    }
    location.replace(homeFor(await me()));
  });
}

// ── Forgot password: ask for a reset link ──
async function forgot(){
  const form = $('forgot'), msg = $('msg');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ say(msg, 'Enter the email address of your account.'); return; }
    const btn = form.querySelector('.go'); busy(btn, true, 'Sending…');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + P + 'set-password/' });
    busy(btn, false);
    if(error && offline(error)){ say(msg, CANT_REACH); return; }
    if(error && error.status === 429){ say(msg, 'Too many requests. Please try again in an hour, or email ' + CONTACT + '.'); return; }
    // Same answer whether or not the email has an account, so nobody can test addresses here.
    form.reset();
    say(msg, 'If that email has an account, a link to set a new password is on its way. If nothing arrives within a few minutes, email ' + CONTACT + ' and we’ll send you a new link.');
  });
}

// ── Set password: the page that invite and reset links open ──
async function setPassword(){
  const form = $('setpw'), msg = $('msg');
  const type = HASH.get('type') || QUERY.get('type') || '';
  const tokenHash = QUERY.get('token_hash');
  if(type === 'invite' || type === 'signup'){ say($('title'), 'Set your password'); say($('sub'), 'Welcome to WYC Capital. Choose a password for your account.'); }
  const linkBad = HASH.get('error') || HASH.get('error_code');
  const { data: { session } } = await sb.auth.getSession();
  if(linkBad || (!session && !tokenHash)){
    form.hidden = true;
    say(msg, 'This link has expired or was already used.');
    $('again').hidden = false;
    return;
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = form.password.value, again = form.confirm.value;
    if(pw.length < 10){ say(msg, 'Use at least 10 characters.'); return; }
    if(pw !== again){ say(msg, 'The two passwords don’t match.'); return; }
    const btn = form.querySelector('.go'); busy(btn, true, 'Saving…'); say(msg, '');
    if(tokenHash && !(await sb.auth.getSession()).data.session){
      const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: type === 'invite' ? 'invite' : 'recovery' });
      if(error){ busy(btn, false); form.hidden = true; say(msg, 'This link has expired or was already used.'); $('again').hidden = false; return; }
    }
    const { error } = await sb.auth.updateUser({ password: pw });
    form.password.value = ''; form.confirm.value = '';
    if(error){
      busy(btn, false);
      say(msg, offline(error) ? CANT_REACH : /different/i.test(error.message) ? 'Choose a password different from your old one.' : /weak|short|characters/i.test(error.message) ? 'That password is too weak. Try a longer one.' : 'The password was not saved. Please try again.');
      return;
    }
    say(msg, 'Password saved. Opening your account…');
    location.replace(homeFor(await me()));
  });
}

// ── Investor account: the dashboard (account/dashboard.js) ──
async function account(){
  const who = await me();
  if(!who){ location.replace(P); return; }
  const isAdmin = !!who.profile && who.profile.role === 'admin';
  await window.WYC_DASHBOARD.start({ sb, who, isAdmin, viewId: isAdmin ? QUERY.get('view') : null, signOut, fileLink, today: today(), contact: CONTACT, demo: DEMO && ((box) => window.WYC_DEMO.bar(DEMO, box)) });
}
function today(){
  if(DEMO) return window.WYC_DEMO.today;
  const d = new Date(), two = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
}

function docRow(d, extra){
  const li = el('li', 'row');
  const text = el('div', 'row-text');
  text.append(el('span', 'row-title', d.title));
  text.append(el('span', 'row-meta', [d.period, niceDate(d.created_at)].filter(Boolean).join(' · ')));
  const actions = el('div', 'row-actions');
  const dl = el('button', 'ghost', 'Download'); dl.type = 'button';
  dl.addEventListener('click', () => download(d, dl));
  actions.append(dl);
  if(extra) extra(actions);
  li.append(text, actions);
  return li;
}

async function download(d, btn){
  busy(btn, true, 'Preparing…');
  const ok = await fileLink(d);
  busy(btn, false);
  if(!ok) say($('msg'), 'That file could not be opened. Please try again or email ' + CONTACT + '.');
}
// A private link that works for 60 seconds, made only if the database rules allow this person this file.
async function fileLink(d){
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(d.storage_path, 60, { download: fileName(d.storage_path) });
  if(error || !data) return false;
  const a = el('a'); a.href = data.signedUrl; a.rel = 'noopener'; if(DEMO) a.download = 'preview.txt'; document.body.append(a); a.click(); a.remove();
  return true;
}

// ── Admin ──
async function admin(){
  const who = await me();
  if(!who){ location.replace(P); return; }
  if(!who.profile || who.profile.role !== 'admin'){ location.replace(P + 'account/'); return; }
  $('signout').addEventListener('click', signOut);
  say($('sub'), 'Signed in as ' + (who.profile.full_name || who.user.email));

  let investors = [], docs = [], tools = null;                     // the money, terms and wording tools live in admin/admin.js
  async function load(){
    const [p, d] = await Promise.all([
      sb.from('profiles').select('id, full_name, email, role, created_at').order('full_name', { ascending: true }),
      sb.from('documents').select('id, investor_id, title, period, storage_path, created_at').order('created_at', { ascending: false })
    ]);
    if(p.error || d.error){ say($('msg'), 'Could not load the lists. Please reload the page.'); return; }
    investors = p.data.filter((x) => x.role === 'investor'); docs = d.data;
    drawInvestors(); drawDocs(); fillPicker();
    if(tools) tools.people(investors);
  }

  function fillPicker(){
    const sel = $('up-investor'), keep = sel.value;
    sel.replaceChildren(el('option', null, investors.length ? 'Choose an investor' : 'Invite an investor first'));
    sel.firstChild.value = '';
    for(const i of investors){ const o = el('option', null, i.full_name + (i.email ? ' — ' + i.email : '')); o.value = i.id; sel.append(o); }
    sel.value = keep;
  }

  function drawInvestors(){
    const list = $('investors'); list.replaceChildren();
    if(!investors.length){ list.append(el('li', 'empty', 'No investors yet.')); return; }
    for(const i of investors){
      const n = docs.filter((d) => d.investor_id === i.id).length;
      const li = el('li', 'row'), text = el('div', 'row-text'), actions = el('div', 'row-actions');
      const view = el('a', 'ghost', 'View page'), terms = el('button', 'ghost', 'Terms'); view.href = P + 'account/?view=' + i.id; terms.type = 'button';
      terms.addEventListener('click', () => tools.terms(i)); actions.append(view, terms);
      text.append(el('span', 'row-title', i.full_name || '(no name)'));
      text.append(el('span', 'row-meta', [i.email, n + (n === 1 ? ' document' : ' documents')].filter(Boolean).join(' · ')));
      const b = el('button', 'ghost', 'New password link'); b.type = 'button';
      b.addEventListener('click', async () => {
        busy(b, true, 'Making link…');
        const r = await callInvite({ action: 'reset_link', investor_id: i.id });
        busy(b, false);
        if(r.error){ say($('inv-msg'), r.error); $('inv-msg').scrollIntoView({ block: 'center' }); return; }
        showLink('Send this link to ' + (i.full_name || r.email) + ' (' + r.email + '). It lets them choose a new password and works once.', r.link);
      });
      actions.append(b); li.append(text, actions); list.append(li);
    }
  }

  function drawDocs(){
    const list = $('alldocs'); list.replaceChildren();
    if(!docs.length){ list.append(el('li', 'empty', 'No documents yet.')); return; }
    const nameOf = Object.fromEntries(investors.map((i) => [i.id, i.full_name]));
    for(const d of docs){
      list.append(docRow({ ...d, period: [nameOf[d.investor_id] || 'Unknown investor', d.period].filter(Boolean).join(' · ') }, (actions) => {
        const del = el('button', 'ghost quiet', 'Delete'); del.type = 'button';
        del.addEventListener('click', async () => {
          if(!confirm('Delete “' + d.title + '” for ' + (nameOf[d.investor_id] || 'this investor') + '? The investor will no longer see it.')) return;
          busy(del, true, 'Deleting…');
          const r = await sb.from('documents').delete().eq('id', d.id);
          if(r.error){ busy(del, false); say($('up-msg'), 'Not deleted: ' + r.error.message); return; }
          await sb.storage.from(BUCKET).remove([d.storage_path]);
          await load();
        });
        actions.append(del);
      }));
    }
  }

  async function callInvite(body){
    const { data, error } = await sb.functions.invoke('invite-investor', { body });
    if(!error) return data || {};
    let text = 'The request failed. Please try again.';
    try{ const j = await error.context.json(); if(j && j.error) text = j.error; }catch(e){ if(offline(error)) text = CANT_REACH; }
    return { error: text };
  }

  function showLink(note, link){
    const box = $('linkbox');
    say($('link-note'), note); $('link-url').value = link || ''; box.hidden = false;
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  $('link-copy').addEventListener('click', async () => {
    const f = $('link-url'); f.select();
    try{ await navigator.clipboard.writeText(f.value); say($('link-copy'), 'Copied'); }catch(e){ document.execCommand('copy'); say($('link-copy'), 'Copied'); }
    setTimeout(() => say($('link-copy'), 'Copy'), 1800);
  });

  // Invite
  const inv = $('invite');
  inv.addEventListener('submit', async (e) => {
    e.preventDefault();
    const full_name = inv.full_name.value.trim(), email = inv.email.value.trim();
    const delivery = inv.self.checked ? 'link' : 'email';
    if(!full_name){ say($('inv-msg'), 'Enter the investor’s name.'); return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ say($('inv-msg'), 'Enter a valid email address.'); return; }
    const btn = inv.querySelector('.go'); busy(btn, true, 'Inviting…'); say($('inv-msg'), '');
    const r = await callInvite({ action: 'invite', full_name, email, delivery });
    busy(btn, false);
    if(r.error){ say($('inv-msg'), r.error); return; }
    inv.reset(); inv.self.checked = delivery === 'link';
    if(delivery === 'link') showLink('Account created for ' + full_name + '. Send them this link from your own email. It lets them choose a password and works once.', r.link);
    else say($('inv-msg'), 'Invite sent to ' + email + '.');
    await load();
  });

  // Upload
  const up = $('upload'), SHOW = window.WYC_SHOW || {}, seenBy = (kind) => !!(kind === 'agreement' ? SHOW.agreements : SHOW.statements);
  const off = [SHOW.statements ? '' : 'Statements', SHOW.agreements ? '' : 'agreements'].filter(Boolean).join(' and '); $('docs-off').hidden = !off;
  $('docs-off').textContent = off ? off[0].toUpperCase() + off.slice(1) + ' are hidden from investors for now. You can still upload them, and they appear once this is switched on in config.js.' : '';
  up.addEventListener('submit', async (e) => {
    e.preventDefault();
    const investor_id = up.investor.value, title = up.title.value.trim(), kind = up.kind.value, period = up.period.value.trim(), file = up.file.files[0];
    if(!investor_id){ say($('up-msg'), 'Choose an investor.'); return; }
    if(!title){ say($('up-msg'), 'Enter a title, such as “Monthly statement”.'); return; }
    if(!file){ say($('up-msg'), 'Choose a file.'); return; }
    // Browsers differ (Windows calls a .csv "application/vnd.ms-excel"), so fall back to the extension.
    const byExt = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv' };
    const type = TYPES[file.type] ? file.type : (byExt[(file.name.split('.').pop() || '').toLowerCase()] || '');
    if(!TYPES[type]){ say($('up-msg'), 'Use a PDF, Excel (.xlsx) or CSV file.'); return; }
    if(file.size > MAX_BYTES){ say($('up-msg'), 'That file is over 20 MB.'); return; }
    const safe = file.name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-80) || 'statement';
    const path = investor_id + '/' + crypto.randomUUID() + '-' + safe;
    const btn = up.querySelector('.go'); busy(btn, true, 'Uploading…'); say($('up-msg'), '');
    const s = await sb.storage.from(BUCKET).upload(path, file, { contentType: type, upsert: false });
    if(s.error){ busy(btn, false); say($('up-msg'), 'Upload failed: ' + s.error.message); return; }
    const r = await sb.from('documents').insert({ investor_id, kind, title, period, storage_path: path });
    busy(btn, false);
    if(r.error){ await sb.storage.from(BUCKET).remove([path]); say($('up-msg'), 'Not saved: ' + r.error.message); return; }
    const who2 = investors.find((i) => i.id === investor_id);
    up.reset(); up.investor.value = investor_id; up.kind.value = kind;
    say($('up-msg'), '“' + title + (seenBy(kind) ? '” is now in ' + (who2 ? who2.full_name : 'the investor') + '’s account.' : '” is saved for ' + (who2 ? who2.full_name : 'the investor') + ', but hidden from investors for now.'));
    await load();
  });

  tools = window.WYC_ADMIN.start({ sb, today: today() });
  if(DEMO) window.WYC_DEMO.bar(DEMO, $('foot'));
  await load();
}

// ── Closed portal (no login service connected yet) ──
function closedPortal(){
  const msg = $('msg');
  if(page === 'signin'){
    const form = $('signin');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const u = form.username.value.trim(), p = form.password.value;
      if(!u || !p){ say(msg, 'Enter your email and password.'); return; }
      form.password.value = '';
      say(msg, 'Online access is not open yet. Please contact us for your statements.');
    });
    return;
  }
  document.querySelectorAll('form').forEach((f) => { f.hidden = true; });
  say(msg, 'Online access is not open yet. Please contact us for your statements.');
}
})();
