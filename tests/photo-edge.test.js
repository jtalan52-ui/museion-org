const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('supabase/functions/public-object-photo/index.ts','utf8');
function setup(path='holder/private.jpg',type='image/jpeg'){
 let handler;const calls=[],env={SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'server-secret'};
 const fetch=async(url,options)=>{calls.push({url,options});if(url.endsWith('/public_photo_path'))return new Response(JSON.stringify(path),{status:200});if(url.includes('/storage/v1/object/authenticated/'))return new Response('photo-bytes',{status:200,headers:{'Content-Type':type}});throw new Error('Unexpected request');};
 vm.runInNewContext(source,{Deno:{env:{get:k=>env[k]},serve:fn=>handler=fn},fetch,Response,URL,JSON,encodeURIComponent});return {handler,calls};
}
const id='4bd7b700-5623-45e4-9d17-9a589a1a395b';
test('public photo returns bytes only after service-side publication check',async()=>{const x=setup();const r=await x.handler(new Request(`https://edge.example/?item=${id}`));assert.equal(r.status,200);assert.equal(await r.text(),'photo-bytes');assert.equal(r.headers.get('cache-control'),'no-store');assert.ok(x.calls[0].url.endsWith('/public_photo_path'));assert.equal(JSON.parse(x.calls[0].options.body).p_public_id,id);assert.ok(![...r.headers].some(([k,v])=>v.includes('server-secret')));});
test('unshared and invalid photos are not served',async()=>{const x=setup(null);let r=await x.handler(new Request(`https://edge.example/?item=${id}`));assert.equal(r.status,404);assert.equal(x.calls.length,1);r=await x.handler(new Request('https://edge.example/?item=../../private'));assert.equal(r.status,404);assert.equal(x.calls.length,1);});
test('photo endpoint rejects unsafe media types',async()=>{const x=setup('holder/private.jpg','image/svg+xml');const r=await x.handler(new Request(`https://edge.example/?item=${id}`));assert.equal(r.status,404);});
