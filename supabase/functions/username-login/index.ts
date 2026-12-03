// Username login: the server resolves the username and delegates password
// validation and session issuance to Supabase Auth. Never log passwords or
// return the resolved email. Secrets are provided by the Edge runtime.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
function json(body, status) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const size = Number(request.headers.get('content-length') || 0);
    if (size > 4096) return json({ error: 'Invalid request' }, 400);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 4096) return json({ error: 'Invalid request' }, 400);
    let input; try { input = JSON.parse(raw); } catch (_) { return json({ error: 'Invalid request' }, 400); }
    if (!input || typeof input.username !== 'string' || typeof input.password !== 'string' || !input.username.trim() || input.username.length > 128 || !input.password || input.password.length > 1024) return json({ error: 'Invalid request' }, 400);
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !serviceKey || !anonKey) return json({ error: 'Sign-in service is temporarily unavailable.' }, 503);
    const username = input.username.trim().toLowerCase();
    const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
    const limit = await fetch(`${url}/rest/v1/rpc/allow_username_login`, { method: 'POST', headers, body: JSON.stringify({ login_username: username }) });
    if (!limit.ok) return json({ error: 'Sign-in service is temporarily unavailable.' }, 503);
    if (!(await limit.json())) return json({ error: 'Too many sign-in attempts. Please try again later.' }, 429);
    const lookup = await fetch(`${url}/rest/v1/rpc/resolve_login_username`, { method: 'POST', headers, body: JSON.stringify({ login_username: username }) });
    if (!lookup.ok) return json({ error: 'Sign-in service is temporarily unavailable.' }, 503);
    const email = await lookup.json();
    // Use a dummy address for unknown users so the error is not an account lookup.
    const auth = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email || 'unknown-user@invalid.example', password: input.password }) });
    if (auth.status === 429) return json({ error: 'Too many sign-in attempts. Please try again later.' }, 429);
    if (!auth.ok) return json({ error: 'Incorrect username or password, or email is not confirmed.' }, 401);
    const session = await auth.json();
    if (!email || !session.access_token || !session.refresh_token) return json({ error: 'Incorrect username or password, or email is not confirmed.' }, 401);
    return json({ access_token: session.access_token, refresh_token: session.refresh_token }, 200);
  } catch (_) {
    return json({ error: 'Sign-in service is temporarily unavailable.' }, 503);
  }
});
