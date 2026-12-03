import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const wait=()=>new Promise(r=>setTimeout(r,50));
async function setup(rows=[],fail=false) {
  const html=readFileSync('index.html','utf8').replace(/<script type="module"[^>]*><\/script>/,'');
  const dom=new JSDOM(html,{url:'https://example.test/index.html',runScripts:'dangerously'}), w=dom.window;
  let calls=0;w.PROJECT_URL='https://project.example';w.client={rpc(name){assert.equal(name,'public_collection');calls++;return {order(){return this},async range(a,b){return fail?{data:null,error:{message:'network'}}:{data:rows.slice(a,b+1),error:null}}}}};
  w.eval(readFileSync('public-catalogue.mjs','utf8').replace(/^import .*;\n/gm,''));await wait();
  return {w,d:w.document,calls:()=>calls,close:()=>w.close()};
}
test('empty collection never shows invented or private objects',async()=>{const x=await setup();try{assert.match(x.d.querySelector('#state').textContent,/waiting to be shared/i);assert.equal(x.d.querySelectorAll('.card').length,0);assert.ok(x.d.querySelector('a[href="login.html"]'));}finally{x.close()}});
test('only public endpoint fields render safely and general-location filter works',async()=>{const x=await setup([{public_id:'a',public_name:'<img src=x onerror=alert(1)>',public_description:'Public description',public_location:'In storage',location:'PRIVATE ROOM 42',detail:'SECRET'},{public_id:'b',public_name:'A vase',public_description:'On view',public_location:'In museum for viewing'}]);try{assert.equal(x.d.querySelectorAll('.card').length,2);assert.equal(x.d.querySelector('.card h3').textContent,'<img src=x onerror=alert(1)>');assert.equal(x.d.querySelector('.card img'),null);assert.doesNotMatch(x.d.body.textContent,/PRIVATE ROOM 42|SECRET/);x.d.querySelector('#location').value='In storage';x.d.querySelector('#location').dispatchEvent(new x.w.Event('change'));assert.equal(x.d.querySelectorAll('.card').length,1);x.d.querySelector('#search').value='vase';x.d.querySelector('#search').dispatchEvent(new x.w.Event('input'));assert.match(x.d.querySelector('#state').textContent,/No objects match/);}finally{x.close()}});
test('network errors do not claim an empty collection',async()=>{const x=await setup([],true);try{assert.match(x.d.querySelector('#state').textContent,/couldn’t load/i);assert.equal(x.d.querySelector('#objects').hidden,true);assert.ok(x.d.querySelector('#state button'));}finally{x.close()}});
