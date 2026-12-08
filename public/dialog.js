import {icon} from './art.js';
export const $=q=>document.querySelector(q);
export function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
export function button(title,symbol,fn,cls='secondary',only=false){
  const b=el('button',cls);b.type='button';b.title=title;b.setAttribute('aria-label',title);
  if(symbol)b.append(icon(symbol));if(!only)b.append(document.createTextNode(title));b.addEventListener('click',()=>run(fn));return b;
}
let toastTimer;
export function toast(msg){
  const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3900);
}
export async function run(fn){try{await fn();}catch(e){showError(e.message||'Action failed. Try again.');}}
export function showError(msg){
  if($('#dialog').open){const n=$('.dialog-error');if(n){n.textContent=msg;return;}}
  toast(msg);
}
export function close(){if($('#dialog').open)$('#dialog').close();}
export function dialog(title){
  const d=$('#dialog'),body=$('#dialog-body');body.replaceChildren();
  const head=el('div','dialog-head');const h=el('h2','',title);h.id='dlg-title';d.setAttribute('aria-labelledby',h.id);
  head.append(h,button('Close','close',close,'flat',true));body.append(head);
  const content=el('div'),err=el('div','dialog-error');err.setAttribute('role','alert');body.append(content,err);
  if(!d.open)d.showModal();return content;
}
export function field(parent,label,type='text',val=''){
  const lab=el('label','field',label);const n=type==='textarea'?el('textarea'):el('input');
  if(type!=='textarea')n.type=type;n.value=val;lab.append(n);parent.append(lab);return n;
}
export function form(title,label,initial,done,{multi=false,submit='Save',max=180}={}){
  const c=dialog(title),f=el('form');c.append(f);const n=field(f,label,multi?'textarea':'text',initial);n.maxLength=max;n.required=true;
  const row=el('div','row'),b=el('button','primary',submit);b.type='submit';row.append(b,button('Cancel',null,close));f.append(row);
  f.onsubmit=e=>{e.preventDefault();if(!n.value.trim()){n.focus();return;}b.disabled=true;run(async()=>{try{await done(n.value.trim());close();}finally{b.disabled=false;}});};n.focus();if(!multi)n.select();return n;
}
export function actions(parent,arr){
  const list=el('div','action-list');
  for(const [label,symbol,fn,cls] of arr)list.append(button(label,symbol,fn,cls||''));parent.append(list);
}

