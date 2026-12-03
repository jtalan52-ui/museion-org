const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'); const vm=require('node:vm');
const source=fs.readFileSync('supabase/functions/username-login/index.ts','utf8');
function setup({email='private@example.com', passwordOK=true, allow=true}={}) {
  let handler; const calls=[]; const environment={SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'server-secret',SUPABASE_ANON_KEY:'public-key'};
  const fetch=async(url,options)=>{calls.push({url,options}); if(url.endsWith('/allow_username_login'))return new Response(JSON.stringify(allow),{status:200}); if(url.endsWith('/resolve_login_username'))return new Response(JSON.stringify(email),{status:200}); if(url.includes('/auth/v1/token')) return passwordOK ? new Response(JSON.stringify({access_token:'access',refresh_token:'refresh',user:{email}}),{status:200}) : new Response('{}',{status:400}); throw new Error('unexpected URL');};
  vm.runInNewContext(source,{Deno:{env:{get:k=>environment[k]},serve:fn=>handler=fn},fetch,Response,JSON,Number,TextEncoder}); return {handler,calls};
}
function post(username,password){return new Request('https://edge.example',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});}
test('successful username login returns tokens, not resolved email or server key',async()=>{const {handler,calls}=setup(); const response=await handler(post(' Alice ','secret')); assert.equal(response.status,200); const result=await response.json();assert.deepEqual(result,{access_token:'access',refresh_token:'refresh'});assert.equal(JSON.parse(calls[1].options.body).login_username,'alice'); assert.equal(JSON.parse(calls[2].options.body).email,'private@example.com');});
test('bad passwords and unknown usernames return the same generic failure',async()=>{const bad=setup({passwordOK:false});const missing=setup({email:null,passwordOK:false});const a=await bad.handler(post('alice','bad')),b=await missing.handler(post('unknown','bad'));assert.equal(a.status,401);assert.equal(b.status,401);assert.deepEqual(await a.json(),await b.json());assert.equal(JSON.parse(missing.calls[2].options.body).email,'unknown-user@invalid.example');});
test('throttled requests do not reach authentication and secret is never exposed',async()=>{const {handler,calls}=setup({allow:false});const r=await handler(post('alice','bad'));assert.equal(r.status,429);assert.equal(calls.length,1);assert.ok(!(await r.text()).includes('server-secret'));});
