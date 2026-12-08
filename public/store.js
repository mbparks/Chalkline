import {isLayerKey, layerOf, layersOf, validateLayer, validateLayers, writableLayer} from './layers.js';
import {applyChanges,board,changesOf,newId,limit,validateItem} from './model.js';
let db;
const channel=globalThis.BroadcastChannel?new BroadcastChannel('chalkline-documents'):null;
export const events=new EventTarget();
function announce(id,snapshot){
  const event=new CustomEvent('change',{detail:id});event.snapshot=snapshot;events.dispatchEvent(event);
}
channel?.addEventListener('message',e=>announce(e.data));
export async function initStore(){
  db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('chalkline',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
function read(method,key){
  return new Promise((resolve,reject)=>{
    const store=db.transaction('boards').objectStore('boards');
    const r=key===undefined?store[method]():store[method](key);
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
export const list=()=>read('getAll');
export const get=id=>read('get',id);
function write(id,update){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('boards','readwrite'),s=tx.objectStore('boards'),r=s.get(id);
    let result,reason;
    r.onsuccess=()=>{try{result=update(r.result);if(result===null)s.delete(id);else if(result!==undefined)s.put(result);}catch(e){reason=e;tx.abort();}};
    tx.oncomplete=()=>{if(result!==undefined){channel?.postMessage(id);announce(id,result);}resolve(result);};
    tx.onabort=()=>reject(reason||tx.error||Error('Local save failed. Export a board backup and check available space.'));
  });
}
export const insert=b=>write(b.id,()=>b);
export const remove=id=>write(id,()=>null);
export function edit(id,changes,expected=null) {
  return write(id,b=>{
    if(!b)throw Error('Board was removed in another tab.');
    if(b.room?.role==='view')throw Error('Open an edit link to make changes.');
    if(expected){
      const current=new Map(changesOf(b).map(c=>[c.key,c.value]));
      if(expected.some(c=>JSON.stringify(current.get(c.key)??null)!==JSON.stringify(c.value)))throw Error('That object changed in another window. Select it again.');
    }
    const originals=new Map(b.items.map(item=>[item.id,item]));
    for(const {key,value} of changes){
      if(key==='title')continue;
      if(isLayerKey(key)){validateLayer(value);continue;}
      if(value!==null)validateItem(value);
      const old=originals.get(key);
      if((old&&!writableLayer(b,layerOf(old)))||(value&&!writableLayer(b,layerOf(value)))){
        throw Error('Show and unlock the layer before editing its objects.');
      }
    }
    applyChanges(b,changes);validateLayers(layersOf(b),b.items);if(b.items.length>limit)throw Error('This board has reached the 2,500 object limit.');
    b.modified=Date.now();if(b.room)b.pending.push({batch:newId(),changes});return b;
  });
}
export async function api(url,method='GET',body,token,extra={}){
  const headers={...extra};if(token)headers.Authorization='Bearer '+token;if(body)headers['Content-Type']='application/json';
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);
  try{
    const r=await fetch(url,{method,body:body?JSON.stringify(body):undefined,headers,cache:'no-store',signal:ctrl.signal});
    if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Sharing requires the Chalkline server.');
    const d=await r.json();if(!r.ok)throw Error(d.error||'Host request failed.');return d;
  }finally{clearTimeout(timer);}
}
export async function publish(b,key){
  const first=changesOf(b),room=await api('./api/rooms','POST',{changes:first},null,{'X-Create-Key':key||''});
  return write(b.id,live=>{
    if(!live)throw Error('The local board was removed.');
    if(live.room)return live;
    const before=new Map(first.map(c=>[c.key,c.value]));
    const after=new Map(changesOf(live).map(c=>[c.key,c.value]));
    const diff=[];for(const k of new Set([...before.keys(),...after.keys()]))if(JSON.stringify(before.get(k))!==JSON.stringify(after.get(k)))diff.push({key:k,value:after.get(k)??null});
    live.room={id:room.id,token:room.edit,viewToken:room.view,role:'edit',rev:room.rev};
    if(diff.length)live.pending.push({batch:newId(),changes:diff});return live;
  });
}
export const roomURL=r=>'./api/rooms/'+r.id;
export async function join(id,token){
  const known=(await list()).find(b=>b.room?.id===id&&b.room.token===token);
  if(known)return known;
  const remote=await api(roomURL({id}),'GET',null,token);
  const b=board();b.room={id,token,role:remote.role,rev:remote.rev};applyChanges(b,remote.changes);return insert(b);
}
export async function sync(id,onFocus){
  let b=await get(id);if(!b?.room)return;
  const r=b.room,url=roomURL(r);
  for(const p of b.pending.slice(0,8)){
    await api(url,'POST',p,r.token);
    await write(id,live=>{
      if(!live?.room||!live.pending.some(batch=>batch.batch===p.batch))return;
      live.pending=live.pending.filter(batch=>batch.batch!==p.batch);return live;
    });
  }
  b=await get(id);if(!b?.room)return;
  const result=await api(url+'?since='+b.room.rev,'GET',null,r.token);
  if(result.rev>b.room.rev){
    await write(id,live=>{
      if(!live?.room||live.room.rev>=result.rev)return;
      applyChanges(live,result.changes);for(const p of live.pending)applyChanges(live,p.changes);
      live.room.rev=result.rev;live.modified=Date.now();return live;
    });
  }
  onFocus?.(result.focus);
}

