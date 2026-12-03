import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { planImport } from '../cloud-data.mjs';

function fakeClient(role = 'Administrator') {
  let user = null, authCb = () => {}, realtimeCb = () => {}, channelStatus = () => {};
  const records = { objects:[{id:'asset-1',name:'Old Clay Jar',collection:'Archaeology',location:'Shelf',status:'In storage',updated_at:'v1'}], assets:[], requests:[], profiles:[{id:'profile-1',auth_id:'user-1',full_name:'Test User',email:'test@example.com',role,status:'Active'}] };
  const db = {
    records,
    auth: { async getUser(){ return {data:{user},error:null}; }, async signInWithPassword({email,password}){ if(password !== 'correct') return {error:{message:'Invalid credentials'}}; user={id:'user-1',email}; authCb('SIGNED_IN'); return {error:null}; }, async signOut(){user=null; authCb('SIGNED_OUT'); return {error:null};}, onAuthStateChange(fn){ authCb=fn; }, async signUp(){return {data:{session:null},error:null};}, async resetPasswordForEmail(){return {error:null};}, async updateUser(){return {error:null};} },
    from(table) {
      let operation = 'select', payload = null, filters = [];
      const matching = () => records[table].filter(row => filters.every(([k,v])=>String(row[k])===String(v)));
      const query = {
        select(){ return query; }, order(){ return query; }, eq(k,v){filters.push([k,v]);return query;},
        async maybeSingle(){ return {data:matching()[0] || null,error:null}; },
        async range(start,end){ return {data:matching().slice(start,end+1),error:null}; },
        insert(row){operation='insert';payload=row;return query;}, update(row){operation='update';payload=row;return query;}, delete(){operation='delete';return query;},
        then(resolve,reject){
          let data=[]; let error=null;
          if (operation === 'insert') { if (records[table].some(r => r.id===payload.id)) error={message:'duplicate ID'}; else {const row={...payload}; if(table==='objects')row.updated_at='v2'; records[table].push(row);data=[row];} }
          if (operation === 'update') { data=matching(); data.forEach(row=>Object.assign(row,payload,{updated_at:'v2'})); }
          if (operation === 'delete') {data=matching();records[table]=records[table].filter(row=>!data.includes(row));}
          return Promise.resolve({data,error}).then(resolve,reject);
        }
      }; return query;
    },
    async rpc(name, args){ if (name !== 'approve_object_request') return {error:{message:'unexpected RPC'}}; const req=records.requests.find(r=>r.id===args.request_id); if (!req || req.status!=='pending') return {error:{message:'already reviewed'}}; const obj={...req.object_data,updated_at:'v2'}; records.objects.push(obj); req.status='approved'; return {data:obj.id,error:null}; },
    channel(){ return { on(_event,_filter,fn){realtimeCb=fn;return this;}, subscribe(fn){channelStatus=fn;fn('SUBSCRIBED');return this;} }; },
    removeChannel(){}, emit(){realtimeCb();}, failRealtime(){channelStatus('CHANNEL_ERROR');}
  }; return db;
}
async function setup(role) {
  const html=readFileSync('cloud.html','utf8').replace(/<script type="module"[^>]*><\/script>/,'');
  const dom=new JSDOM(html,{url:'https://example.test/cloud.html',runScripts:'dangerously'});
  const db=fakeClient(role); const w=dom.window; w.createClient=()=>db; w.planImport=planImport; w.confirm=()=>true;
  const code=readFileSync('cloud.mjs','utf8').replace(/^import .*;\n/gm,''); w.eval(code);
  await wait(); return {w,db, d:w.document, close:()=>w.close()};
}
const wait = (ms=25) => new Promise(resolve=>setTimeout(resolve,ms));
async function login(x) {
  x.d.getElementById('email').value='test@example.com'; x.d.getElementById('password').value='correct';
  x.d.getElementById('login').dispatchEvent(new x.w.Event('submit',{cancelable:true})); await wait(80);
}
test('real account flow renders Supabase data and reacts to realtime changes', async () => {
  const x=await setup(); try { await login(x); assert.equal(x.d.getElementById('workspace').hidden,false); assert.match(x.d.getElementById('objects').textContent,/Old Clay Jar/); assert.match(x.d.getElementById('live').textContent,/Live updates connected/);
    x.db.records.objects.push({id:'OBJ-2',name:'New painting',status:'On display',updated_at:'v1'}); x.db.emit(); await wait(400); assert.match(x.d.getElementById('objects').textContent,/New painting/);
  } finally {x.close();}
});
test('admin previews and imports browser objects without deleting source data', async () => {
  const x=await setup(); try { x.w.localStorage.setItem('museion_v2',JSON.stringify({objects:[{id:'OBJ-2',name:'Imported',status:'In storage'}]})); await login(x); x.d.getElementById('preview').click(); await wait(); assert.match(x.d.getElementById('import-details').textContent,/Imported/); const check=x.d.getElementById('confirm-import'); check.checked=true; check.dispatchEvent(new x.w.Event('change')); x.d.getElementById('import').click(); await wait(80); assert.ok(x.db.records.objects.some(o=>o.id==='OBJ-2')); assert.ok(x.w.localStorage.getItem('museion_v2')); } finally {x.close();}
});
test('researcher does not see administrator controls', async () => {
  const x=await setup('Researcher'); try { await login(x); assert.equal(x.d.getElementById('people-tab').hidden,true); assert.equal(x.d.getElementById('import-tab').hidden,true); assert.equal(x.d.getElementById('add-object').hidden,true); } finally {x.close();}
});

test('curator submits a new object as a request instead of creating it', async () => {
  const x=await setup('Curator'); try { await login(x); const d=x.d;
    d.getElementById('object-id').value='OBJ-3'; d.getElementById('object-name').value='Requested vase';
    d.getElementById('object-form').dispatchEvent(new x.w.Event('submit',{cancelable:true})); await wait(80);
    assert.ok(!x.db.records.objects.some(o=>o.id==='OBJ-3')); assert.equal(x.db.records.requests[0].object_data.id,'OBJ-3');
    assert.equal(x.db.records.requests[0].user_id,'profile-1');
  } finally {x.close();}
});
test('admin reviews object requests through the atomic server function', async () => {
  const x=await setup(); try { x.db.records.requests.push({id:'r1',type:'New accession record',title:'Vase',requested_by:'Staff',status:'pending',object_data:{id:'OBJ-4',name:'Vase',status:'In storage'}}); await login(x);
    const btn=Array.from(x.d.querySelectorAll('#requests button')).find(b=>b.textContent==='Approve and add object'); assert.ok(btn); btn.click(); await wait(80);
    assert.equal(x.db.records.requests[0].status,'approved'); assert.ok(x.db.records.objects.some(o=>o.id==='OBJ-4'));
  } finally {x.close();}
});
test('realtime failure is visible instead of claiming data is live', async () => {
  const x=await setup(); try { await login(x); x.db.failRealtime(); assert.match(x.d.getElementById('live').textContent,/unavailable/); } finally {x.close();}
});
