import { client } from './supabase-client.mjs';

// Original MUSEION dashboard layouts, with Supabase as the sole data source.
const admin = document.body.dataset.dashboard === 'admin';
const $ = s => document.querySelector(s);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const editable = role => ['Administrator','Registrar','Curator','Conservator','Museum Staff'].includes(role);
const STATUS = ['In storage','On display','On loan','Conservation','Needs inspection'];
const ROLES = ['Administrator','Registrar','Curator','Conservator','Museum Staff','Researcher'];
const USER_NAV = [['dashboard','Dashboard'],['inventory','Object inventory'],['locations','Locations'],['loans','Loans & movements'],['conservation','Conservation'],['reports','Reports'],['equipment','Equipment'],['settings','Settings']];
const ICONS = {dashboard:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',inventory:'<path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',locations:'<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',loans:'<path d="M4 8h15l-4-4M20 16H5l4 4"/>',conservation:'<path d="M12 3 4 6v6c0 5 4 8 8 9 4-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',reports:'<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',equipment:'<path d="M3 7h18v14H3zM8 7V4h8v3M3 12h18"/>'};
let user, profile, records = {}, channel, timer, debounce, busy = false, loading = false, rerun = false, disposed = false;
let page = admin ? 'index' : 'dashboard';
let realtimeStatus = 'Connecting to Supabase…', dataFresh = true;
function updateConnection() { connection(dataFresh ? realtimeStatus : 'Data refresh failed · retrying every 30 seconds'); }
const content = admin ? $('#view') : $('#pg');
const count = status => (records.objects || []).filter(o => o.status === status).length;
const canAdmin = () => profile?.role === 'Administrator';
function message(text, isError = false) {
  let box = $('#dash-message');
  if (!box) { box = document.createElement('div'); box.id = 'dash-message'; box.setAttribute('role','status'); content.parentNode.insertBefore(box, content); }
  box.className = isError ? 'dash-notice dash-error' : 'dash-notice'; box.textContent = text || ''; box.hidden = !text;
}
function connection(text) { $('#connection-status').textContent = text; }
function btn(label, action, id = '', primary = false) { return `<button type="button" class="btn ${primary ? (admin ? 'pri' : 'p') : ''}" data-action="${esc(action)}" data-id="${esc(id)}">${esc(label)}</button>`; }
function head(eye, title, description, actions = '') {
  return admin ? `<div class="eye">${esc(eye)}</div><div class="head"><div><h1>${esc(title)}</h1><p class="sub">${esc(description)}</p></div><div class="btns">${actions}</div></div>` : `<div class="hd"><div><div class="ey">${esc(eye)}</div><h1>${esc(title)}</h1><div class="sub">${esc(description)}</div></div><div style="display:flex;gap:8px;flex-wrap:wrap">${actions}</div></div>`;
}
function stats(entries) {
  return `<div class="stats">${entries.map(([label, value, note]) => admin ? `<div class="stat"><span>${esc(label)}</span><b>${esc(value)}</b><small>${esc(note)}</small></div>` : `<div class="card stat"><div class="t">${esc(label)}</div><div class="n">${esc(value)}</div><div class="d">${esc(note)}</div></div>`).join('')}</div>`;
}
function panel(title, body, extra = '') { return admin ? `<section class="card panel"><div class="ph"><h2>${esc(title)}</h2>${extra}</div>${body}</section>` : `<section class="card tb"><div class="ch"><h3>${esc(title)}</h3>${extra}</div>${body}</section>`; }
function table(headers, rows, empty = 'No records found.') {
  if (!rows.length) return `<p class="empty" style="padding:20px">${esc(empty)}</p>`;
  return `<div class="tw"><table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function badge(s) { return `<span class="pill">${esc(s || '—')}</span>`; }
function dt(s) { if (!s) return '—'; const d = new Date(s); return Number.isNaN(d.valueOf()) ? String(s) : d.toLocaleString(); }
function publicationFor(object) { return (records.object_publications || []).find(p=>p.object_id===object.id); }
function objectRows(list) { return list.map(o => { const publication=publicationFor(o), holder=publication?.custodian_id===profile.id; return [`<b>${esc(o.name)}</b><small>${esc(o.detail || '')}</small>${(canAdmin()||holder)?`<small>Public: ${publication?.visible ? 'shared' : 'private'}</small>`:''}`, esc(o.id), esc(o.collection || '—'), esc(o.location || '—'), badge(o.status), `${btn('View','object-view',o.id)} ${editable(profile.role) ? btn('Edit','object-edit',o.id) : ''} ${canAdmin() ? btn('Assign holder','holder-assign',o.id) : ''} ${holder ? btn('Public sharing','publication-edit',o.id) : ''} ${canAdmin() ? btn('Delete','object-delete',o.id) : ''}`]; }); }
function peopleRows(list) { return list.map(p=>[`<b>${esc(p.full_name || '—')}</b><small>${esc(p.email || '')}</small>`,esc(p.role),esc(p.access || '—'),badge(p.status),esc(dt(p.last_active)),btn('Edit access','person-edit',p.id)]); }
function requestRows(list) { return list.map(r=>[esc(r.type),`<b>${esc(r.title || '—')}</b><small>${esc(r.note || '')}</small>`,esc(r.requested_by || '—'),badge(r.status),`${btn('Details','request-view',r.id)} ${canAdmin() && r.status === 'pending' ? btn(r.type === 'New accession record' ? 'Approve & add' : 'Approve','request-approve',r.id,true) + ' ' + btn('Request changes','request-changes',r.id) : ''}`]); }
function reportRows(list) { return list.map(r=>[esc(r.name),esc(r.created_by || '—'),esc(r.period || '—'),badge(r.status),esc(dt(r.created_at)),(['Collection overview','Loans & movements','Condition & conservation'].includes(r.name)?btn('Download CSV','report-download',r.id):'Unavailable')]); }
function auditRows(list) { return list.map(a=>[esc(dt(a.created_at)),`<b>${esc(a.event)}</b><small>${esc(a.target || '')}</small>`,esc(a.user_name || '—'),esc(a.ip || '—'),badge(a.result || '—')]); }
function equipmentRows(list) { return list.filter(x=>x.asset_kind === 'equipment').map(a=>[esc(a.asset_code),`<b>${esc(a.name)}</b>`,esc(a.description || '—'),esc(a.condition || '—'),esc(a.status || '—'),canAdmin()?`${btn('Edit','equipment-edit',a.id)} ${btn('Delete','equipment-delete',a.id)}`:'']); }
function searchTools() { return `<div class="${admin ? 'tools' : 'tool'}"><input id="dash-filter" placeholder="Search records" aria-label="Search records"></div>`; }
function objectPanel(list, title = 'Object inventory') { return panel(title, searchTools()+table(['Object name','Accession ID','Collection','Current location','Status','Actions'], objectRows(list))); }
function pending() { return (records.requests || []).filter(r=>r.status === 'pending'); }
function setUpSidebar() {
  if (admin) {
    const initials=(profile.full_name || user.email || 'U').split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();
    $('#mav').textContent = $('#tav').textContent = initials; $('#mnm').textContent = profile.full_name || user.email; $('#mrl').textContent = profile.role;
    const settings=records.settings?.[0]?.data; $('#wsn').textContent = settings?.name || 'City Museum';
  } else {
    const nav=USER_NAV.map(([id,label])=>`<a href="#${id}" class="${page===id?'on':''}"><svg class="ic" viewBox="0 0 24 24">${ICONS[id]}</svg>${esc(label)}</a>`).join('');
    $('#side').innerHTML=`<div class="logo"><svg class="ic" style="width:22px;height:22px" viewBox="0 0 24 24"><path d="M3 9 12 3l9 6M5 9v9M9 9v9M15 9v9M19 9v9M3 21h18"/></svg>MUSEION</div><div class="lab">Collections workspace</div><nav>${nav}</nav>${canAdmin()?'<nav><a href="admin.html">Admin console</a></nav>':''}<nav><a href="index.html">Public collection ↗</a></nav><div class="sp"></div><div class="promo"><b>A place for every story.</b>Keep your collection connected, documented, and cared for.</div><div class="me">${esc(profile.full_name || user.email)}<small>${esc(profile.role)} · <a href="#" data-action="logout" style="color:#9fd3b6">Log out</a></small></div>`;
    $('#usr').textContent=`${profile.full_name || user.email} / ${profile.role}`;
    $('#crumb').textContent=`MUSEION / Collection management / ${USER_NAV.find(([id])=>id===page)?.[1] || 'Dashboard'}`;
    const museum=records.settings?.[0]?.data?.name; if(museum) $('.top .m').firstChild.textContent=museum;
  }
}
function renderAdmin() {
  const objs=records.objects||[], ppl=records.profiles||[], req=records.requests||[], reports=records.reports||[], audit=records.audit_log||[], n=pending();
  document.querySelectorAll('.nav a[data-go]').forEach(a=>a.classList.toggle('on',a.dataset.go===page));
  if (page === 'index') return head('Administration overview','Admin dashboard','Manage your team, oversee approvals, and keep your collection secure.',btn('View audit log','navigate','audit')+btn('Invite user','person-invite','',true)) + stats([['Active users',ppl.filter(p=>p.status==='Active').length,'Currently able to sign in'],['Pending approvals',n.length,'Across all collections'],['Collection objects',objs.length,'Records in Supabase'],['Access alerts',audit.filter(a=>a.result&&a.result!=='Success').length,'Recorded unsuccessful events']]) + `<div class="grid">${panel('Pending approvals',table(['Request','Title','Requested by','Status','Actions'],requestRows(n.slice(0,5)),'All caught up. No pending approvals.'),'<a href="#approvals" data-go="approvals">Show all requests</a>')}${panel('System health','<p>Supabase connection status is shown at the bottom of the page.</p><p>Backup and storage usage information is not available here.</p>')}</div><div class="grid" style="margin-top:16px">${panel('Users & access',table(['User','Role','Access','Status','Last active',''],peopleRows(ppl.slice(0,5))),'<a href="#users" data-go="users">Manage all users</a>')}${panel('Recent activity',table(['Time','Event / target','User','IP','Result'],auditRows(audit.slice(0,5)),'No audit events available.'),'<a href="#audit" data-go="audit">View activity log</a>')}</div>`;
  if (page === 'users') return head('Users & roles','Users & roles','Manage museum access and keep every collection in trusted hands.',btn('Invite user','person-invite','',true)) + stats([['Total users',ppl.length,'Across museum teams'],['Active users',ppl.filter(p=>p.status==='Active').length,'Currently able to sign in'],['Invitations pending',ppl.filter(p=>p.status==='Invited').length,'Awaiting sign-up'],['Suspended',ppl.filter(p=>p.status==='Suspended').length,'Access paused']])+panel(`All users (${ppl.length})`,'<p class="dash-notice">Collection access is an informational label, not a collection-level restriction. Database permissions are enforced by role.</p>'+searchTools()+table(['User','Role','Collection access','Status','Last active',''],peopleRows(ppl)));
  if (page === 'approvals') return head('Review & approve','Approval queue','Review collection changes and loan requests before they go live.')+stats([['Pending requests',n.length,'Across all collections'],['High priority',n.filter(r=>r.priority==='High priority').length,'Need administrator review'],['Approved',req.filter(r=>r.status==='approved').length,'Previously reviewed'],['Changes requested',req.filter(r=>r.status==='changes').length,'Returned for revision']])+panel('Requests',searchTools()+table(['Type','Title / documentation','Requested by','Status','Actions'],requestRows(req),'No requests yet.'))+`<p class="dash-notice">Approving a new accession creates its object. Other approvals update request status only; related changes must be made separately.</p>`;
  if (page === 'objects') return head('Collection administration','Object inventory','Oversee collection records, track locations, and resolve documentation gaps.',btn('Import browser records','open-import')+btn('Add object','object-add','',true))+'<p class="dash-notice">Assign a holder to each object. Only its assigned holder can share it publicly. Changing the holder makes it private again.</p>'+stats([['Total objects',objs.length,'Across all collections'],['On display',count('On display'),'Currently in galleries'],['On loan',count('On loan'),'At partner institutions'],['Needs inspection',count('Needs inspection'),'Condition review requested']])+objectPanel(objs,`All objects (${objs.length})`);
  if (page === 'audit') return head('Security & accountability','Audit log','Review database changes recorded since audit logging was enabled. Sign-in attempts are not tracked here.',btn('Export audit log','export-audit'))+panel('Workspace activity',searchTools()+table(['Time','Event / target','User','IP address','Result'],auditRows(audit),'No audit events have been recorded.'));
  if (page === 'reports') return head('Insights & reporting','Reports','Create report entries and download current collection data. Downloads are not historical snapshots; loan and care reports are status-based object lists.',btn('Create report','report-add','',true))+stats([['Saved reports',reports.length,'Available in this workspace'],['Objects in scope',objs.length,'In the collection'],['Pending requests',n.length,'Awaiting review'],['Locations',new Set(objs.map(o=>o.location).filter(Boolean)).size,'Referenced by objects']])+panel('Reports',table(['Report','Created by','Period','Status','Created',''],reportRows(reports),'No reports have been created.'));
  if (page === 'settings') return head('Workspace settings','Settings','Manage workspace information and account security.')+panel('Museum details',settingsInfo()+btn('Edit museum details','settings-edit'))+panel('Security & access','<p>Account roles are managed in Users & roles. Passwords are managed by Supabase Auth.</p><p>Security features such as backups and two-factor enforcement are not controlled on this page.</p>');
  return '';
}
function settingsInfo() { const s=records.settings?.[0]?.data || {}; return `<div class="kv"><span>Museum name</span><b>${esc(s.name || 'Not set')}</b></div><div class="kv"><span>Contact email</span><b>${esc(s.email || 'Not set')}</b></div><div class="kv"><span>Time zone</span><b>${esc(s.tz || 'Not set')}</b></div>`; }
function renderUser() {
  const objs=records.objects||[], req=records.requests||[], reports=records.reports||[], locations=records.locations||[], n=pending(), att=objs.filter(o=>['Needs inspection','Conservation'].includes(o.status));
  const add=editable(profile.role)?btn('Add object','object-add','',true):'';
  if (page==='dashboard') return head('Collection overview','Dashboard','A clearer view of your collection, and what needs your attention.',btn('Export inventory','export-objects')+add)+stats([['Total objects',objs.length,'In the collection'],['On display',count('On display'),'Currently in galleries'],['On loan',count('On loan'),'Outside the museum'],['Needs attention',att.length,'Conservation or inspection']])+`<div class="two">${panel('Your collection, at a glance',`<div style="padding:14px">${[...new Set(objs.map(o=>o.collection||'Unassigned'))].sort().map(c=>`<div class="row"><span>${esc(c)}</span><b>${objs.filter(o=>(o.collection||'Unassigned')===c).length}</b></div>`).join('') || '<p>No collections recorded yet.</p>'}</div>`)}${panel('Needs your attention',`<div style="padding:14px"><div class="row"><span>Objects needing attention</span><b>${att.length}</b></div><div class="row"><span>Requests awaiting approval</span><b>${n.length}</b></div><div class="row"><span>Location details missing</span><b>${objs.filter(o=>!o.location).length}</b></div></div>`)}</div>`+objectPanel(objs.slice(0,10),'Recent object inventory');
  if (page==='inventory') return head('Collections workspace','Object inventory','Catalog, locate, and manage the objects in your collection.',btn('Export inventory','export-objects')+add)+stats([['Total objects',objs.length,'Across all collections'],['On display',count('On display'),'Currently in galleries'],['On loan',count('On loan'),'Outside the museum'],['Needs attention',att.length,'Conservation or inspection']])+objectPanel(objs,`All objects (${objs.length})`);
  if (page==='locations') { const used=new Map(); for(const o of objs) used.set(o.location||'Unassigned',(used.get(o.location||'Unassigned')||0)+1); const all=new Set([...locations.map(l=>l.name),...used.keys()]); const rows=[...all].map(name=>[esc(name),esc(locations.find(l=>l.name===name)?.floor_or_wing||'—'),esc(used.get(name)||0),badge(name==='Unassigned'?'Needs details':'Tracked')]); return head('Collection locations','Locations','Understand where objects are stored, displayed, and cared for.',btn('Export inventory','export-objects')+add)+stats([['Locations',all.size,'Referenced or registered'],['Objects tracked',objs.length,'In the inventory'],['Missing location',used.get('Unassigned')||0,'Needs documentation'],['Galleries',[...all].filter(x=>/gallery/i.test(x)).length,'Display spaces']])+panel('Location directory',searchTools()+table(['Location','Floor or wing','Objects','Status'],rows,'No locations found.')); }
  if (page==='loans') { const onLoan=objs.filter(o=>o.status==='On loan'), related=req.filter(r=>/loan|movement/i.test(r.type)), movements=records.object_movements||[]; return head('Collection logistics','Loans & movements','Track object journeys, manage loans, and plan safe returns.',editable(profile.role)?btn('Record movement','movement-add')+btn('New loan request','loan-request','',true):'')+stats([['Objects on loan',onLoan.length,'Currently outside the museum'],['Loan requests',related.filter(r=>r.status==='pending').length,'Awaiting review'],['Requests',related.length,'In the shared workspace'],['On site',objs.length-onLoan.length,'Not marked on loan']])+objectPanel(onLoan,'Objects on loan')+panel('Movement history',table(['Date','Object','From','To','Reason'],movements.slice().reverse().map(m=>[esc(dt(m.moved_at)),esc(m.object_id),esc(m.from_location||'—'),esc(m.to_location||'—'),esc(m.reason||'—')]),'No movements recorded.'))+panel('Loan and movement requests',table(['Type','Title / documentation','Requested by','Status','Actions'],requestRows(related),'No loan or movement requests.')); }
  if (page==='conservation') { const related=req.filter(r=>/conservation|condition/i.test(r.type)), history=records.object_condition_records||[]; return head('Collection care','Conservation','Monitor condition, prioritize care, and document treatment requests.',editable(profile.role)?btn('Record condition','condition-add')+btn('New assessment request','care-request','',true):'')+stats([['In conservation',count('Conservation'),'Under treatment'],['Needs inspection',count('Needs inspection'),'Awaiting assessment'],['Treatment requests',related.filter(r=>r.status==='pending').length,'Awaiting review'],['Other objects',objs.length-att.length,'Not flagged for care']])+objectPanel(att,'Objects needing care')+panel('Condition history',table(['Date','Object','Condition','Notes'],history.slice().reverse().map(h=>[esc(dt(h.recorded_at)),esc(h.object_id),esc(h.condition),esc(h.notes||'—')]),'No condition assessments recorded.'))+panel('Care requests',table(['Type','Title / documentation','Requested by','Status','Actions'],requestRows(related),'No care requests.')); }
  if (page==='reports') return head('Collection insights','Reports','Create report entries and download current collection data. Downloads are not historical snapshots; loan and care reports are status-based object lists.',btn('Create report','report-add','',true))+stats([['Saved reports',reports.length,'In this workspace'],['Pending approvals',n.length,'Across all requests'],['Objects in scope',objs.length,'In the collection'],['Locations',new Set(objs.map(o=>o.location).filter(Boolean)).size,'Tracked']])+panel('Report register',table(['Report','Created by','Period','Status','Created',''],reportRows(reports),'No reports have been created.'));
  if (page==='equipment') return head('Museum operations','Equipment','Track museum equipment separately from collection objects.',canAdmin()?btn('Add equipment','equipment-add','',true):'')+panel('Equipment',searchTools()+table(['Code','Name','Description','Condition','Status','Actions'],equipmentRows(records.assets||[]),'No equipment records found.'));
  if (page==='settings') return head('Personal workspace','Settings','Your profile and account security.')+panel('Personal profile',`<div style="padding:16px"><div class="row"><b>Full name</b><span>${esc(profile.full_name||'—')}</span></div><div class="row"><b>Email address</b><span>${esc(profile.email||user.email||'—')}</span></div><div class="row"><b>Account role</b><span>${esc(profile.role)}</span></div><div class="row"><b>Collection access</b><span>${esc(profile.access||'—')}</span></div><p class="sub">Your role is managed by your museum administrator. Collection access is an informational label, not a collection-level restriction.</p><p><a href="reset.html">Reset password</a></p></div>`);
  return '';
}
function render() {
  if (!profile) return;
  const previousFilter = $('#dash-filter')?.value || '';
  const filterFocused = document.activeElement === $('#dash-filter');
  setUpSidebar();
  if (admin && page === 'equipment') content.innerHTML=head('Museum operations','Equipment','Track museum equipment separately from collection objects.',btn('Add equipment','equipment-add','',true))+panel('Equipment',searchTools()+table(['Code','Name','Description','Condition','Status','Actions'],equipmentRows(records.assets||[]),'No equipment records found.'));
  else content.innerHTML=admin?renderAdmin():renderUser();
  const filter=$('#dash-filter'); if(filter) { const apply=()=>{const q=filter.value.toLowerCase();content.querySelectorAll('tbody tr').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(q));}; filter.addEventListener('input',apply);filter.value=previousFilter;apply();if(filterFocused){filter.focus();filter.setSelectionRange(filter.value.length,filter.value.length);} }
}
async function getRows(table, fields, order='id') {
  const rows=[]; const size=500;
  for(let offset=0;;offset+=size) { const {data,error}=await client.from(table).select(fields).order(order).range(offset,offset+size-1); if(error) throw new Error(`${table}: ${error.message}`); rows.push(...data); if(data.length<size) return rows; }
}
async function refresh() {
  if (!profile||disposed) return; if(loading){rerun=true;return;} loading=true;
  try {
    const own=await client.from('profiles').select('id,auth_id,full_name,email,role,status,access').eq('auth_id',user.id).maybeSingle(); if(own.error) throw own.error;
    if (!own.data||own.data.status!=='Active') { disposed=true; await client.auth.signOut(); location.replace('login.html'); return; }
    profile=own.data; if(admin&&!canAdmin()){ location.replace('inventory.html'); return; }
    const names=['objects','assets','requests','reports','settings','locations','object_movements','object_condition_records','object_publications']; if(admin) names.push('profiles','audit_log');
    const fields={objects:'id,name,detail,collection,location,status,condition,updated_at,history',assets:'id,asset_code,name,description,condition,status,asset_kind',requests:'id,type,title,note,object_data,object_id,requested_by,status,priority,created_at',reports:'id,name,created_by,period,status,created_at',settings:'id,data,updated_at',object_publications:'object_id,custodian_id,visible,public_name,public_description,public_location,updated_at',object_movements:'id,object_id,from_location,to_location,reason,moved_at',object_condition_records:'id,object_id,condition,notes,recorded_at',locations:'id,name,floor_or_wing',profiles:'id,auth_id,full_name,email,username,role,status,access,last_active',audit_log:'id,event,target,category,user_name,ip,result,created_at'};
    const result=await Promise.all(names.map(name=>getRows(name,fields[name],name==='object_publications'?'object_id':'id'))); records=Object.fromEntries(names.map((name,i)=>[name,result[i]]));
    records.requests.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))); records.reports.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))); if(records.audit_log) records.audit_log.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
    render(); dataFresh=true; updateConnection();
  } catch(e){dataFresh=false;updateConnection();message(`Unable to refresh shared data: ${e.message || 'Please try again.'} Displayed data may be out of date.`,true);} finally {loading=false;if(rerun){rerun=false;setTimeout(refresh,0);}}
}
function scheduleRefresh(){clearTimeout(debounce);debounce=setTimeout(refresh,300);}
function subscribe(){
  channel=client.channel(`museion-original-${Date.now()}`); for(const table of ['objects','assets','requests','reports','settings','locations','profiles','object_movements','object_condition_records','object_publications',...(admin?['audit_log']:[])]) channel=channel.on('postgres_changes',{event:'*',schema:'public',table},scheduleRefresh);
  channel.subscribe(status=>{if(status==='SUBSCRIBED'){realtimeStatus='Live updates connected';scheduleRefresh();}else if(['CHANNEL_ERROR','CLOSED','TIMED_OUT'].includes(status))realtimeStatus='Live updates unavailable · refreshing every 30 seconds';else realtimeStatus='Connecting to Supabase…';updateConnection();});
  timer=setInterval(refresh,30000);
}
function dialog(title, fields, onSave, submitLabel='Save') {
  const overlay=document.createElement('div'); overlay.className='dash-overlay'; overlay.innerHTML=`<section class="dash-dialog" role="dialog" aria-modal="true" aria-labelledby="dash-dialog-title"><h2 id="dash-dialog-title">${esc(title)}</h2><form>${fields.map(f=>`<label for="field-${esc(f.key)}">${esc(f.label)}</label>${f.options?`<select id="field-${esc(f.key)}" name="${esc(f.key)}" ${f.required?'required':''}>${f.options.map(o=>`<option value="${esc(o.value)}" ${String(o.value)===String(f.value??'')?'selected':''}>${esc(o.label)}</option>`).join('')}</select>`:f.multiline?`<textarea id="field-${esc(f.key)}" name="${esc(f.key)}">${esc(f.value||'')}</textarea>`:`<input id="field-${esc(f.key)}" name="${esc(f.key)}" type="${esc(f.type||'text')}" value="${esc(f.value??'')}" ${f.required?'required':''} ${f.readonly?'readonly':''}>`}`).join('')}<p class="dash-error" role="alert"></p><div class="dash-actions"><button type="button" class="btn" data-dialog-close>Cancel</button><button class="btn ${admin?'pri':'p'}">${esc(submitLabel)}</button></div></form></section>`;
  document.body.appendChild(overlay); const form=overlay.querySelector('form'); overlay.querySelector('[data-dialog-close]').onclick=()=>overlay.remove(); overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove();});
  form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const submit=form.querySelector('button[type=submit],button:not([type])');if(submit)submit.disabled=true;try{const values=Object.fromEntries(new FormData(form));const notice=await onSave(values);overlay.remove();message(notice||'Saved to Supabase.');await refresh();}catch(error){overlay.querySelector('.dash-error').textContent=error.message||'Unable to save.';}finally{busy=false;if(submit)submit.disabled=false;}};
  overlay.querySelector('input:not([type=hidden]),select,textarea')?.focus();
}
async function checked(query, none='The record changed or you no longer have permission. Refresh and try again.') { const {data,error}=await query;if(error)throw error;if(!data?.length)throw new Error(none);return data; }
function objectForm(object) {
  if(!editable(profile.role))return;
  const o=object||{};
  dialog(object?'Edit object':canAdmin()?'Add object':'Request a new object',[
    {key:'id',label:'Accession ID',value:o.id,required:true,readonly:!!object},{key:'name',label:'Object name',value:o.name,required:true},
    {key:'detail',label:'Description / medium',value:o.detail},{key:'collection',label:'Collection',value:o.collection},{key:'location',label:object?'Current location (use Record movement to change)':'Current location',value:o.location,readonly:!!object},{key:'condition',label:object?'Condition (use Record condition to change)':'Condition',value:o.condition,readonly:!!object},
    {key:'status',label:'Status',value:o.status||'In storage',options:STATUS.map(s=>({value:s,label:s}))}
  ],async v=>{
    const item={id:v.id.trim(),name:v.name.trim(),detail:v.detail.trim()||null,collection:v.collection.trim()||null,location:v.location.trim()||null,condition:v.condition.trim()||null,status:v.status};
    if(!item.id||!item.name)throw new Error('Enter an accession ID and object name.');
    if(object){const {id,location,condition,...updates}=item;await checked(client.from('objects').update(updates).eq('id',id).eq('updated_at',object.updated_at).select('id'));return 'Object updated.';}
    if(canAdmin()){const {error}=await client.from('objects').insert(item);if(error)throw error;return 'Object added to the shared collection.';}
    const {error}=await client.from('requests').insert({id:crypto.randomUUID(),type:'New accession record',title:item.name,requested_by:profile.full_name||profile.email,user_id:profile.id,object_data:item,status:'pending'});if(error)throw error;return 'Object request submitted for administrator approval.';
  },object?'Save changes':canAdmin()?'Add object':'Submit request');
}
function assignHolderForm(object) {
  if(!canAdmin())return;
  const current=publicationFor(object), eligible=(records.profiles||[]).filter(p=>p.status==='Active'&&p.auth_id);
  dialog('Assign item holder',[
    {key:'holder',label:'Assigned holder — changing this makes the item private',value:current?.custodian_id||'',options:[{value:'',label:'No holder assigned'},...eligible.map(p=>({value:p.id,label:`${p.full_name||p.email} (${p.role})`}))]}
  ],async v=>{
    const chosen=v.holder||null;
    if((current?.custodian_id||null)!==chosen&&!confirm('Changing the assigned holder will hide this item from the public. Continue?'))throw new Error('No changes were made.');
    const {error}=await client.rpc('assign_object_holder',{p_object_id:object.id,p_holder_id:chosen});if(error)throw error;
    return 'Holder assignment saved. Only the assigned holder can choose to share the object.';
  });
}
function publicationForm(object) {
  const publication=publicationFor(object); if(!publication||publication.custodian_id!==profile.id)return;
  dialog('Public sharing — review before publishing',[
    {key:'visible',label:'Public visibility',value:publication.visible?'yes':'no',options:[{value:'no',label:'Private — not on the public homepage'},{value:'yes',label:'Public — show on the homepage'}]},
    {key:'name',label:'Public object name (visible to everyone)',value:publication.public_name||object.name,required:true},
    {key:'description',label:'Public description (optional; never include private storage details)',value:publication.public_description||'',multiline:true},
    {key:'location',label:'General public location (reset if the item moves or its status changes)',value:publication.public_location||'Not specified',options:['Not specified','In museum for viewing','In storage'].map(x=>({value:x,label:x}))}
  ],async v=>{
    if(v.name.trim().length>200||v.description.trim().length>1200)throw new Error('Public name must be at most 200 characters and description at most 1200 characters.');
    if(v.visible==='yes'&&!confirm('The name, description and general location will be visible to everyone. Have you checked that they contain no private details?'))throw new Error('No changes were made.');
    const {error}=await client.rpc('set_object_publication',{p_object_id:object.id,p_expected_updated_at:publication.updated_at,p_visible:v.visible==='yes',p_public_name:v.name.trim(),p_public_description:v.description.trim(),p_public_location:v.location});if(error)throw error;
    return v.visible==='yes'?'Object is shared on the public homepage.':'Object is private and no longer appears on the public homepage.';
  },'Save sharing');
}
function equipmentForm(item) {
  if(!canAdmin())return;const a=item||{};
  dialog(item?'Edit equipment':'Add equipment',[
    {key:'asset_code',label:'Equipment code',value:a.asset_code,required:true},{key:'name',label:'Name',value:a.name,required:true},{key:'description',label:'Description',value:a.description},{key:'condition',label:'Condition',value:a.condition},{key:'status',label:'Status',value:a.status}
  ],async v=>{const data={asset_code:v.asset_code.trim(),name:v.name.trim(),description:v.description.trim()||null,condition:v.condition.trim()||null,status:v.status.trim()||null,asset_kind:'equipment'};if(!data.asset_code||!data.name)throw new Error('Enter a code and name.');if(item)await checked(client.from('assets').update(data).eq('id',item.id).eq('asset_kind','equipment').select('id'));else {const {error}=await client.from('assets').insert(data);if(error)throw error;}return 'Equipment saved.';});
}
function personForm(person) {
  if(!canAdmin())return;
  dialog('Edit user access',[
    {key:'role',label:'Role',value:person.role,options:ROLES.map(r=>({value:r,label:r}))},{key:'status',label:'Status',value:person.status,options:['Active','Invited','Suspended'].map(s=>({value:s,label:s}))},{key:'access',label:'Collection access',value:person.access||'All collections',required:true}
  ],async v=>{if(person.id===profile.id&&(v.role!=='Administrator'||v.status!=='Active')&&!confirm('You may lose administrator access. Continue?'))throw new Error('No changes were made.');await checked(client.from('profiles').update({role:v.role,status:v.status,access:v.access.trim()}).eq('id',person.id).eq('role',person.role).eq('status',person.status).select('id'));return 'User access updated.';});
}
function inviteForm() {
  if(!canAdmin())return;
  dialog('Add invited user',[
    {key:'name',label:'Full name',required:true},{key:'email',label:'Email',type:'email',required:true},{key:'username',label:'Suggested username (optional)'},{key:'role',label:'Role',value:'Researcher',options:ROLES.map(r=>({value:r,label:r}))},{key:'access',label:'Collection access',value:'All collections',required:true}
  ],async v=>{const username=v.username.trim().toLowerCase();if(username&&!/^[a-z0-9_]{3,20}$/.test(username))throw new Error('Username must use 3–20 letters, numbers or underscores.');const data={full_name:v.name.trim(),email:v.email.trim().toLowerCase(),username:username||null,role:v.role,access:v.access.trim(),status:'Invited'};if(!data.full_name||!data.email||!data.access)throw new Error('Complete the required fields.');const {error}=await client.from('profiles').insert(data);if(error)throw error;return 'Invitation profile created. No email was sent: ask the person to sign up using this email.';},'Add invitation');
}
function requestForm(kind) {
  if(!editable(profile.role))return;
  const opts=(records.objects||[]).map(o=>({value:o.id,label:`${o.id} — ${o.name}`}));if(!opts.length){message('Add an object before creating a request.',true);return;}
  const type=kind==='loan'?'Outgoing loan request':'Conservation treatment';
  dialog(kind==='loan'?'New loan request':'New conservation assessment request',[
    {key:'object_id',label:'Object',options:opts,required:true},{key:'note',label:'Details',multiline:true}
  ],async v=>{const object=(records.objects||[]).find(o=>o.id===v.object_id);if(!object)throw new Error('Object no longer exists.');const {error}=await client.from('requests').insert({id:crypto.randomUUID(),type,title:object.name,object_id:object.id,note:v.note.trim()||null,user_id:profile.id,requested_by:profile.full_name||profile.email,status:'pending'});if(error)throw error;return 'Request submitted for review.';},'Submit request');
}
function historyForm(kind) {
  if(!editable(profile.role))return;
  const list=records.objects||[]; if(!list.length){message('Add an object first.',true);return;}
  const opts=list.map(o=>({value:o.id,label:`${o.id} — ${o.name}`}));
  const movement=kind==='movement';
  dialog(movement?'Record object movement':'Record condition assessment',[
    {key:'object_id',label:'Object',options:opts,required:true},
    {key:'value',label:movement?'New location':'Condition',required:true},
    {key:'notes',label:movement?'Reason':'Assessment notes',multiline:true}
  ],async v=>{
    const object=list.find(o=>o.id===v.object_id); if(!object)throw new Error('Object is no longer available.');
    if(!v.value.trim())throw new Error(movement?'Destination is required.':'Condition is required.');
    const args=movement?{p_object_id:object.id,p_expected_updated_at:object.updated_at,p_destination:v.value.trim(),p_reason:v.notes.trim()}:{p_object_id:object.id,p_expected_updated_at:object.updated_at,p_condition:v.value.trim(),p_notes:v.notes.trim()};
    const {error}=await client.rpc(movement?'record_object_movement':'record_object_condition',args);if(error)throw error;
    return movement?'Movement recorded and object location updated.':'Assessment recorded and object condition updated.';
  },'Record');
}
function requestDetails(req) {
  const parts=[req.title,req.note,req.object_data?JSON.stringify(req.object_data,null,2):''].filter(Boolean);
  dialog('Request details',[{key:'details',label:'Documentation',value:parts.join('\n\n'),multiline:true}],async()=> 'No changes were made.','Close');
  const form=document.querySelector('.dash-overlay form');form.querySelector('textarea').readOnly=true;
}
function settingsForm() {
  if(!canAdmin())return;const record=records.settings?.[0],s=record?.data||{};
  dialog('Museum details',[
    {key:'name',label:'Museum name',value:s.name,required:true},{key:'email',label:'Contact email',type:'email',value:s.email},{key:'tz',label:'Time zone',value:s.tz}
  ],async v=>{const data={...s,name:v.name.trim(),email:v.email.trim(),tz:v.tz.trim()};if(!data.name)throw new Error('Museum name is required.');if(record)await checked(client.from('settings').update({data,updated_at:new Date().toISOString()}).eq('id',record.id).eq('updated_at',record.updated_at).select('id'));else{const {error}=await client.from('settings').insert({id:1,data});if(error)throw error;}return 'Museum details saved.';});
}
function reportForm(){dialog('Create report',[
  {key:'name',label:'Report',value:'Collection overview',options:['Collection overview','Loans & movements','Condition & conservation'].map(x=>({value:x,label:x}))},
  {key:'period',label:'Period',value:'Current data',options:[{value:'Current data',label:'Current data'}]}
],async v=>{const {error}=await client.from('reports').insert({id:crypto.randomUUID(),name:v.name,period:v.period,status:'Ready',created_by:profile.full_name||user.email});if(error)throw error;return 'Report created. Downloads use current collection data, not a historical snapshot.';},'Create report');}
function csvCell(value){let s=String(value??'');if(/^[\t\r\n ]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function download(filename,rows){const blob=new Blob([rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);}
function exportObjects(type='Collection overview'){let list=records.objects||[];if(type==='Loans & movements')list=list.filter(o=>o.status==='On loan');if(type==='Condition & conservation')list=list.filter(o=>['Conservation','Needs inspection'].includes(o.status));download('museum-collection.csv',[['Accession ID','Name','Collection','Location','Status'],...list.map(o=>[o.id,o.name,o.collection,o.location,o.status])]);}
async function action(name,id) {
  const object=(records.objects||[]).find(o=>o.id===id), item=(records.assets||[]).find(a=>String(a.id)===id), person=(records.profiles||[]).find(p=>p.id===id), req=(records.requests||[]).find(r=>r.id===id), report=(records.reports||[]).find(r=>r.id===id);
  try {
    if(name==='navigate'){location.hash=id;return;}
    if(name==='logout'){disposed=true;clearInterval(timer);if(channel)client.removeChannel(channel);const {error}=await client.auth.signOut();if(error){disposed=false;throw error;}location.replace('login.html');return;}
    if(name==='object-add')return objectForm();
    if(name==='object-edit'&&object)return objectForm(object);
    if(name==='holder-assign'&&object)return assignHolderForm(object);
    if(name==='publication-edit'&&object)return publicationForm(object);
    if(name==='object-view'&&object){dialog('Object details',[{key:'details',label:'Collection record',value:[`${object.id} — ${object.name}`,`Collection: ${object.collection||'—'}`,`Location: ${object.location||'—'}`,`Status: ${object.status}`,`Condition: ${object.condition||'—'}`,object.detail||'',...(Array.isArray(object.history)?object.history.map(h=>`${h.d||''} ${h.m||''}`):[])].filter(Boolean).join('\n'),multiline:true}],async()=> 'No changes were made.','Close');document.querySelector('.dash-overlay textarea').readOnly=true;return;}
    if(name==='object-delete'&&object&&canAdmin()){if(!confirm(`Delete ${object.id} (${object.name})? Linked object history will also be deleted.`))return;await checked(client.from('objects').delete().eq('id',object.id).eq('updated_at',object.updated_at).select('id'));message('Object deleted.');await refresh();return;}
    if(name==='equipment-add')return equipmentForm();
    if(name==='equipment-edit'&&item)return equipmentForm(item);
    if(name==='equipment-delete'&&item&&canAdmin()){if(!confirm(`Delete equipment ${item.asset_code} (${item.name})?`))return;await checked(client.from('assets').delete().eq('id',item.id).eq('asset_kind','equipment').select('id'));message('Equipment deleted.');await refresh();return;}
    if(name==='person-edit'&&person)return personForm(person);
    if(name==='person-invite')return inviteForm();
    if(name==='request-view'&&req)return requestDetails(req);
    if(name==='movement-add')return historyForm('movement');
    if(name==='condition-add')return historyForm('condition');
    if(name==='loan-request')return requestForm('loan');
    if(name==='care-request')return requestForm('care');
    if((name==='request-approve'||name==='request-changes')&&req&&canAdmin()){
      const create=name==='request-approve'&&req.type==='New accession record';
      if(!confirm(create?'Approve this request and create the collection object?':`Mark this request as ${name==='request-approve'?'approved':'changes requested'}? This updates the request status only.`))return;
      if(create){const {data,error}=await client.rpc('approve_object_request',{request_id:req.id});if(error)throw error;message(`Request approved and object ${data} created.`);}
      else {await checked(client.from('requests').update({status:name==='request-approve'?'approved':'changes'}).eq('id',req.id).eq('status','pending').select('id'),'This request has already changed. Refresh and try again.');message('Request status updated.');}
      await refresh();return;
    }
    if(name==='report-add')return reportForm();
    if(name==='report-download'&&report){if(!['Collection overview','Loans & movements','Condition & conservation'].includes(report.name))throw new Error('This report type is not supported for CSV download.');exportObjects(report.name);message('Downloaded from current collection data, not a historical snapshot.');return;}
    if(name==='export-objects'){exportObjects();message('Inventory downloaded.');return;}
    if(name==='export-audit'&&canAdmin()){download('audit-log.csv',[['Time','Event','Target','User','IP','Result'],...(records.audit_log||[]).map(a=>[a.created_at,a.event,a.target,a.user_name,a.ip,a.result])]);message('Audit log downloaded.');return;}
    if(name==='settings-edit')return settingsForm();
    if(name==='open-import'){location.assign('cloud.html#import');return;}
  } catch(error){message(error.message||'The operation could not be completed.',true);}
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]');if(el){e.preventDefault();action(el.dataset.action,el.dataset.id||'');return;}
  const nav=e.target.closest('[data-go]');if(nav){e.preventDefault();location.hash=nav.dataset.go;}
});
if(admin){$('#lo').addEventListener('click',e=>{e.preventDefault();action('logout','');});$('#bell').addEventListener('click',()=>{const p=$('#bp');p.innerHTML=`<a href="#approvals" data-go="approvals"><b>${pending().length} pending approval(s)</b><br><small>Review requests</small></a>`;p.hidden=!p.hidden;});}
window.addEventListener('hashchange',()=>{const allowed=admin?['index','users','approvals','objects','audit','reports','settings','equipment']:USER_NAV.map(x=>x[0]);const next=location.hash.slice(1);page=allowed.includes(next)?next:(admin?'index':'dashboard');document.body.classList.remove('nav');render();});
const topSearch=admin?$('#gs'):$('#q');topSearch.addEventListener('keydown',e=>{if(e.key!=='Enter')return;e.preventDefault();const value=topSearch.value;page=admin?'objects':'inventory';if(location.hash!==`#${page}`){location.hash=page;setTimeout(()=>{const f=$('#dash-filter');if(f){f.value=value;f.dispatchEvent(new Event('input'));f.focus();}},0);}else{render();const f=$('#dash-filter');if(f){f.value=value;f.dispatchEvent(new Event('input'));f.focus();}}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleRefresh();});
client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')setTimeout(()=>{if(!disposed)location.replace('login.html');},0);});
async function init(){
  try{
    const result=await client.auth.getUser();if(result.error&&result.error.name!=='AuthSessionMissingError')throw result.error;
    user=result.data.user;if(!user){location.replace('login.html');return;}
    const own=await client.from('profiles').select('id,auth_id,full_name,email,role,status,access').eq('auth_id',user.id).maybeSingle();if(own.error)throw own.error;
    profile=own.data;if(!profile||profile.status!=='Active'){await client.auth.signOut();location.replace('login.html');return;}
    if(admin&&!canAdmin()){location.replace('inventory.html');return;}
    const allowed=admin?['index','users','approvals','objects','audit','reports','settings','equipment']:USER_NAV.map(x=>x[0]);if(allowed.includes(location.hash.slice(1)))page=location.hash.slice(1);
    await refresh();subscribe();
  }catch(e){connection('Not connected');message(`Unable to load dashboard: ${e.message||'Please refresh and try again.'}`,true);}
}
init();
