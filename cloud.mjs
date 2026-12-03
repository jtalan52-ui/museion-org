import { createClient } from './vendor/supabase.js';
import { planImport } from './cloud-data.mjs';

// This public key identifies the project; database RLS enforces permissions.
const client = createClient('https://hejydtznwsxbhyipdpjc.supabase.co', 'sb_publishable_f4IxBOEcs-ZMJ1A9zeh4Hg_PAkQiJ6H');
const $ = id => document.getElementById(id);
const editable = role => ['Administrator', 'Registrar', 'Curator', 'Conservator', 'Museum Staff'].includes(role);
let profile = null, user = null, objects = [], equipment = [], requests = [], people = [], plan = null;
let channel = null, timer = null, debounce = null, generation = 0, loading = false, pendingRefresh = false, busy = false, recovering = false;
function message(text = '', error = '') { $('message').textContent = text; $('error').textContent = error; }
function errorText(error) { return error?.message || 'Please try again.'; }
function live(text, state = 'offline') { $('live').textContent = text; $('live').dataset.state = state; }
function textCell(row, value) { const cell = document.createElement('td'); cell.textContent = value ?? '—'; row.appendChild(cell); return cell; }
function button(label, action, className = 'secondary') { const b = document.createElement('button'); b.type = 'button'; b.className = className; b.textContent = label; b.addEventListener('click', action); return b; }
function clearReview() { plan = null; $('import-review').hidden = true; $('confirm-import').checked = false; $('import').disabled = true; }
function showTab(name) {
  if ((name === 'people' || name === 'import') && profile?.role !== 'Administrator') name = 'collection';
  document.querySelectorAll('.panel').forEach(el => { el.hidden = el.id !== `panel-${name}`; });
  document.querySelectorAll('[data-tab]').forEach(el => { if (el.dataset.tab === name) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
}
document.querySelectorAll('[data-tab]').forEach(el => el.addEventListener('click', () => showTab(el.dataset.tab)));
async function getRows(table, columns, sort = 'id') {
  const rows = [], pageSize = 500;
  for (let offset = 0;; offset += pageSize) {
    const { data, error } = await client.from(table).select(columns).order(sort).range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...data); if (data.length < pageSize) return rows;
  }
}
function renderObjects() {
  const body = $('objects'); body.replaceChildren();
  for (const object of objects) {
    const row = document.createElement('tr'); for (const key of ['id','name','collection','location','status']) textCell(row, object[key]);
    const actions = textCell(row, '');
    if (editable(profile.role)) actions.append(button('Edit', () => editObject(object)));
    if (profile.role === 'Administrator') actions.append(button('Delete', () => deleteObject(object), 'danger'));
    body.append(row);
  }
  $('empty-objects').hidden = objects.length !== 0;
}
function renderEquipment() {
  const body = $('equipment'); body.replaceChildren();
  for (const item of equipment.filter(a => a.asset_kind === 'equipment')) {
    const row = document.createElement('tr'); for (const key of ['asset_code','name','condition','status']) textCell(row, item[key]);
    const actions = textCell(row, '');
    if (profile.role === 'Administrator') { actions.append(button('Edit', () => editEquipment(item))); actions.append(button('Delete', () => deleteEquipment(item), 'danger')); }
    body.append(row);
  }
  $('empty-equipment').hidden = body.children.length !== 0;
}
function renderRequests() {
  const body = $('requests'); body.replaceChildren();
  for (const request of requests) {
    const row = document.createElement('tr'); for (const key of ['type','title','requested_by','status']) textCell(row, request[key]);
    const actions = textCell(row, '');
    actions.append(button('Details', () => { const details = request.object_data ? JSON.stringify(request.object_data, null, 2) : ''; alert([request.title, request.note, details].filter(Boolean).join('\n\n')); }));
    if (profile.role === 'Administrator' && request.status === 'pending') {
      actions.append(button(request.type === 'New accession record' ? 'Approve and add object' : 'Mark approved', () => markRequest(request, 'approved')));
      actions.append(button('Request changes', () => markRequest(request, 'changes')));
    }
    body.append(row);
  }
  $('empty-requests').hidden = requests.length !== 0;
}
function renderPeople() {
  const body = $('people'); body.replaceChildren(); if (profile.role !== 'Administrator') return;
  for (const person of people) {
    const row = document.createElement('tr'); for (const key of ['full_name','email','role','status']) textCell(row, person[key]);
    const actions = textCell(row, ''); actions.append(button('Edit access', () => editPerson(person))); body.append(row);
  }
}
function render() { renderObjects(); renderEquipment(); renderRequests(); renderPeople(); }
async function refreshData() {
  if (!profile) return;
  if (loading) { pendingRefresh = true; return; }
  loading = true; const current = generation;
  try {
    const own = await client.from('profiles').select('id,full_name,email,role,status,auth_id').eq('auth_id', user.id).maybeSingle();
    if (own.error) throw own.error;
    if (current !== generation) return;
    if (!own.data || own.data.status !== 'Active') { await stopWorkspace(); message('', 'Your museum profile is missing or inactive. Contact an administrator.'); return; }
    const previousRole = profile.role; profile = own.data;
    const [o, e, r, p] = await Promise.all([
      getRows('objects','id,name,detail,collection,location,status,condition,updated_at'),
      getRows('assets','id,asset_code,name,description,condition,status,asset_kind'),
      getRows('requests','id,type,title,note,object_data,requested_by,status,created_at'),
      profile.role === 'Administrator' ? getRows('profiles','id,full_name,email,role,status') : Promise.resolve([])
    ]);
    if (current !== generation) return;
    objects = o; equipment = e; requests = r; people = p;
    $('identity').textContent = `${profile.full_name || user.email} · ${profile.role}`;
    const admin = profile.role === 'Administrator'; $('people-tab').hidden = !admin; $('import-tab').hidden = !admin; $('add-equipment').hidden = !admin; $('add-object').hidden = !editable(profile.role); $('request-create').hidden = !editable(profile.role);
    $('object-form-help').textContent = admin ? 'An administrator can add an object directly.' : 'New objects are sent to an administrator as requests.';
    if (previousRole !== profile.role) { clearReview(); showTab('collection'); }
    render();
  } catch (error) { if (current === generation) message('', `Could not refresh Supabase data: ${errorText(error)}. Displayed data may be out of date.`); }
  finally { loading = false; if (pendingRefresh) { pendingRefresh = false; setTimeout(refreshData, 0); } }
}
function scheduleRefresh() { clearTimeout(debounce); debounce = setTimeout(refreshData, 300); }
function subscribe() {
  if (channel) client.removeChannel(channel);
  channel = client.channel(`museum-workspace-${Date.now()}`);
  for (const table of ['objects','assets','profiles','requests']) channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefresh);
  channel.subscribe(status => {
    if (status === 'SUBSCRIBED') { live('Live updates connected', 'live'); scheduleRefresh(); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') live('Live updates unavailable · auto-refreshing every 30 seconds');
    else live('Connecting live updates…');
  });
  clearInterval(timer); timer = setInterval(refreshData, 30000);
}
async function stopWorkspace() {
  generation++; profile = null; user = null; objects = []; equipment = []; requests = []; people = []; clearReview();
  clearInterval(timer); clearTimeout(debounce); if (channel) { client.removeChannel(channel); channel = null; }
  $('workspace').hidden = true; $('signin').hidden = false; live('Not connected');
}
async function syncAccount() {
  const current = ++generation;
  try {
    if (recovering) { $('signin').hidden = true; $('workspace').hidden = true; $('recovery').hidden = false; return; }
    const { data: { user: signedIn }, error } = await client.auth.getUser();
    if (current !== generation) return;
    if (error && error.name !== 'AuthSessionMissingError') throw error;
    if (!signedIn) { await stopWorkspace(); return; }
    const result = await client.from('profiles').select('id,full_name,email,role,status,auth_id').eq('auth_id', signedIn.id).maybeSingle();
    if (current !== generation) return;
    if (result.error) throw result.error;
    if (!result.data || result.data.status !== 'Active') { await stopWorkspace(); throw new Error('Your museum profile is missing or inactive. Contact an administrator.'); }
    user = signedIn; profile = result.data; $('signin').hidden = true; $('recovery').hidden = true; $('workspace').hidden = false;
    showTab('collection'); await refreshData(); if (profile && current === generation) subscribe();
  } catch (error) { message('', errorText(error)); }
}
$('login').addEventListener('submit', async e => {
  e.preventDefault(); if (busy) return; busy = true; message('Signing in…');
  try { const { error } = await client.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value }); if (error) throw error; $('password').value = ''; message('Signed in.'); await syncAccount(); }
  catch (error) { message('', errorText(error)); } finally { busy = false; }
});
$('signup').addEventListener('submit', async e => {
  e.preventDefault(); if (busy) return; busy = true; message('Creating account…');
  try {
    const { data, error } = await client.auth.signUp({ email: $('signup-email').value.trim(), password: $('signup-password').value, options: { data: { full_name: $('signup-name').value.trim() }, emailRedirectTo: new URL('cloud.html', location.href).href } });
    if (error) throw error; $('signup-password').value = '';
    if (data.session) { message('Account created.'); await syncAccount(); } else message('If this address can be registered, check your email for a confirmation link before signing in.');
  } catch (error) { message('', errorText(error)); } finally { busy = false; }
});
$('reset').addEventListener('submit', async e => {
  e.preventDefault(); try { const { error } = await client.auth.resetPasswordForEmail($('reset-email').value.trim(), { redirectTo: new URL('cloud.html', location.href).href }); if (error) throw error; message('If an account exists, check your email for a reset link.'); } catch (error) { message('', errorText(error)); }
});
$('update-password').addEventListener('submit', async e => {
  e.preventDefault(); try { const { error } = await client.auth.updateUser({ password: $('new-password').value }); if (error) throw error; $('new-password').value = ''; recovering = false; await client.auth.signOut(); $('recovery').hidden = true; await stopWorkspace(); message('Password updated. Sign in with your new password.'); } catch (error) { message('', errorText(error)); }
});
$('signout').addEventListener('click', async () => { const { error } = await client.auth.signOut(); if (error) message('', errorText(error)); else { await stopWorkspace(); message('Signed out.'); } });
$('refresh').addEventListener('click', async () => { await refreshData(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleRefresh(); });
function resetObjectForm() { $('object-form').reset(); $('edit-object-id').value = ''; $('edit-object-version').value = ''; $('object-id').readOnly = false; $('object-form-title').textContent = 'Add collection object'; $('object-submit').textContent = profile?.role === 'Administrator' ? 'Add object' : 'Submit request'; }
function editObject(object) {
  resetObjectForm(); $('edit-object-id').value = object.id; $('edit-object-version').value = object.updated_at; $('object-id').value = object.id; $('object-id').readOnly = true;
  $('object-name').value = object.name || ''; $('object-detail').value = object.detail || ''; $('collection').value = object.collection || ''; $('location').value = object.location || ''; $('object-condition').value = object.condition || ''; $('status').value = object.status;
  $('object-form-title').textContent = `Edit ${object.id}`; $('object-submit').textContent = 'Save changes'; $('add-object').open = true; $('object-name').focus();
}
$('cancel-object').addEventListener('click', resetObjectForm);
$('object-form').addEventListener('submit', async e => {
  e.preventDefault(); if (busy || !profile || !editable(profile.role)) return; busy = true;
  try {
    const id = $('object-id').value.trim(), name = $('object-name').value.trim(); if (!id || !name) throw new Error('Enter an object ID and name.');
    const object = { id, name, detail: $('object-detail').value.trim() || null, collection: $('collection').value.trim() || null, location: $('location').value.trim() || null, condition: $('object-condition').value.trim() || null, status: $('status').value };
    if ($('edit-object-id').value) {
      const { id: ignored, ...updates } = object;
      const { data, error } = await client.from('objects').update(updates).eq('id', id).eq('updated_at', $('edit-object-version').value).select('id'); if (error) throw error; if (!data?.length) throw new Error('This object changed or you no longer have permission. Refresh and review it before saving again.');
      message('Object updated in Supabase.');
    } else if (profile.role === 'Administrator') {
      const { error } = await client.from('objects').insert(object); if (error) throw error; message('Object added to Supabase.');
    } else {
      const { error } = await client.from('requests').insert({ id: crypto.randomUUID(), type: 'New accession record', title: name, requested_by: profile.full_name || user.email, user_id: profile.id, object_data: object, status: 'pending' }); if (error) throw error; message('Object request submitted for administrator review; no object has been created yet.');
    }
    resetObjectForm(); $('add-object').open = false; await refreshData();
  } catch (error) { message('', errorText(error)); } finally { busy = false; }
});
async function deleteObject(object) {
  if (!confirm(`Delete collection object ${object.id} (${object.name})? This also deletes its linked object history.`)) return;
  try { const { data, error } = await client.from('objects').delete().eq('id', object.id).eq('updated_at', object.updated_at).select('id'); if (error) throw error; if (!data?.length) throw new Error('The object changed or you do not have permission. Refresh and try again.'); message('Object deleted.'); await refreshData(); } catch (error) { message('', errorText(error)); }
}
function resetEquipmentForm() { $('equipment-form').reset(); $('edit-equipment-id').value = ''; $('equipment-form-title').textContent = 'Add equipment'; }
function editEquipment(item) { resetEquipmentForm(); $('edit-equipment-id').value = item.id; $('equipment-code').value = item.asset_code; $('equipment-name').value = item.name; $('equipment-description').value = item.description || ''; $('equipment-condition').value = item.condition || ''; $('equipment-status').value = item.status || ''; $('equipment-form-title').textContent = `Edit ${item.asset_code}`; $('add-equipment').open = true; $('equipment-name').focus(); }
$('cancel-equipment').addEventListener('click', resetEquipmentForm);
$('equipment-form').addEventListener('submit', async e => {
  e.preventDefault(); if (busy || profile?.role !== 'Administrator') return; busy = true;
  try { const item = { asset_code: $('equipment-code').value.trim(), name: $('equipment-name').value.trim(), description: $('equipment-description').value.trim() || null, condition: $('equipment-condition').value.trim() || null, status: $('equipment-status').value.trim() || null, asset_kind: 'equipment' }; if (!item.asset_code || !item.name) throw new Error('Enter an equipment code and name.');
    const query = $('edit-equipment-id').value ? client.from('assets').update(item).eq('id', $('edit-equipment-id').value).eq('asset_kind', 'equipment').select('id') : client.from('assets').insert(item).select('id');
    const { data, error } = await query; if (error) throw error; if (!data?.length) throw new Error('Equipment was not saved. Refresh and check your permissions.'); resetEquipmentForm(); $('add-equipment').open = false; message('Equipment saved.'); await refreshData();
  } catch (error) { message('', errorText(error)); } finally { busy = false; }
});
async function deleteEquipment(item) { if (!confirm(`Delete equipment ${item.asset_code} (${item.name})?`)) return; try { const { data, error } = await client.from('assets').delete().eq('id', item.id).eq('asset_kind', 'equipment').select('id'); if (error) throw error; if (!data?.length) throw new Error('Equipment was not deleted. Refresh and check your permissions.'); message('Equipment deleted.'); await refreshData(); } catch (error) { message('', errorText(error)); } }
$('request-form').addEventListener('submit', async e => { e.preventDefault(); if (!profile || !editable(profile.role)) return; try { const title = $('request-title').value.trim(); if (!title) throw new Error('Enter a request title.'); const { error } = await client.from('requests').insert({ id: crypto.randomUUID(), type: 'General request', title, note: $('request-note').value.trim() || null, requested_by: profile.full_name || user.email, user_id: profile.id, status: 'pending' }); if (error) throw error; $('request-form').reset(); message('Request submitted.'); await refreshData(); } catch (error) { message('', errorText(error)); } });
async function markRequest(request, status) {
  const createsObject = status === 'approved' && request.type === 'New accession record';
  if (!confirm(createsObject ? 'Approve this request and create the collection object?' : `Mark this request as ${status}? This changes its status only.`)) return;
  try {
    if (createsObject) {
      const { data, error } = await client.rpc('approve_object_request', { request_id: request.id });
      if (error) throw error; message(`Request approved and object ${data} created.`);
    } else {
      const { data, error } = await client.from('requests').update({status}).eq('id', request.id).eq('status', 'pending').select('id');
      if (error) throw error; if (!data?.length) throw new Error('The request has already changed. Refresh and try again.'); message('Request status updated.');
    }
    await refreshData();
  } catch (error) { message('', errorText(error)); }
}
async function editPerson(person) {
  const roles = ['Administrator','Registrar','Curator','Conservator','Museum Staff','Researcher'];
  const role = prompt(`Role for ${person.full_name || person.email}:\n${roles.join(', ')}`, person.role); if (role === null) return;
  if (!roles.includes(role.trim())) { message('', 'Invalid role.'); return; }
  const status = prompt('Status: Active, Invited, or Suspended', person.status); if (status === null) return;
  if (!['Active','Invited','Suspended'].includes(status.trim())) { message('', 'Invalid status.'); return; }
  if (person.id === profile.id && (role.trim() !== 'Administrator' || status.trim() !== 'Active') && !confirm('You are changing your own administrator access. You may lose access. Continue?')) return;
  try { const { data, error } = await client.from('profiles').update({role:role.trim(), status:status.trim()}).eq('id', person.id).eq('role',person.role).eq('status',person.status).select('id'); if (error) throw error; if (!data?.length) throw new Error('This account changed or you no longer have permission. Refresh and try again.'); message('Access updated.'); await refreshData(); } catch (error) { message('', errorText(error)); }
}
$('preview').addEventListener('click', async () => {
  if (profile?.role !== 'Administrator') return;
  try { const fresh = await getRows('objects','id'); const raw = localStorage.getItem('museion_v2'); if (!raw) throw new Error('No browser collection data was found on this device.'); plan = planImport(raw, fresh.map(o => o.id)); $('import-summary').textContent = `${plan.candidates.length} ready to import; ${plan.skipped.length} skipped.`; $('import-details').textContent = [...plan.candidates.map(o => `${o.id} — ${o.name} · ${o.collection || 'No collection'} · ${o.location || 'No location'} · ${o.status}`), ...plan.skipped.map(reason => `Skipped: ${reason}`)].join('\n') || 'Nothing to import.'; $('import-review').hidden = false; $('confirm-import').checked = false; $('import').disabled = true; message('Review the list before importing.'); } catch (error) { message('', errorText(error)); }
});
$('confirm-import').addEventListener('change', () => { $('import').disabled = !$('confirm-import').checked || !plan?.candidates.length; });
$('import').addEventListener('click', async () => {
  if (busy || profile?.role !== 'Administrator' || !$('confirm-import').checked || !plan?.candidates.length) return;
  busy = true; $('import').disabled = true; const candidates = plan.candidates.slice(), failures = []; let imported = 0;
  try { for (const item of candidates) { const { error } = await client.from('objects').insert(item); if (error) failures.push(`${item.id}: ${error.message}`); else imported++; } clearReview(); await refreshData(); message(`${imported} object(s) imported. Browser data was not deleted.`, failures.length ? `Some items were not imported:\n${failures.join('\n')}` : ''); } finally { busy = false; }
});
client.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') recovering = true;
  if (['SIGNED_IN','SIGNED_OUT','PASSWORD_RECOVERY'].includes(event)) setTimeout(() => { if (!busy || event === 'PASSWORD_RECOVERY') syncAccount(); }, 0);
});
if (location.hash === '#signup') $('signup').closest('details').open = true;
syncAccount();
