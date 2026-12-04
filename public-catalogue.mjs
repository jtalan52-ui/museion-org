import { client, PROJECT_URL } from './public-supabase-client.mjs';

const $ = id => document.getElementById(id);
const grid = $('objects'), state = $('state'), search = $('search'), locationFilter = $('location');
if (document.documentElement.dataset.embedded === 'true') document.querySelector('.brand').setAttribute('href','#collection');
let objects = [], loading = false, firstLoad = true;
const icon = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 9h16M19 9c0 6-1 8-4 12-3 4-5 8-5 12 0 5 4 7 14 7s14-2 14-7c0-4-2-8-5-12-3-4-4-6-4-12M12 31c6 2 18 2 24 0"/></svg>';
function showState(title, description, retry = false) {
  state.replaceChildren(); const strong=document.createElement('strong'); strong.textContent=title;
  const p=document.createElement('p'); p.textContent=description; state.append(strong,p);
  if(retry){const b=document.createElement('button');b.type='button';b.textContent='Try again';b.addEventListener('click',load);state.append(b);}
  state.hidden=false;grid.hidden=true;
}
function render() {
  const term=search.value.trim().toLocaleLowerCase(), where=locationFilter.value;
  const filtered=objects.filter(o=>(!where||o.public_location===where)&&[o.public_name,o.public_description].some(v=>(v||'').toLocaleLowerCase().includes(term)));
  $('summary').textContent=`${objects.length} ${objects.length===1?'object':'objects'} shared`;
  $('results').textContent=`Showing ${filtered.length} of ${objects.length} public ${objects.length===1?'object':'objects'}`;
  if(!filtered.length){showState(objects.length?'No objects match your search':'The collection is waiting to be shared',objects.length?'Try another search or location.':'Objects will appear here when their assigned holders choose to share them.');return;}
  grid.replaceChildren();
  for(const object of filtered){
    const article=document.createElement('article');article.className='card';
    const visual=document.createElement('div');visual.className='visual';visual.setAttribute('aria-hidden','true');visual.innerHTML=icon;
    if(object.photo_available&&/^[0-9a-f-]{36}$/i.test(object.public_id)){const img=document.createElement('img');img.src=`${PROJECT_URL}/functions/v1/public-object-photo?item=${encodeURIComponent(object.public_id)}`;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();visual.append(img);}
    const body=document.createElement('div');body.className='card-body';
    const label=document.createElement('div');label.className='card-label';label.textContent='Collection object';
    const name=document.createElement('h3');name.textContent=object.public_name;
    body.append(label,name);
    if(object.public_description){const description=document.createElement('p');description.textContent=object.public_description;body.append(description);}
    const badge=document.createElement('span');badge.className='location';badge.textContent=object.public_location;body.append(badge);article.append(visual,body);grid.append(article);
  }
  state.hidden=true;grid.hidden=false;
}
async function load(){
  if(loading)return;loading=true;
  try{
    const all=[],size=500;
    for(let offset=0;;offset+=size){const {data,error}=await client.rpc('public_collection').order('public_name').order('public_id').range(offset,offset+size-1);if(error)throw error;all.push(...data);if(data.length<size)break;}
    objects=all;firstLoad=false;render();
  }catch(error){objects=[];$('summary').textContent='Collection unavailable';$('results').textContent='';showState('We couldn’t load the collection','Please check your connection and try again.',true);}
  finally{loading=false;}
}
search.addEventListener('input',()=>{if(!firstLoad&&objects.length)render();});
locationFilter.addEventListener('change',()=>{if(!firstLoad&&objects.length)render();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
setInterval(()=>{if(!document.hidden)load();},15000);
load();
