import {obj,fromPoints} from './model.js';

// Recognize a deliberate, roughly axis-aligned outline. Leave ambiguous ink alone.
export function recognize(points,color,weight,zoom){
  if(points.length<5)return null;
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
  const w=Math.max(...xs)-x,h=Math.max(...ys)-y,span=Math.hypot(w,h);
  if(span*zoom<32)return null;
  const start=points[0],end=points.at(-1),distance=Math.hypot(end.x-start.x,end.y-start.y);
  if(distance>span*.86){
    const dx=end.x-start.x,dy=end.y-start.y;
    const worst=Math.max(...points.map(p=>Math.abs(dy*(p.x-start.x)-dx*(p.y-start.y))/distance));
    let travel=0;for(let i=1;i<points.length;i++)travel+=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y);
    if(worst<Math.max(2/zoom,distance*.035)&&travel<distance*1.14)return fromPoints('stroke',[start,end],color,weight);
    return null;
  }
  if(Math.min(w,h)*zoom<18||distance>Math.max(8/zoom,Math.min(w,h)*.25))return null;
  // Weight estimates by distance traveled, so pausing in a corner does not skew the fit.
  const samples=[];let length=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=Math.hypot((b.x-a.x)/w,(b.y-a.y)/h);
    length+=d;if(length>5)return null;const n=Math.max(1,Math.ceil(d*24));
    for(let j=1;j<=n;j++)samples.push({u:(a.x+(b.x-a.x)*j/n-x)/w,v:(a.y+(b.y-a.y)*j/n-y)/h,weight:d/n});
  }
  if(length<2.65||length>5)return null;
  const quadrants=new Set(),corners=new Set();let edgeError=0,radialError=0;
  for(const {u,v,weight:mass} of samples){
    const quadrant=(u>.5?1:0)+(v>.5?2:0);quadrants.add(quadrant);
    if(Math.min(u,1-u)<.14&&Math.min(v,1-v)<.14)corners.add(quadrant);
    edgeError+=mass*Math.min(u,1-u,v,1-v);
    radialError+=mass*Math.abs(Math.hypot(2*u-1,2*v-1)-1);
  }
  if(quadrants.size!==4)return null;
  const kind=corners.size===4&&edgeError/length<.06?'rect':radialError/length<.11?'ellipse':null;
  return kind?obj(kind,x,y,w,h,{color,weight}):null;
}

