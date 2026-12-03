import { client, PROJECT_URL, PUBLIC_KEY } from './supabase-client.mjs';
const $ = id => document.getElementById(id);
const page = document.body.dataset.page;
let busy = false;
function feedback(ok = '', error = '') { const o = $('ok'), e = $(page === 'signup' ? 'se' : page === 'reset' ? 're' : 'le'); if (o) o.textContent = ok; if (e) e.textContent = error; }
function errorText(error) { return error?.message || 'Please try again.'; }
async function goToDashboard() {
  const { data: { user }, error } = await client.auth.getUser(); if (error) throw error;
  if (!user) throw new Error('Your session could not be started. Please try again.');
  const profile = await client.from('profiles').select('role,status').eq('auth_id', user.id).maybeSingle();
  if (profile.error) throw profile.error;
  if (!profile.data || profile.data.status !== 'Active') { await client.auth.signOut(); throw new Error('Your museum profile is missing or inactive. Contact an administrator.'); }
  location.assign(profile.data.role === 'Administrator' ? 'admin.html' : 'inventory.html');
}
async function login(username, password) {
  // Existing Supabase users may also use their email; username remains the default.
  if (username.includes('@')) { const { error } = await client.auth.signInWithPassword({ email: username, password }); if (error) throw error; return; }
  const response = await fetch(`${PROJECT_URL}/functions/v1/username-login`, {
    method: 'POST', headers: { apikey: PUBLIC_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  let data; try { data = await response.json(); } catch { throw new Error('Sign-in service is temporarily unavailable.'); }
  if (!response.ok) throw new Error(data.error || 'Unable to sign in. Please try again.');
  if (!data.access_token || !data.refresh_token) throw new Error('Sign-in service returned an invalid session.');
  const { error } = await client.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token }); if (error) throw error;
}
if (page === 'login') {
  try { const flash = sessionStorage.getItem('museion_auth_message'); if (flash) { feedback(flash); sessionStorage.removeItem('museion_auth_message'); } } catch (_) {}
  $('lf').onsubmit = async e => {
    e.preventDefault(); if (busy) return; busy = true; feedback('Signing in…');
    try { await login($('u').value.trim(), $('p').value); $('p').value = ''; await goToDashboard(); }
    catch (error) { feedback('', errorText(error)); } finally { busy = false; }
  };
  client.auth.getSession().then(({data, error}) => { if (!error && data.session) goToDashboard().catch(error => feedback('', errorText(error))); }).catch(error => feedback('', errorText(error)));
}
if (page === 'signup') {
  $('sf').onsubmit = async e => {
    e.preventDefault(); if (busy) return;
    const username = $('su').value.trim().toLowerCase(), name = $('fn').value.trim();
    if (!/^[a-z0-9_]{3,20}$/.test(username) || !name) { feedback('', 'Enter a name and a username of 3–20 letters, numbers or underscores.'); return; }
    if ($('sp').value !== $('sc').value) { feedback('', 'Passwords do not match.'); return; }
    busy = true; feedback('Creating your account…');
    try {
      const { data, error } = await client.auth.signUp({ email: $('email').value.trim(), password: $('sp').value, options: { data: { full_name: name, username, requested_role: $('requested-role').value }, emailRedirectTo: new URL('login.html', location.href).href } });
      if (error) {
        if (/database error|unexpected_failure/i.test(`${error.message} ${error.code || ''}`)) throw new Error('Unable to create the account. The username may already be taken; try another username.');
        throw error;
      }
      $('sp').value = ''; $('sc').value = '';
      if (data.session) { await goToDashboard(); return; }
      feedback('If this address can be registered, check your email for a confirmation link. Then log in with your username. Curator and Collection Manager requests require administrator approval.');
    } catch (error) { feedback('', errorText(error)); } finally { busy = false; }
  };
}
if (page === 'reset') {
  $('rf').onsubmit = async e => {
    e.preventDefault(); if (busy) return; busy = true; feedback('Sending reset link…');
    try { const { error } = await client.auth.resetPasswordForEmail($('email').value.trim(), { redirectTo: new URL('cloud.html', location.href).href }); if (error) throw error; feedback('If an account exists, check your email for a reset link.'); }
    catch (error) { feedback('', errorText(error)); } finally { busy = false; }
  };
}
