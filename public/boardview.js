import {brushKind,withPaint} from './paint.js';
import {InkStroke} from './ink.js';
import {wireBridges} from './crossings.js';
import {filteredChart} from './analytics.js';
import {vertices,routeGeometry,nearestSegment,intersectsBox,splitRoute,dimensionLine,atFraction} from './routes.js';
import {symbolPorts,definition} from './symbols.js';
import {layerOf, layersOf, visibleItems} from './layers.js';
import {svg} from './art.js';
import {anchorPoint,groupMembers,indexItems,nearestAnchor,resolved,selectionBox} from './diagram.js';
import {recognize} from './recognition.js';
import {bounds,fromPoints,itemNode,obj,newId} from './model.js';
const stage=document.querySelector('#stage'),world=document.querySelector('#world'),layer=document.querySelector('#objects'),overlay=document.querySelector('#overlays');
const inkLayer=svg('g',{id:'ink-feedback','pointer-events':'none','aria-hidden':'true'});
world.insertBefore(inkLayer,overlay);
const savingInk=new Map();
const portHints=svg('g',{'pointer-events':'none','aria-hidden':'true'});
world.insertBefore(portHints,overlay);
const wirePreview=svg('g',{id:'wire-preview','pointer-events':'none','aria-hidden':'true'});
world.insertBefore(wirePreview,overlay);
let pendingWire=null,wireCursor=null;
let removingBends=false;
const surface=document.querySelector('#surface'),zoomLabel=document.querySelector('#zoom-val');
let cam={x:0,y:0,k:1},data,selected=new Set(),tool='stroke',gesture=null,active=new Map(),pinch=null,space=false,readOnly=false;
let penOnly=false,lastPen=-Infinity;
export function setPenOnly(on){penOnly=on;}
let smart=false;
export function smartShapes(on){smart=on;}
let brush={color:'#243a31',weight:3},shapeStyles={},callbacks={},presentation=false;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const screen=e=>{const r=stage.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
const worldAt=p=>({x:(p.x-cam.x)/cam.k,y:(p.y-cam.y)/cam.k});
export const center=()=>worldAt({x:stage.clientWidth/2,y:stage.clientHeight/2});
let multiple=false,byId=new Map(),visible=[],editableItems=[],editableIds=new Set();
export const selection=()=>editableItems.filter(o=>selected.has(o.id));
export const currentSelection=()=>selected.size===1?byId.get(selected.values().next().value):undefined;
export const multipleMode=()=>multiple;
export function toggleMultiple(){multiple=!multiple;callbacks.select?.(currentSelection());}
export const visibleObject=o=>resolved(o,byId);
export function selectMany(ids){clearPaintPreview();selected=new Set(ids.filter(id=>editableIds.has(id)));decorate();callbacks.select?.(currentSelection());}
function selectTarget(id,add){
  const ids=groupMembers(editableItems,id).map(o=>o.id);
  if(!add){selectMany(ids);return;}
  const next=new Set(selected),remove=ids.every(key=>next.has(key));
  ids.forEach(key=>remove?next.delete(key):next.add(key));selectMany([...next]);
}

export function configure(cb){callbacks=cb;}
export function setStyle(style,shapes){brush=style;shapeStyles=shapes;}
export function setBoard(b,reset=false){
  if(reset){cancelWire();if(gesture?.type==='bend')cancel();gesture?.ink?.discard();savingInk.clear();inkLayer.replaceChildren();selected.clear();multiple=false;gesture=null;active.clear();pinch=null;space=false;}
  preview=null;data=b;readOnly=b.room?.role==='view';
  byId=indexItems(b.items);
  const visibleRaw=visibleItems(b);
  const unlocked=new Set(layersOf(b).filter(layer=>!layer.locked).map(layer=>layer.id));
  editableItems=visibleRaw.filter(item=>unlocked.has(layerOf(item)));
  editableIds=new Set(editableItems.map(item=>item.id));
  visible=wireBridges(visibleRaw.map(item=>{
    const shown=filteredChart(visibleObject(item),visibleRaw);
    return unlocked.has(layerOf(item))?shown:{...shown,locked:true};
  }));
  const source=pendingWire||gesture?.source;
  if(source&&(readOnly||!callbacks.canDraw()||source.anchor&&!visible.some(o=>o.id===source.anchor.id&&anchorPoint(o,source.anchor.side))))cancelWire();
  const drawing=gesture&&['stroke','marker','place','rect','ellipse','arrow','wire'].includes(gesture.type);
  if(gesture?.type==='bend'&&(readOnly||byId.get(gesture.o.id)?.locked))cancel();
  if(gesture?.items?.some(item=>!editableIds.has(item.id)) ||
     (drawing && (readOnly||!callbacks.canDraw()||gesture.ink&&gesture.layerId!==callbacks.drawingLayer())) ||
     (gesture?.type==='erase' && [...gesture.erased.keys()].some(id=>!editableIds.has(id))))cancel();
  for(const id of selected)if(!editableIds.has(id))selected.delete(id);
  const groups=new Set(editableItems.filter(o=>selected.has(o.id)&&o.group).map(o=>o.group));
  if(groups.size)for(const o of editableItems)if(groups.has(o.group))selected.add(o.id);
  portHints.replaceChildren();render();if(reset){fit();stage.focus({preventScroll:true});}
}
const nodeCache=new Map();
let preview=null;
export function previewPaint(patches){
  preview=patches;render();
}
export function clearPaintPreview(){
  if(preview){preview=null;render();}
}
function render(){
  const seen=new Set();let prev=null;
  for(const original of visible){
    const o=preview?.has(original.id)?withPaint(original,preview.get(original.id)):original;
    seen.add(o.id);
    const {group,locked,anchors,...paint}=o;
    const key=JSON.stringify(paint);let entry=nodeCache.get(o.id);
    if(!entry||entry.key!==key){
      const node=itemNode(o);
      if(entry?.node.parentNode)entry.node.replaceWith(node);
      entry={node,key};nodeCache.set(o.id,entry);
    }
    const next=prev?prev.nextSibling:layer.firstChild;
    if(next!==entry.node)layer.insertBefore(entry.node,next);
    prev=entry.node;
  }
  for(const [id,e] of nodeCache)if(!seen.has(id)){e.node.remove();nodeCache.delete(id);}
  for(const [id,node] of savingInk){
    if(byId.has(id)){node.remove();savingInk.delete(id);}
  }
  updateEmptyHint();
  decorate();drawWirePreview();
}
function updateEmptyHint(){
  document.querySelector('#empty-hint').hidden=!!data?.items.length||readOnly||presentation||!!gesture||!!pendingWire||savingInk.size>0;
}
function decorate(){
  overlay.replaceChildren();if(presentation||readOnly)return;
  if(tool==='bendpoint'&&!pendingWire){
    for(const o of visible){
      if(!bendable(o)||o.points.length<3)continue;
      for(const p of vertices(o).slice(1,-1))overlay.append(bendDot(p));
    }
    return;
  }
  if(!selected.size)return;
  const items=selection(),box=selectionBox(items.map(visibleObject)),pad=5/cam.k,size=12/cam.k;
  if(!box)return;
  const locked=items.some(o=>o.locked);
  const outline=(b,dashed)=>svg('rect',{x:b.x-pad,y:b.y-pad,width:b.w+pad*2,height:b.h+pad*2,fill:'none',stroke:locked?'#967248':'#218368','stroke-width':(dashed?1:1.6)/cam.k,'stroke-dasharray':dashed?'3 3':'none','pointer-events':'none'});
  if(items.length>1)items.forEach(o=>overlay.append(outline(visibleObject(o),true)));
  overlay.append(outline(box,false));
  if(!locked&&items.length===1&&items[0].kind==='arrow'){
    const pts=vertices(visibleObject(items[0]));
    pts.forEach((p,i)=>{
      overlay.append(svg('circle',{cx:p.x,cy:p.y,r:4.8/cam.k,fill:i&&i<pts.length-1?'#218368':'white',stroke:'#166952','stroke-width':1.5/cam.k}));
      if(i){const a=pts[i-1];overlay.append(svg('circle',{cx:(a.x+p.x)/2,cy:(a.y+p.y)/2,r:3.4/cam.k,fill:'white',stroke:'#218368','stroke-dasharray':'2 1','stroke-width':1.2/cam.k}));}
    });
    return;
  }
  if(!locked&&items.length===1&&!items[0].anchors)overlay.append(svg('rect',{x:box.x+box.w+pad-size/2,y:box.y+box.h+pad-size/2,width:size,height:size,fill:'#fff',stroke:'#218368','stroke-width':2/cam.k}));
}
function camera(){
  world.setAttribute('transform','translate('+cam.x+' '+cam.y+') scale('+cam.k+')');
  surface.style.backgroundSize=Math.max(7,20*cam.k)+'px '+Math.max(7,20*cam.k)+'px';
  surface.style.backgroundPosition=cam.x+'px '+cam.y+'px';
  zoomLabel.textContent=Math.round(cam.k*100)+'%';decorate();drawWirePreview();
}
export function zoom(factor,at={x:stage.clientWidth/2,y:stage.clientHeight/2}) {
  const p=worldAt(at);cam.k=clamp(cam.k*factor,.04,8);cam.x=at.x-p.x*cam.k;cam.y=at.y-p.y*cam.k;camera();
}
export function preserveCanvasPosition(previous){
  const now=stage.getBoundingClientRect(),dx=previous.left-now.left,dy=previous.top-now.top;
  cam.x+=dx;cam.y+=dy;
  if(wireCursor)wireCursor={x:wireCursor.x+dx,y:wireCursor.y+dy};
  camera();
}
export function frame(b,pad=40){
  const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
  cam.k=clamp(Math.min((w-2*pad)/b.w,(h-2*pad)/b.h),.04,8);
  cam.x=w/2-(b.x+b.w/2)*cam.k;cam.y=h/2-(b.y+b.h/2)*cam.k;camera();
}
export function fit(){
  if(!visible.length){cam={x:stage.clientWidth/2,y:stage.clientHeight/2,k:1};camera();return;}
  frame(bounds(visible),Math.min(78,stage.clientWidth*.13,stage.clientHeight*.18));
}
export function viewport(){const p=worldAt({x:0,y:0});return {...p,w:stage.clientWidth/cam.k,h:stage.clientHeight/cam.k};}
export function setTool(t){
  clearPaintPreview();if(t===tool&&t==='select')return;
  if(gesture?.type==='bend')cancel();
  if(t!==tool&&!(pendingWire&&(t==='wire'||t==='bendpoint')))cancelWire();
  portHints.replaceChildren();tool=t;removingBends=false;selected.clear();multiple=false;decorate();drawWirePreview();
  stage.style.cursor=t==='hand'?'grab':t==='select'?'default':'crosshair';
}
export function select(id){selectTarget(id,false);}
export function present(on){if(on){cancelWire();if(gesture?.type==='bend')cancel();}presentation=on;selected.clear();render();}
export function setSpace(on){space=on;}
function segmentDistance(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y;const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}
function hit(p,allowLocked=true){
  const found=visible.findLast(o=>{
    if(!editableIds.has(o.id)||!allowLocked&&o.locked)return false;
    const d=Math.max(9/cam.k,(o.weight??3)/2);
    if(o.kind==='arrow'){
      if(['dimension','horizontal','vertical'].includes(o.connector)){
        const [a,b]=dimensionLine(o);if(segmentDistance(p,a,b)<=d)return true;
      }
      if(o.edgeLabels?.some((label,i)=>{
        if(!label)return false;
        const a=atFraction(o,[.12,.5,.88][i]);
        return Math.abs(p.x-a.x)<=Math.min(430,3.6*label.length)&&Math.abs(p.y-a.y+10)<=8;
      }))return true;
    }
    if(p.x<o.x-d||p.x>o.x+o.w+d||p.y<o.y-d||p.y>o.y+o.h+d)return false;
    if(definition(o.symbolId)?.container)return Math.min(Math.abs(p.x-o.x),Math.abs(p.x-o.x-o.w),Math.abs(p.y-o.y-o.h))<=d||p.y<=o.y+o.h*.20;
    if(!o.points)return true;
    const pts=o.points.map(([x,y])=>({x:o.x+x*o.w,y:o.y+y*o.h}));
    return pts.some((a,i)=>segmentDistance(p,a,pts[i+1]||a)<=d);
  });
  return found&&byId.get(found.id);
}

function editRoute(o,points,anchors=o.anchors){
  const edited={...o,...routeGeometry(points)};
  if(anchors&&Object.keys(anchors).length)edited.anchors=anchors;else delete edited.anchors;
  return edited;
}
const bendable=o=>o.kind==='arrow'&&editableIds.has(o.id)&&!o.locked&&!['dimension','horizontal','vertical'].includes(o.connector);
function bendDot(p){
  return svg('circle',{cx:p.x,cy:p.y,r:4.5/cam.k,fill:removingBends?'#b45539':'#218368',stroke:'#fff','stroke-width':1.4/cam.k,'pointer-events':'none'});
}
export const removeBendMode=()=>removingBends;
export function toggleBendRemoval(){
  removingBends=!removingBends;portHints.replaceChildren();decorate();callbacks.select?.();
}
function findBend(p,r){
  let best,dist=Infinity;
  for(let j=visible.length-1;j>=0;j--){
    const o=visible[j];
    if(!bendable(o)||p.x<o.x-r||p.x>o.x+o.w+r||p.y<o.y-r||p.y>o.y+o.h+r)continue;
    const cut=nearestSegment(o,p);
    if(!cut||cut.d>r||cut.d>=dist)continue;
    const pts=vertices(o);
    const a=pts[cut.i],b=pts[cut.i+1];
    const d1=Math.hypot(p.x-a.x,p.y-a.y),d2=Math.hypot(p.x-b.x,p.y-b.y);
    const i=d1<=d2?cut.i:cut.i+1,onVertex=Math.min(d1,d2)<=r;
    dist=cut.d;
    if((onVertex&&(i===0||i===pts.length-1))||(!onVertex&&(removingBends||pts.length>=8192))){
      best=null;continue;
    }
    const point=onVertex?pts[i]:{x:cut.x,y:cut.y};
    best={o:byId.get(o.id),i:onVertex?i:cut.i+1,point,insert:!onVertex};
  }
  return best;
}
function routeHandle(o,p,r){
  const pts=vertices(visibleObject(o));
  let i=pts.findIndex(v=>Math.hypot(p.x-v.x,p.y-v.y)<=r);
  if(i>=0)return {pts,i};
  for(i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    if(Math.hypot(p.x-mid.x,p.y-mid.y)<=r){pts.splice(i,0,mid);return {pts,i,insert:true};}
  }
}
function bendDraft(g,p){
  const pts=g.pts.slice(),anchors={...g.o.anchors};pts[g.i]=p;
  if(g.i===0||g.i===pts.length-1){
    const key=g.i===0?'start':'end',link=nearestAnchor(visible,p,14/cam.k,['leader','balloon','dimension','vertical','horizontal'].includes(g.o.connector));
    if(link)anchors[key]=link;else delete anchors[key];
  }
  return editRoute(g.o,pts,anchors);
}
export function editBend(action){
  const o=currentSelection();if(!o||o.locked||o.kind!=='arrow')return;
  const pts=vertices(visibleObject(o));
  if(action==='remove'){if(pts.length<3)return;pts.splice(pts.length-2,1);}
  else{
    let best=1;
    for(let i=2;i<pts.length;i++)if(Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y)>Math.hypot(pts[best].x-pts[best-1].x,pts[best].y-pts[best-1].y))best=i;
    if(pts.length<2)return;
    const a=pts[best-1],b=pts[best];pts.splice(best,0,{x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  }
  callbacks.commit([{key:o.id,value:editRoute(o,pts)}],[{key:o.id,value:o}]);
}
function laneContents(items){
  const frames=items.filter(o=>definition(o.symbolId)?.container);
  if(!frames.length)return items;
  const ids=new Set(items.map(o=>o.id));
  for(const o of editableItems){
    if(o.locked)continue;
    const v=visibleObject(o);
    if(frames.some(b=>layerOf(o)===layerOf(b)&&v.x>=b.x&&v.y>=b.y&&v.x+v.w<=b.x+b.w&&v.y+v.h<=b.y+b.h))ids.add(o.id);
  }
  return editableItems.filter(o=>ids.has(o.id));
}
export const movingItems=()=>laneContents(selection());
function wireCandidates(exclude){
  return visible.filter(o=>o.id!==exclude&&o.kind==='arrow'&&o.connector==='wire'&&editableIds.has(o.id)&&!o.locked).map(o=>visibleObject(byId.get(o.id)));
}
function closestWire(p){
  let best;
  for(const wire of wireCandidates()){
    const cut=nearestSegment(wire,p);
    if(cut&&cut.d<=9/cam.k&&(!best||cut.d<best.cut.d))best={wire,cut};
  }
  return best;
}
export function wireNear(p){
  const hit=closestWire(p);
  return hit?byId.get(hit.wire.id):null;
}
function wireEndpoint(p){
  const anchor=nearestAnchor(visible,p,14/cam.k);
  if(anchor)return {point:anchorPoint(byId.get(anchor.id),anchor.side),anchor};
  const hit=closestWire(p);
  if(hit){
    const {x,y}=hit.cut;
    return {point:{x,y},onWire:true};
  }
  return {point:p};
}
function wireOrigin(source){
  return source.anchor?anchorPoint(byId.get(source.anchor.id),source.anchor.side):source.point;
}
function drawWirePreview(){
  wirePreview.replaceChildren();
  const source=gesture?.source||pendingWire;
  if(!source||!wireCursor)return;
  const a=wireOrigin(source),b=wireEndpoint(worldAt(wireCursor));
  const style={stroke:source.style.color,fill:'none','stroke-width':source.style.weight,'stroke-dasharray':(6/cam.k)+' '+(4/cam.k)};
  if(source.bends.length){
    wirePreview.append(svg('polyline',{...style,points:[a,...source.bends,b.point].map(p=>p.x+','+p.y).join(' ')}));
    for(const p of source.bends)wirePreview.append(bendDot(p));
  }else wirePreview.append(svg('line',{...style,x1:a.x,y1:a.y,x2:b.point.x,y2:b.point.y}));
  for(const p of b.anchor?[a,b.point]:[a])wirePreview.append(svg('circle',{cx:p.x,cy:p.y,r:5/cam.k,fill:'#fff',stroke:'#218368','stroke-width':2/cam.k}));
}
export const wirePending=()=>!!pendingWire;
export function cancelWire(){
  if(!pendingWire&&gesture?.type!=='wire')return false;
  pendingWire=null;wireCursor=null;
  if(gesture?.type==='wire')gesture=null;
  wirePreview.replaceChildren();
  decorate();
  if(data)updateEmptyHint();
  callbacks.wireState?.();
  return true;
}
function releaseWire(g,s){
  const a=wireOrigin(g.source),b=wireEndpoint(worldAt(s));
  const bends=g.source.bends,last=bends.at(-1)||a;
  const tap=Math.hypot(s.x-g.screen.x,s.y-g.screen.y)<=(g.pointer==='touch'?8:4);
  const repeated=Math.hypot(last.x-b.point.x,last.y-b.point.y)<1/cam.k;
  const finishOnLast=repeated&&bends.length>0&&tool==='wire';
  const corner=pendingWire&&tool==='bendpoint'&&!b.anchor&&!b.onWire;
  if((!pendingWire&&tap)||(repeated&&!finishOnLast)||corner){
    if(corner&&!repeated){
      if(bends.length<8190)bends.push(b.point);
      else callbacks.hint('This wire has reached its bendpoint limit. Choose the endpoint to finish.');
    }
    pendingWire=g.source;wireCursor=s;gesture=null;
    drawWirePreview();callbacks.wireState?.();return;
  }
  const interior=finishOnLast?bends.slice(0,-1):bends;
  const draft=fromPoints('arrow',[a,...interior,b.point],g.source.style.color,g.source.style.weight);
  draft.connector='wire';
  const anchors={};
  if(g.source.anchor)anchors.start=g.source.anchor;
  if(b.anchor)anchors.end=b.anchor;
  if(Object.keys(anchors).length)draft.anchors=anchors;
  cancelWire();
  finishWire(draft);
}
function joinAt(wire,cut,junction){
  const pts=vertices(wire);
  for(const [key,i] of [['start',0],['end',pts.length-1]]){
    if(Math.hypot(pts[i].x-cut.x,pts[i].y-cut.y)<.001&&!wire.anchors?.[key])
      return [{...wire,anchors:{...wire.anchors,[key]:{id:junction.id,side:'pin-center'}}}];
  }
  return splitRoute(wire,cut,junction,newId);
}
export function placeJunction(item){
  const p={x:item.x+item.w/2,y:item.y+item.h/2},changed=[],before=[];
  const hits=wireCandidates().map(o=>[o,nearestSegment(o,p)]).filter(([,cut])=>cut&&cut.d<=9/cam.k).sort((a,b)=>a[1].d-b[1].d);
  if(!hits.length)return callbacks.addConnected(item,[],[]);
  const point=hits[0][1];item={...item,x:point.x-item.w/2,y:point.y-item.h/2};
  for(const [o] of hits){
    const cut=nearestSegment(o,point);if(cut.d>2/cam.k)continue;
    changed.push(...joinAt(o,cut,item));before.push(byId.get(o.id));
  }
  return callbacks.addConnected(item,changed,before);
}
function finishWire(draft,previous=null,keys=['start','end']){
  const changes=new Map(),before=new Map(),anchors={...draft.anchors};
  let candidates=wireCandidates(draft.id);
  const ends=vertices(draft);
  for(const [key,p] of [['start',ends[0]],['end',ends.at(-1)]]){
    if(!keys.includes(key)||anchors[key])continue;
    const matches=candidates.map(o=>({o,cut:nearestSegment(o,p)})).filter(m=>m.cut&&m.cut.d<=9/cam.k).sort((a,b)=>a.cut.d-b.cut.d);
    if(!matches.length)continue;
    const {o,cut}=matches[0],j=obj('symbol',cut.x-4,cut.y-4,8,8,{symbolId:'junction',labels:[],color:o.color,layerId:layerOf(o)});
    const segments=joinAt(o,cut,j);
    if(byId.has(o.id))before.set(o.id,byId.get(o.id));
    [j,...segments].forEach(v=>changes.set(v.id,v));
    candidates=candidates.filter(v=>v.id!==o.id).concat(segments);
    anchors[key]={id:j.id,side:'pin-center'};
  }
  if(!changes.size){
    if(previous)callbacks.commit([{key:draft.id,value:draft}],[{key:previous.id,value:previous}]);
    else callbacks.add(draft);return;
  }
  callbacks.addConnected({...draft,anchors},[...changes.values()],[...before.values()],previous);
}
function makeDraft(g,p){
  if(g.type==='drag')return {...g.o,x:g.o.x+p.x-g.start.x,y:g.o.y+p.y-g.start.y};
  if(g.type==='resize')return {...g.o,w:Math.max(4,g.o.w+p.x-g.start.x),h:Math.max(4,g.o.h+p.y-g.start.y)};
  if(g.type==='arrow'){
    const arrow=fromPoints('arrow',[g.start,p],g.style.color,g.style.weight);
    const end=nearestAnchor(visible,p,14/cam.k),anchors={};
    if(g.anchor)anchors.start=g.anchor;
    if(end&&(end.id!==g.anchor?.id||end.side!==g.anchor?.side))anchors.end=end;
    if(Object.keys(anchors).length){arrow.anchors=anchors;return visibleObject(arrow);}
    return arrow;
  }
  return obj(g.type,Math.min(g.start.x,p.x),Math.min(g.start.y,p.y),Math.max(1,Math.abs(p.x-g.start.x)),Math.max(1,Math.abs(p.y-g.start.y)),g.style);
}
function cancel(){
  gesture?.ink?.discard();
  for(const id of gesture?.hidden||[])nodeCache.get(id)?.node.removeAttribute('visibility');
  if(gesture?.erased)for(const id of gesture.erased.keys())nodeCache.get(id)?.node.removeAttribute("visibility");
  gesture=null;if(data)render();
}
function touchPair(){const [a,b]=[...active.values()];return {mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};}
stage.addEventListener('pointerdown',e=>{
  const pen=e.pointerType==='pen', touch=e.pointerType==='touch';
  const hardwareEraser=pen&&(e.button===5||(e.buttons&32)!==0);
  if(!data||(e.button>1&&!hardwareEraser))return;
  if(touch&&(gesture?.pointer==='pen'||performance.now()-lastPen<320||Math.max(e.width,e.height)>52))return;
  if(pen){
    lastPen=performance.now();
    if(active.size){
      if(gesture?.ink&&gesture.pointer==='pen'&&gesture.ink.points.length>1)finishInk(gesture);
      else cancel();
      active.clear();pinch=null;
    }
  }
  if(active.size>=2)return;
  e.preventDefault();stage.focus({preventScroll:true});
  try{stage.setPointerCapture(e.pointerId);}catch(err){if(err.name!=='NotFoundError')throw err;}
  const s=screen(e),p=worldAt(s);active.set(e.pointerId,s);
  if(active.size===2){cancelWire();cancel();const pair=touchPair();pinch={...pair,start:worldAt(pair.mid),k:cam.k};return;}
  const base={pid:e.pointerId,pointer:e.pointerType,start:p,screen:s};
  if(space||presentation||readOnly||(tool==='hand'&&!hardwareEraser)||e.button===1||(penOnly&&touch)){
    gesture={...base,type:'pan',cam:{...cam}};return;
  }
  if(hardwareEraser||tool==='erase'){
    cancelWire();
    gesture={...base,type:'erase',erased:new Map(),last:p};eraseAt(gesture,p);return;
  }
  if(tool==='bendpoint'&&!pendingWire){
    const target=findBend(p,(touch?13:8)/cam.k);
    if(!target)return;
    const pts=vertices(visibleObject(target.o));
    if(target.insert)pts.splice(target.i,0,target.point);
    portHints.replaceChildren();
    gesture={...base,...target,pts,type:'bend',items:[target.o],direct:true};
    return;
  }
  if(tool==='select'){
    const add=e.shiftKey||e.metaKey||e.ctrlKey||multiple,o=currentSelection();
    if(!add&&o?.kind==='arrow'&&!o.locked){
      const handle=routeHandle(o,p,(touch?12:7)/cam.k);
      if(handle){gesture={...base,type:'bend',o,items:[o],...handle};return;}
    }
    if(!add&&o&&o.kind!=='arrow'&&!o.locked&&!o.anchors&&Math.hypot(p.x-o.x-o.w-5/cam.k,p.y-o.y-o.h-5/cam.k)<14/cam.k){gesture={...base,type:'resize',o,items:[o]};return;}
    const target=hit(p);
    if(!target||target.locked){
      if(target&&!add)select(target.id);
      else if(!add)selectMany([]);
      gesture={...base,type:'marquee',baseline:add?[...selected]:[]};return;
    }
    if(add){
      gesture={...base,type:'toggle',target:target.id,baseline:[...selected],items:movingItems(),canMove:multiple&&selected.has(target.id)&&!selection().some(o=>o.locked)};
      return;
    }
    if(!selected.has(target.id))select(target.id);
    const items=movingItems();if(items.some(o=>o.locked))return;
    gesture={...base,type:'drag',o:target,items};return;
  }
  if(!callbacks.canDraw()){callbacks.hint('Choose a visible, unlocked drawing layer in Layers.');return;}
  if(tool==='text'||tool==='note'||tool==='symbol'){gesture={...base,type:'place',kind:tool};return;}
  if(brushKind(tool)){
    const style={...brush};
    gesture={...base,type:tool,style,layerId:callbacks.drawingLayer(),ink:new InkStroke(inkLayer,tool,p,style)};
  }else if(tool==='wire'||(tool==='bendpoint'&&pendingWire)){
    const source=pendingWire||{...wireEndpoint(p),style:{...brush},bends:[]};
    gesture={...base,type:'wire',source};wireCursor=s;drawWirePreview();
  }else{
    gesture={...base,type:tool,style:{...brush},pts:[p],anchor:tool==='arrow'?nearestAnchor(visible,p,14/cam.k):null};
  }
  document.querySelector('#empty-hint').hidden=true;
});
function eraseAt(g,p){
  const samples=Math.min(256,Math.max(1,Math.ceil(Math.hypot(p.x-g.last.x,p.y-g.last.y)*cam.k/5)));
  for(let i=1;i<=samples;i++){
    const target=hit({x:g.last.x+(p.x-g.last.x)*i/samples,y:g.last.y+(p.y-g.last.y)*i/samples},false);
    if(target){
      const members=groupMembers(editableItems,target.id);
      if(!members.some(o=>o.locked))for(const o of members){g.erased.set(o.id,o);nodeCache.get(o.id)?.node.setAttribute('visibility','hidden');}
    }
  }
  g.last=p;
}
function moveDrafts(g,p){
  if(g.type==='resize')return [makeDraft(g,p)];
  const dx=p.x-g.start.x,dy=p.y-g.start.y;
  return g.items.map(o=>({...o,x:o.x+dx,y:o.y+dy}));
}
function movePreview(g,p){
  const drafts=moveDrafts(g,p),index=new Map(byId),changed=new Set(drafts.map(o=>o.id));drafts.forEach(o=>index.set(o.id,o));
  const touched=visible.filter(o=>changed.has(o.id)||o.anchors&&Object.values(o.anchors).some(a=>changed.has(a.id)));
  g.hidden=touched.map(o=>o.id);g.hidden.forEach(id=>nodeCache.get(id)?.node.setAttribute('visibility','hidden'));
  overlay.replaceChildren(...touched.map(o=>itemNode(resolved(index.get(o.id),index))));
}
function marquee(g,p){
  return {x:Math.min(g.start.x,p.x),y:Math.min(g.start.y,p.y),w:Math.abs(g.start.x-p.x),h:Math.abs(g.start.y-p.y)};
}
function showPorts(p){
  portHints.replaceChildren();
  const pad=14/cam.k;
  const target=visible.findLast(o=>o.kind==='symbol'&&p.x>=o.x-pad&&p.x<=o.x+o.w+pad&&p.y>=o.y-pad&&p.y<=o.y+o.h+pad);
  if(!target)return;
  for(const [u,v] of Object.values(symbolPorts(target))){
    portHints.append(svg('circle',{cx:target.x+u*target.w,cy:target.y+v*target.h,r:3.2/cam.k,fill:'#fff',stroke:'#218368','stroke-width':1.3/cam.k}));
  }
}
stage.addEventListener('pointerleave',()=>portHints.replaceChildren());
stage.addEventListener('pointermove',e=>{
  const s=screen(e);
  if(!presentation&&!readOnly){
    if(tool==='arrow'||tool==='wire'||pendingWire)showPorts(worldAt(s));
    else if(tool==='bendpoint'&&!gesture){
      portHints.replaceChildren();
      const target=findBend(worldAt(s),(e.pointerType==='touch'?13:8)/cam.k);
      if(target)portHints.append(svg('circle',{cx:target.point.x,cy:target.point.y,r:7/cam.k,fill:'none',stroke:removingBends?'#b45539':'#218368','stroke-width':1.5/cam.k}));
    }
  }
  if((pendingWire&&!gesture)||(gesture?.type==='wire'&&gesture.pid===e.pointerId)){wireCursor=s;drawWirePreview();}
  if(!active.has(e.pointerId))return;
  active.set(e.pointerId,s);
  if(pinch&&active.size===2){const pair=touchPair();cam.k=clamp(pinch.k*pair.dist/pinch.dist,.04,8);cam.x=pair.mid.x-pinch.start.x*cam.k;cam.y=pair.mid.y-pinch.start.y*cam.k;camera();return;}
  const g=gesture;if(!g||g.pid!==e.pointerId)return;
  if(g.type==='pan'){cam.x=g.cam.x+s.x-g.screen.x;cam.y=g.cam.y+s.y-g.screen.y;camera();return;}
  if(g.type==='erase'){eraseAt(g,worldAt(s));return;}
  if(g.type==='place'||g.type==='wire')return;
  const p=worldAt(s);
  if(g.type==='drag'||g.type==='resize'){movePreview(g,p);return;}
  if(g.type==='toggle'){
    if(Math.hypot(s.x-g.screen.x,s.y-g.screen.y)<=3)return;
    g.type=g.canMove?'drag':'marquee';g.o=byId.get(g.target);
  }
  if(g.type==='bend'){
    if(g.direct&&removingBends)return;
    const draft=visibleObject(bendDraft(g,p));nodeCache.get(g.o.id)?.node.setAttribute('visibility','hidden');g.hidden=[g.o.id];overlay.replaceChildren(itemNode(draft));
    if(g.direct)overlay.append(bendDot(p));
    return;
  }
  if(g.type==='marquee'){
    const b=marquee(g,p);overlay.replaceChildren(svg('rect',{x:b.x,y:b.y,width:b.w,height:b.h,fill:'#299871', 'fill-opacity':.09,stroke:'#218368','stroke-width':1.5/cam.k}));return;
  }
  if(g.ink){
    sampleInk(g,e,p);
    g.ink.schedule();
    return;
  }
  const draft=makeDraft(g,p);overlay.replaceChildren(itemNode(draft));
  if(draft.anchors)for(const link of Object.values(draft.anchors)){const target=byId.get(link.id);if(!target)continue;const a=anchorPoint(target,link.side);if(!a)continue;overlay.append(svg('circle',{cx:a.x,cy:a.y,r:5/cam.k,fill:'#fff',stroke:'#218368','stroke-width':2/cam.k}));}
});
function sampleInk(g,e,p,ending=false){
  const tolerance=.35/cam.k;
  for(const sample of e.getCoalescedEvents?.()||[]){
    g.ink.sample({x:p.x+(sample.clientX-e.clientX)/cam.k,y:p.y+(sample.clientY-e.clientY)/cam.k},tolerance);
  }
  g.ink.sample(p,ending?0:tolerance);
}
function finishInk(g){
  gesture=null;
  const pts=g.ink.points;
  const recognized=smart&&g.type==='stroke'&&recognize(pts,g.style.color,g.style.weight,cam.k);
  const item=recognized?{...recognized,...shapeStyles[recognized.kind],...g.style}:
    {...fromPoints(g.type,pts,g.style.color,g.style.weight),...g.style};
  item.layerId=g.layerId;
  let feedback=g.ink.line;
  if(recognized){
    g.ink.stopFrame();
    feedback=itemNode(item);g.ink.line.replaceWith(feedback);
  }else g.ink.flush();
  savingInk.set(item.id,feedback);
  // A successful render retires the preview atomically. Failed saves and board
  // changes must also retire it instead of showing ink that wasn't stored.
  callbacks.add(item).finally(()=>{
    feedback.remove();savingInk.delete(item.id);updateEmptyHint();
  });
}
function end(e,abort){
  if(!active.has(e.pointerId))return;active.delete(e.pointerId);
  if(e.pointerType==='pen')lastPen=performance.now();
  if(pinch){
    pinch=null;
    const remaining=active.entries().next().value;
    if(remaining){const [pid,at]=remaining;gesture={pid,pointer:'touch',type:'pan',cam:{...cam},screen:at};}
    return;
  }
  const g=gesture;if(!g||g.pid!==e.pointerId)return;
  const s=screen(e),p=worldAt(s);
  if(g.ink){
    if(!abort)sampleInk(g,e,p,true);
    if(abort&&(g.pointer==='touch'||g.ink.points.length===1)){cancel();return;}
    finishInk(g);return;
  }
  if(g.type==='wire'){
    if(abort)cancelWire();else releaseWire(g,s);
    return;
  }
  if(g.type==='erase'&&!abort)eraseAt(g,p);
  cancel();if(abort||g.type==='pan')return;
  if(g.type==='erase'){
    if(g.erased.size)callbacks.commit([...g.erased.keys()].map(key=>({key,value:null})),[...g.erased].map(([key,value])=>({key,value})));
    return;
  }
  if(g.type==='place'){
    if(g.kind==='symbol')callbacks.placeSymbol(g.start);else callbacks.text(g.kind,g.start);
    return;
  }
  const threshold=g.direct&&g.pointer==='touch'?7:2;
  const moved=Math.hypot(s.x-g.screen.x,s.y-g.screen.y)>threshold;
  if(g.type==='toggle'){selectTarget(g.target,true);return;}
  if(g.type==='marquee'){
    if(!moved)return;
    const box=marquee(g,p),ids=new Set(g.baseline);
    for(const o of visible){
      if(editableIds.has(o.id)&&!o.locked&&intersectsBox(o,box))
        for(const member of groupMembers(editableItems,o.id))ids.add(member.id);
    }
    selectMany([...ids]);return;
  }
  if(g.type==='bend'){
    if(g.direct&&removingBends){
      if(!moved){
        g.pts.splice(g.i,1);
        callbacks.commit([{key:g.o.id,value:editRoute(g.o,g.pts)}],[{key:g.o.id,value:g.o}]);
      }
    }else if(moved||(g.direct&&g.insert)){
      const draft=bendDraft(g,moved?p:g.pts[g.i]);
      if(g.o.connector==='wire'&&(g.i===0||g.i===g.pts.length-1))finishWire(draft,g.o,[g.i===0?'start':'end']);
      else callbacks.commit([{key:g.o.id,value:draft}],[{key:g.o.id,value:g.o}]);
    }
    return;
  }
  if(g.type==='drag'||g.type==='resize'){
    if(!moved)return;
    const drafts=moveDrafts(g,p);
    if(drafts.length===1&&g.type==='drag'&&drafts[0].points?.length===2&&drafts[0].anchors?.start&&drafts[0].anchors?.end){callbacks.hint?.('Move a connected object, or detach the arrow to move it freely.');return;}
    callbacks.commit(drafts.map(value=>({key:value.id,value})),g.items.map(value=>({key:value.id,value})));return;
  }
  if(!moved && ['rect','ellipse','arrow'].includes(g.type)){p.x=g.start.x+120;p.y=g.start.y+75;}
  callbacks.add(makeDraft(g,p));
}
window.addEventListener('pointerup',e=>end(e,false));window.addEventListener('pointercancel',e=>end(e,true));
stage.addEventListener('lostpointercapture',e=>end(e,true));
stage.addEventListener('dblclick',e=>{if(readOnly||presentation||tool!=='select'||(penOnly&&e.sourceCapabilities?.firesTouchEvents))return;const o=hit(worldAt(screen(e)));if(o&&!o.locked){if(o.kind==='arrow'){
  const p=worldAt(screen(e)),pts=vertices(visibleObject(o)),idx=pts.findIndex((v,i)=>i>0&&i<pts.length-1&&Math.hypot(v.x-p.x,v.y-p.y)<=7/cam.k);
  if(idx>0)pts.splice(idx,1);else{const near=nearestSegment(visibleObject(o),p);if(!near)return;pts.splice(near.i+1,0,{x:near.x,y:near.y});}
  callbacks.commit([{key:o.id,value:editRoute(o,pts)}],[{key:o.id,value:o}]);
}else if(o.kind==='symbol')callbacks.editSymbol(o);else if(['note','text'].includes(o.kind))callbacks.text(o.kind,o,o);}});
stage.addEventListener('wheel',e=>{e.preventDefault();const s=screen(e);
  if(e.ctrlKey||e.metaKey||!e.shiftKey&&e.deltaMode!==0||Math.abs(e.deltaY)>=45&&!e.deltaX&&!e.shiftKey)zoom(Math.exp(-clamp(e.deltaY,-120,120)*.003),s);
  else {cam.x-=e.shiftKey?e.deltaY:e.deltaX;cam.y-=e.shiftKey?0:e.deltaY;camera();}
},{passive:false});

