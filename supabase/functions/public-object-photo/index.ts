// Serve only photographs explicitly shared by the current holder.
// Service credentials stay server-side; private object paths are never returned.
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" };
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, {status:204,headers});
  if (request.method !== 'GET') return new Response('Method not allowed', {status:405,headers});
  const id = new URL(request.url).searchParams.get('item') || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return new Response('Not found', {status:404,headers});
  try {
    const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) throw new Error('Unavailable');
    const auth = {apikey:key, Authorization:`Bearer ${key}`, 'Content-Type':'application/json'};
    const lookup = await fetch(`${url}/rest/v1/rpc/public_photo_path`, {method:'POST',headers:auth,body:JSON.stringify({p_public_id:id})});
    if (!lookup.ok) throw new Error('Unavailable');
    const path = await lookup.json();
    if (typeof path !== 'string' || !path) return new Response('Not found', {status:404,headers});
    const response = await fetch(`${url}/storage/v1/object/authenticated/object-photos/${path.split('/').map(encodeURIComponent).join('/')}`, {headers:auth});
    if (!response.ok) return new Response('Not found', {status:404,headers});
    const type=(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/jpeg','image/png','image/webp'].includes(type)) return new Response('Not found', {status:404,headers});
    return new Response(response.body, {status:200,headers:{...headers,'Content-Type':type}});
  } catch (_) { return new Response('Unavailable', {status:503,headers}); }
});
