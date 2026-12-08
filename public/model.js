import {validatePaint,fillPaint,inkOpacity} from './paint.js';
import {wireBridges} from './crossings.js';
import {filteredChart} from './analytics.js';
import {knownAnchor,symbolDrawing,validateSymbol} from './symbols.js';
import {connectorStyles,styledConnector} from './connectors.js';
import {compareLayers, isLayerKey, layerKey, layersOf, validLayerId, validateLayers, visibleItems} from './layers.js';
import {scene} from './diagram.js';
import {svg,lampArt} from './art.js';
export const ink='#243a31', paper='#ffffff', peach='#f8bfa5', butter='#f3d778', mint='#b7d6bf', lilac='#cbbde0';
export const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');
export const kinds=['stroke','marker','arrow','text','note','rect','ellipse','image','lamp','symbol'];
export const limit=2500;
const num=(v,min=-1e7,max=1e7)=>Number.isFinite(v)&&v>=min&&v<=max;
export function validateItem(o) {
  if(!o || !/^[\w-]{1,80}$/.test(o.id)||o.id==='title'||!kinds.includes(o.kind)||!num(o.x)||!num(o.y)||!num(o.w,.01)||!num(o.h,.01)||!num(o.z,0,1e15)||!/^#[0-9a-f]{6}$/i.test(o.color)||!num(o.weight??3,.1,160)) throw Error('Invalid board object.');
  if(['stroke','marker','arrow'].includes(o.kind)&&(!Array.isArray(o.points)||!o.points.length||o.points.length>8192||!o.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>num(v,0,1))))) throw Error('Invalid stroke.');
  if(['text','note'].includes(o.kind)&&(typeof o.text!=='string'||o.text.length>8192)) throw Error('Invalid text.');
  if(o.kind==='image'&&(typeof o.src!=='string'||o.src.length>5e6||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(o.src))) throw Error('Invalid image.');
  validatePaint(o);
  if(o.kind==='symbol')validateSymbol(o);
  if(o.connector!==undefined&&(o.kind!=='arrow'||!Object.hasOwn(connectorStyles,o.connector)))throw Error('Invalid connector style.');
  if(o.deviceId!==undefined&&(o.kind!=='symbol'||typeof o.deviceId!=='string'||!/^[-\w]{1,80}$/.test(o.deviceId)))throw Error('Invalid linked device.');
  if(o.lineJumps!==undefined&&(o.kind!=='arrow'||typeof o.lineJumps!=='boolean'))throw Error('Invalid wire crossing style.');
  if(o.measurement!==undefined&&(o.kind!=='arrow'||!o.measurement||!num(o.measurement.scale,1e-12,1e12)||typeof o.measurement.unit!=='string'||o.measurement.unit.length>20))throw Error('Invalid dimension scale.');
  if(o.edgeLabels!==undefined&&(o.kind!=='arrow'||!Array.isArray(o.edgeLabels)||o.edgeLabels.length!==3||o.edgeLabels.some(v=>typeof v!=='string'||v.length>120)))throw Error('Invalid connector labels.');
  if(o.layerId!==undefined&&!validLayerId(o.layerId))throw Error('Invalid object layer.');
  if(o.locked!==undefined&&typeof o.locked!=='boolean')throw Error('Invalid object lock.');
  if(o.group!==undefined&&(typeof o.group!=='string'||!/^[-\w]{1,80}$/.test(o.group)))throw Error('Invalid group.');
  if(o.anchors!==undefined){
    const a=o.anchors;
    if(o.kind!=='arrow'||!a||typeof a!=='object'||Array.isArray(a)||!Object.keys(a).length||Object.entries(a).some(([end,link])=>!['start','end'].includes(end)||typeof link?.id!=='string'||!/^[-\w]{1,80}$/.test(link.id)||[o.id,'title'].includes(link.id)||!knownAnchor(link.side)))throw Error('Invalid arrow attachment.');
  }
  return o;
}
export function validateFile(data) {
  if(data?.format!=='chalkline'||![1,2,3,4,5,6].includes(data.schema)) throw Error('Choose a Chalkline JSON board (schema 1 through 6).');
  if(typeof data.title!=='string'||!data.title.trim()||data.title.length>180||!Array.isArray(data.items)||data.items.length>limit) throw Error('Invalid board title or object count.');
  const ids=new Set();for(const o of data.items){validateItem(o);if(ids.has(o.id))throw Error('Repeated object ID.');ids.add(o.id);}
  if(data.schema>=2)validateLayers(data.layers,data.items);
  else validateLayers(layersOf({}),data.items);
  return data;
}
export function obj(kind,x,y,w,h,props={}) {return {id:newId(),kind,x,y,w,h,z:Date.now(),color:ink,weight:3,...props};}
export function board(title='Untitled board',items=[],layers=layersOf({})) {return {id:newId(), title,items,layers:[...layers], modified:Date.now(),room:null,pending:[]};}
export function changesOf(b){return [{key:'title',value:b.title},...layersOf(b).map(value=>({key:layerKey(value.id),value})),...b.items.map(value=>({key:value.id,value}))];}
export function applyChanges(b,changes) {
  const layers=new Map(layersOf(b).map(layer=>[layer.id,layer]));
  const m=new Map(b.items.map(o=>[o.id,o]));
  for(const {key,value} of changes){
    if(key==='title') b.title=value;
    else if(isLayerKey(key))layers.set(value.id,value);
    else if(value===null) m.delete(key);
    else m.set(key,value);
  }
  b.layers=[...layers.values()].sort(compareLayers);
  b.items=[...m.values()].sort((a,c)=>a.z-c.z||a.id.localeCompare(c.id));
}
export function bounds(items) {
  if(!items.length) return {x:-300,y:-200,w:600,h:400};
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const o of items){const p=(o.weight??3)/2+3;x=Math.min(x,o.x-p);y=Math.min(y,o.y-p);r=Math.max(r,o.x+o.w+p);b=Math.max(b,o.y+o.h+p);}
  return {x,y,w:Math.max(1,r-x),h:Math.max(1,b-y)};
}
const ctx=document.createElement('canvas').getContext('2d');
function lines(text,width,size) {
  ctx.font='500 '+size+'px Arial';
  const out=[];
  for(const para of text.split('\n')){
    let line='';
    for(const word of para.split(/\s+/)){
      const candidate=line?line+' '+word:word;
      if(line && ctx.measureText(candidate).width>width){out.push(line);line='';}
      if(ctx.measureText(word).width>width){
        for(const ch of word){if(line&&ctx.measureText(line+ch).width>width){out.push(line);line='';}line+=ch;}
      } else line=line?line+' '+word:word;
    }
    out.push(line);
  }
  return out;
}
function textBlock(parent,o,note) {
  const pad=note?Math.min(o.w*.08,o.h*.12):1;
  const width=Math.max(1,o.w-pad*2),height=Math.max(1,o.h-pad*2);
  let size=Math.max(1,Math.min(note?19:32,height*.87)), rows=lines(o.text,width,size);
  for(let i=0;i<12 && rows.length*size*1.22>height;i++){size*=.76;rows=lines(o.text,width,size);}
  const text=svg('text',{x:pad,y:pad+size,'font-size':size,fill:note?'#25382e':o.color,'font-family':'Arial, sans-serif','font-weight':note?500:600});
  rows.forEach((line,i)=>{const span=svg('tspan',{x:pad,dy:i?size*1.22:0});span.textContent=line;text.append(span);});parent.append(text);
}
export function itemNode(o) {
  const g=svg('g',{transform:'translate('+o.x+' '+o.y+')','data-item':o.id});
  const add=(tag,attrs)=>g.append(svg(tag,attrs));
  if(o.kind==='symbol')g.append(symbolDrawing(o));
  else if(o.kind==='arrow')g.append(styledConnector(o));
  else if(o.kind==='note'){
    if(o.fillColor!=='none')add('rect',{x:1.6,y:3,width:o.w,height:o.h,rx:2,fill:'#22332c',opacity:.12*(o.fillOpacity??1)});
    add('rect',{width:o.w,height:o.h,rx:2,...fillPaint(o,o.color),stroke:o.outlineColor||'none','stroke-width':o.weight??3});textBlock(g,o,true);
  } else if(o.kind==='text'){textBlock(g,o,false);}
  else if(o.kind==='image'){add('image',{width:o.w,height:o.h,href:o.src,preserveAspectRatio:'none'});}
  else if(o.kind==='lamp'){const l=lampArt();l.setAttribute('width',o.w);l.setAttribute('height',o.h);l.prepend(svg('rect',{width:400,height:240,fill:'#1d4034'}));g.append(l);}
  else if(o.kind==='rect'||o.kind==='ellipse'){
    const attrs={...fillPaint(o),stroke:o.color,'stroke-opacity':inkOpacity(o),'stroke-width':o.weight??3};
    if(o.kind==='rect') add('rect',{x:0,y:0,width:o.w,height:o.h,rx:3,...attrs});
    else add('ellipse',{cx:o.w/2,cy:o.h/2,rx:o.w/2,ry:o.h/2,...attrs});
  } else {
    const pts=o.points.map(([x,y])=>[x*o.w,y*o.h]);
    let d='M'+pts.map(p=>p.join(',')).join(' L');
    if(pts.length===1)d+=' l.01,.01';
    if(o.kind==='arrow'){
      const a=pts[0],b=pts.at(-1),angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      const n=Math.min(20,Math.max(4,Math.hypot(b[0]-a[0],b[1]-a[1])*.35));
      d+=' M'+(b[0]-n*Math.cos(angle-.48))+','+(b[1]-n*Math.sin(angle-.48))+' L'+b.join(',')+' L'+(b[0]-n*Math.cos(angle+.48))+','+(b[1]-n*Math.sin(angle+.48));
    }
    add('path',{d,fill:'none',stroke:o.color,'stroke-width':o.weight,'stroke-linejoin':'round','stroke-linecap':'round','stroke-opacity':inkOpacity(o)});
  }
  return g;
}
export function boardPicture(board,margin=30) {
  const resolvedBoard={...board,items:scene(board.items)};
  return picture(visibleItems(resolvedBoard),margin);
}
export function picture(items,margin=30) {
  items=wireBridges(scene(items));items=items.map(o=>filteredChart(o,items));const b=bounds(items);const root=svg('svg',{xmlns:'http://www.w3.org/2000/svg',viewBox:[b.x-margin,b.y-margin,b.w+margin*2,b.h+margin*2].join(' '),'aria-hidden':'true'});
  items.forEach(o=>root.append(itemNode(o)));return root;
}
export function fromPoints(kind,pts,color,weight){
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(.01,Math.max(...xs)-x),h=Math.max(.01,Math.max(...ys)-y);
  return obj(kind,x,y,w,h,{color,weight,points:pts.map(p=>[(p.x-x)/w,(p.y-y)/h])});
}
export const templates=[
  ['brain','Brainstorm','Gather and group ideas.'],
  ['plan','Project plan','Move work through three stages.'],
  ['story','Storyboard','Sequence a story in panels.']
];
export function template(key) {
  const items=[];const add=(kind,x,y,w,h,p)=>items.push(obj(kind,x,y,w,h,{...p,z:items.length+1}));
  const txt=(x,y,w,h,text,color=ink)=>add('text',x,y,w,h,{text,color});
  const note=(x,y,text,color)=>add('note',x,y,142,95,{text,color});
  if(key==='lamp'){
    txt(0,0,590,48,'Workbench lamp');txt(0,52,590,31,'Prototype review  /  Mechanical concept','#4a6657');
    add('lamp',0,98,540,324,{});note(565,95,'Try a wider base for stability.',butter);note(565,208,'Route the cable inside the lower arm.',peach);note(565,321,'Test shade travel at the bench.',mint);
  }else if(key==='brain'){
    ['Ideas','Questions','Experiments'].forEach((s,i)=>{txt(i*210,0,190,42,s);});
    note(0,65,'What could we try?',butter);note(210,65,'What do we need to learn?',lilac);note(420,65,'What can we test first?',mint);
  }else if(key==='plan'){
    ['To do','In progress','Done'].forEach((s,i)=>{add('rect',i*210,0,190,255,{color:'#8ba399',weight:2});txt(i*210+12,11,160,32,s);});
    note(16,65,'Define the next milestone',peach);note(226,65,'Build a first prototype',butter);
  }else if(key==='story'){
    ['Opening','Turning point','Resolution'].forEach((s,i)=>{add('rect',i*220,0,202,130,{color:'#466452',weight:3});txt(i*220,145,200,34,s);});
  }
  return board(key==='lamp'?'Workbench lamp':templates.find(t=>t[0]===key)?.[1]||'Untitled board',items);
}

