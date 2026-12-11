// Supabase Edge Function: invite-investor
// Called only from the admin page. It checks the caller is the admin, then:
//   action "invite"     → creates the investor's account and profile, and either emails
//                          the invite (delivery "email") or returns the invite link for the
//                          admin to send from his own mailbox (delivery "link").
//   action "reset_link" → returns a one-time "set a new password" link for an investor.
// The secret (service role) key is read from Supabase's own environment. It is never in
// this repo and never reaches the browser.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://wycpartner.com';
const ALLOWED_ORIGINS = [
  SITE_URL,
  'https://wycpartner.com',
  'https://www.wycpartner.com',
  'http://127.0.0.1:4317',
  'http://localhost:4317',
  'http://127.0.0.1:4319',
];
const SET_PASSWORD_PATH = '/investor-portal/set-password/';

function secretKey(): string {
  const direct = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (direct) return direct;
  try {
    const all = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    return all.default ?? Object.values(all)[0] ?? '';
  } catch { return ''; }
}

function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : SITE_URL,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const headers = { ...cors(origin), 'Content-Type': 'application/json' };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });

  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  if (!url || !key) return reply(500, { error: 'The function is missing its Supabase settings.' });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. Who is calling? Must be a signed-in user whose profile says admin.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'Please sign in again.' });
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return reply(401, { error: 'Please sign in again.' });
  const { data: me } = await admin.from('profiles').select('role').eq('id', who.user.id).maybeSingle();
  if (me?.role !== 'admin') return reply(403, { error: 'Only the admin can do this.' });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(400, { error: 'Bad request.' }); }

  const base = origin && ALLOWED_ORIGINS.includes(origin) ? origin : SITE_URL;
  const redirectTo = base + SET_PASSWORD_PATH;

  // 2a. Invite a new investor.
  if (body.action === 'invite') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const fullName = String(body.full_name ?? '').trim().slice(0, 120);
    const delivery = body.delivery === 'link' ? 'link' : 'email';
    if (!EMAIL_RE.test(email)) return reply(400, { error: 'Enter a valid email address.' });
    if (!fullName) return reply(400, { error: 'Enter the investor’s name.' });

    let userId: string | undefined;
    let link: string | undefined;
    if (delivery === 'email') {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { full_name: fullName } });
      if (error) return reply(400, { error: friendly(error.message) });
      userId = data.user?.id;
    } else {
      const { data, error } = await admin.auth.admin.generateLink({ type: 'invite', email, options: { redirectTo, data: { full_name: fullName } } });
      if (error) return reply(400, { error: friendly(error.message) });
      userId = data.user?.id;
      link = data.properties?.action_link;
    }
    if (!userId) return reply(500, { error: 'The account was not created. Please try again.' });

    const { error: pErr } = await admin.from('profiles').upsert({ id: userId, full_name: fullName, email, role: 'investor' }, { onConflict: 'id' });
    if (pErr) return reply(500, { error: 'The account was created but its profile was not saved: ' + pErr.message });

    return reply(200, { ok: true, investor_id: userId, delivery, link });
  }

  // 2b. A one-time link for an existing investor to set a new password.
  if (body.action === 'reset_link') {
    const id = String(body.investor_id ?? '');
    if (!UUID_RE.test(id)) return reply(400, { error: 'Choose an investor.' });
    const { data: u, error: uErr } = await admin.auth.admin.getUserById(id);
    if (uErr || !u?.user?.email) return reply(404, { error: 'That investor was not found.' });
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: u.user.email, options: { redirectTo } });
    if (error) return reply(400, { error: friendly(error.message) });
    return reply(200, { ok: true, link: data.properties?.action_link, email: u.user.email });
  }

  return reply(400, { error: 'Unknown action.' });
});

function friendly(msg: string): string {
  if (/already been registered|already registered|already exists/i.test(msg)) {
    return 'This email already has an account. Use “New password link” for that investor instead.';
  }
  if (/not authorized|rate limit/i.test(msg)) {
    return 'Supabase would not send the email (' + msg + '). Tick “Give me the link” and send it yourself.';
  }
  return msg;
}
