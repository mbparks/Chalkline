import {vertices} from './routes.js';

// A bridge is a view detail. The original route and junction attachments stay authoritative.
export function wireBridges(items){
  const wires=items.filter(o=>o.kind==='arrow'&&o.connector==='wire');
  if(!wires.some(o=>o.lineJumps))return items;
  const paths=new Map(wires.map(o=>[o.id,vertices(o)]));
  return items.map(o=>{
    if(!o.lineJumps||!paths.has(o.id))return o;
    const bends=paths.get(o.id),bridges=[];
    for(const other of wires){
      if(other.id===o.id||(other.lineJumps&&other.id<o.id))continue;
      if(other.x>o.x+o.w||other.y>o.y+o.h||other.x+other.w<o.x||other.y+other.h<o.y)continue;
      const points=paths.get(other.id);
      for(let i=1;i<bends.length;i++){
        const a=bends[i-1],dx=bends[i].x-a.x,dy=bends[i].y-a.y,len=Math.hypot(dx,dy);
        for(let j=1;j<points.length;j++){
          const b=points[j-1],ex=points[j].x-b.x,ey=points[j].y-b.y,denom=dx*ey-dy*ex;
          if(!denom)continue;
          const t=((b.x-a.x)*ey-(b.y-a.y)*ex)/denom,u=((b.x-a.x)*dy-(b.y-a.y)*dx)/denom;
          if(t*len<=5||(1-t)*len<=5||u<=.001||u>=.999)continue;
          bridges.push({x:a.x-o.x+t*dx,y:a.y-o.y+t*dy,ux:dx/len,uy:dy/len});
        }
      }
    }
    return {...o,bridges};
  });
}
