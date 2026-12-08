import {vertices,routeGeometry,localAnchor,localCoords} from './routes.js';
import {symbolPorts} from './symbols.js';

// Links refer to stable object IDs. Their visible endpoints are derived from the
// current scene, so two editors moving opposite ends can merge independently.
const sides={top:[.5,0],right:[1,.5],bottom:[.5,1],left:[0,.5]};
export const attachable=o=>o&&['rect','ellipse','note','text','image','lamp','symbol'].includes(o.kind);
export const indexItems=items=>new Map(items.map(o=>[o.id,o]));

const portsFor=target=>target.kind==='symbol'?symbolPorts(target):sides;
export function anchorPoint(target,side){
  const port=localCoords(side)||portsFor(target)[side];
  if(!port)return null;
  const [x,y]=port;return {x:target.x+x*target.w,y:target.y+y*target.h};
}
export function nearestAnchor(items,p,tolerance,allowImagePoint=false){
  let best=null,score=Infinity;
  for(let i=items.length-1;i>=0;i--){
    const o=items[i];if(!attachable(o))continue;
    if(p.x<o.x-tolerance||p.y<o.y-tolerance||p.x>o.x+o.w+tolerance||p.y>o.y+o.h+tolerance)continue;
    const inside=p.x>=o.x&&p.x<=o.x+o.w&&p.y>=o.y&&p.y<=o.y+o.h;
    if(inside&&(o.kind==='image'&&allowImagePoint||o.symbolId==='uml-lifeline'||o.symbolId==='uml-execution')){
      const u=o.kind==='image'?(p.x-o.x)/o.w:.5,v=(p.y-o.y)/o.h;
      const side=localAnchor(u,v),a=anchorPoint(o,side),d=Math.hypot(a.x-p.x,a.y-p.y);
      if(d<=tolerance&&d<score){best={id:o.id,side};score=d;}
    }
    for(const side of Object.keys(portsFor(o))){
      const a=anchorPoint(o,side),distance=Math.hypot(a.x-p.x,a.y-p.y);
      if(distance<score&&(distance<=tolerance||inside&&!o.locked&&o.kind!=='symbol')){best={id:o.id,side};score=distance;}
    }
  }
  return best;
}
export function lineGeometry(a,b){
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.max(.01,Math.abs(b.x-a.x)),h=Math.max(.01,Math.abs(b.y-a.y));
  return {x,y,w,h,points:[[ (a.x-x)/w,(a.y-y)/h ],[ (b.x-x)/w,(b.y-y)/h ]]};
}
function endPoint(o,key,index){
  const link=o.anchors?.[key],target=link&&index.get(link.id);
  if(attachable(target)){const point=anchorPoint(target,link.side);if(point)return point;}
  const [u,v]=key==='start'?o.points[0]:o.points.at(-1);return {x:o.x+u*o.w,y:o.y+v*o.h};
}
export function resolved(o,index){
  if(o.kind!=='arrow'||!o.anchors)return o;
  const pts=vertices(o);pts[0]=endPoint(o,'start',index);pts[pts.length-1]=endPoint(o,'end',index);
  return {...o,...routeGeometry(pts)};
}
export function scene(items){
  const index=indexItems(items);return items.map(o=>resolved(o,index));
}
export function detach(o,index,ends=['start','end']){
  const fixed={...resolved(o,index)},anchors={...o.anchors};
  for(const key of ends)delete anchors[key];
  if(Object.keys(anchors).length)fixed.anchors=anchors;else delete fixed.anchors;
  return fixed;
}
export function groupMembers(items,id){
  const target=items.find(o=>o.id===id);
  return !target?[]:target.group?items.filter(o=>o.group===target.group):[target];
}
export function selectionBox(items){
  if(!items.length)return null;
  const x=Math.min(...items.map(o=>o.x)),y=Math.min(...items.map(o=>o.y));
  const w=Math.max(...items.map(o=>o.x+o.w))-x,h=Math.max(...items.map(o=>o.y+o.h))-y;
  return {x,y,w,h};
}
export function linkedChanges(items,changes){
  const removed=new Set(changes.filter(c=>c.value===null).map(c=>c.key));
  const index=indexItems(items),out=new Map(changes.map(c=>[c.key,c]));
  for(const original of items){
    if(!original.anchors||removed.has(original.id))continue;
    const o=out.get(original.id)?.value||original;
    const ends=Object.entries(o.anchors||{}).filter(([,link])=>{
      if(!out.has(link.id))return false;
      const target=out.get(link.id).value;
      return !target||!attachable(target)||!anchorPoint(target,link.side);
    }).map(([k])=>k);
    if(ends.length)out.set(o.id,{key:o.id,value:detach(o,index,ends)});
  }
  return [...out.values()];
}
export function copies(items,selection,newId){
  const index=indexItems(items),keys=new Map(selection.map(o=>[o.id,newId()]));
  const groups=new Map(),devices=new Map(),stamp=Date.now();
  return selection.map((original,i)=>{
    const visible=resolved(original,index);
    const o={...visible,id:keys.get(original.id),z:stamp+i,x:visible.x+22,y:visible.y+22};
    if(o.deviceId){if(!devices.has(o.deviceId))devices.set(o.deviceId,newId());o.deviceId=devices.get(o.deviceId);}
    if(o.group){if(!groups.has(o.group))groups.set(o.group,newId());o.group=groups.get(o.group);}
    if(o.anchors){
      const anchors={};for(const [end,link] of Object.entries(o.anchors)){
        if(keys.has(link.id))anchors[end]={...link,id:keys.get(link.id)};
      }
      if(Object.keys(anchors).length)o.anchors=anchors;else delete o.anchors;
    }
    return o;
  });
}

