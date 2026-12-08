// All saved paths use the original normalized point format, including their bendpoints.
export const vertices = o => o.points.map(([u,v]) => ({x:o.x+u*o.w,y:o.y+v*o.h}));
export function routeGeometry(points) {
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
  const x=Math.min(...xs), y=Math.min(...ys);
  const w=Math.max(.01,Math.max(...xs)-x), h=Math.max(.01,Math.max(...ys)-y);
  return {x,y,w,h,points:points.map(p=>[(p.x-x)/w,(p.y-y)/h])};
}
export function nearestSegment(o,p) {
  const pts=vertices(o);let best=null;
  for(let i=0;i<pts.length-1;i++){
    const a=pts[i],b=pts[i+1],dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    const x=a.x+t*dx,y=a.y+t*dy,d=Math.hypot(x-p.x,y-p.y);
    if(!best||d<best.d)best={i,x,y,d,t};
  }
  return best;
}
export function intersectsBox(o,b){
  if(o.x>b.x+b.w||o.x+o.w<b.x||o.y>b.y+b.h||o.y+o.h<b.y)return false;
  if(!o.points)return true;
  const pts=vertices(o);
  return pts.some((a,i)=>{
    const c=pts[i+1]||a,dx=c.x-a.x,dy=c.y-a.y;
    let enter=0,leave=1;
    for(const [p,q] of [[-dx,a.x-b.x],[dx,b.x+b.w-a.x],[-dy,a.y-b.y],[dy,b.y+b.h-a.y]]){
      if(!p){if(q<0)return false;continue;}
      if(p<0)enter=Math.max(enter,q/p);else leave=Math.min(leave,q/p);
    }
    return enter<=leave;
  });
}
export function atFraction(o,f){
  const pts=vertices(o),dist=pts.slice(1).map((b,i)=>Math.hypot(b.x-pts[i].x,b.y-pts[i].y));
  let length=dist.reduce((a,b)=>a+b,0)*f;
  for(let i=0;i<dist.length;i++){
    if(length<=dist[i]&&dist[i]){const t=length/dist[i];return {x:pts[i].x+t*(pts[i+1].x-pts[i].x),y:pts[i].y+t*(pts[i+1].y-pts[i].y)};}
    length-=dist[i];
  }
  return pts.at(-1);
}
export const localAnchor=(u,v)=>'at-'+[u,v].map(n=>Math.round(1000*Math.min(1,Math.max(0,n)))).join('-');
export const localCoords=name=>{
  const m=/^at-(\d{1,4})-(\d{1,4})$/.exec(name);
  return m&&+m[1]<=1000&&+m[2]<=1000?[+m[1]/1000,+m[2]/1000]:null;
};
export function splitRoute(wire,cut,junction,newId){
  const pts=vertices(wire),p={x:cut.x,y:cut.y},center={id:junction.id,side:'pin-center'};
  const left=[...pts.slice(0,cut.i+1),p],right=[p,...pts.slice(cut.i+1)];
  const first={...wire,...routeGeometry(left),anchors:{...(wire.anchors?.start?{start:wire.anchors.start}:{}),end:center}};
  const second={...wire,id:newId(),...routeGeometry(right),anchors:{start:center,...(wire.anchors?.end?{end:wire.anchors.end}:{})}};
  if(wire.edgeLabels){first.edgeLabels=[wire.edgeLabels[0],wire.edgeLabels[1],''];second.edgeLabels=['','',wire.edgeLabels[2]];}
  return [first,second];
}

export function dimensionLine(o){
  const pts=vertices(o),a={...pts[0]},b={...pts.at(-1)};
  if(o.connector==='horizontal')a.y=b.y=Math.min(a.y,b.y)-14;
  else if(o.connector==='vertical')a.x=b.x=Math.min(a.x,b.x)-14;
  else{
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1;
    for(const p of [a,b]){p.x-=14*dy/length;p.y+=14*dx/length;}
  }
  return [a,b];
}
