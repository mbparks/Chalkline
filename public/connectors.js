import {fillPaint} from './paint.js';
import {svg} from './art.js';
import {vertices,atFraction,dimensionLine} from './routes.js';

export const connectorStyles={
  arrow:'Arrow',wire:'Wire / association',generalization:'Generalization',realization:'Realization',
  dependency:'Dependency',aggregation:'Aggregation',composition:'Composition',call:'Synchronous call',
  async:'Asynchronous message',reply:'Reply message',dimension:'Aligned dimension',horizontal:'Horizontal dimension',
  vertical:'Vertical dimension',leader:'Leader',signal:'Instrument signal',shield:'Shielded cable',balloon:'Balloon leader'
};
export function styledConnector(item){
  const style=item.connector||'arrow',color=item.color,weight=item.weight||3;
  const ctx=svg('g',{stroke:color,'stroke-width':weight,fill:'none','stroke-linejoin':'round','stroke-linecap':'round'});
  const points=vertices({...item,x:0,y:0});
  if(points.length<2)return ctx;
  const path=(pts,attrs={})=>ctx.append(svg('polyline',{points:pts.map(p=>p.x+','+p.y).join(' '),...attrs}));
  const label=(p,t,offset=-6)=>{
    if(!t)return;
    const text=svg('text',{x:p.x,y:p.y+offset,'text-anchor':'middle',fill:color,stroke:'white','stroke-width':3,'paint-order':'stroke','font-family':'Arial,sans-serif','font-size':13});
    text.textContent=t;ctx.append(text);
  };
  const first=points[0],last=points.at(-1),lineStart={...first},lineEnd={...last};
  if(['dimension','horizontal','vertical'].includes(style)){
    const [start,end]=dimensionLine({...item,x:0,y:0});Object.assign(lineStart,start);Object.assign(lineEnd,end);
    const dx=lineEnd.x-lineStart.x,dy=lineEnd.y-lineStart.y,len=Math.hypot(dx,dy)||1;
    const nx=-dy/len,ny=dx/len;
    for(const [a,b] of [[first,lineStart],[last,lineEnd]])path([a,{x:b.x+nx*4,y:b.y+ny*4}]);
    path([lineStart,lineEnd]);
    for(const [p,sign] of [[lineStart,1],[lineEnd,-1]]){
      const back={x:p.x+dx/len*7*sign,y:p.y+dy/len*7*sign};
      path([{x:back.x+nx*3,y:back.y+ny*3},p,{x:back.x-nx*3,y:back.y-ny*3}]);
    }
    const physical=Math.hypot(dx,dy)*(item.measurement?.scale||1);
    const value=item.measurement?Number(physical.toPrecision(5))+' '+item.measurement.unit:item.edgeLabels?.[1]||'Dimension';
    label({x:(lineStart.x+lineEnd.x)/2,y:(lineStart.y+lineEnd.y)/2},value);
    return ctx;
  }
  const shaft=points.slice(),dashed=['dependency','realization','reply','signal','shield'].includes(style);
  const diamond=['aggregation','composition'].includes(style),triangle=['generalization','realization','call'].includes(style);
  const head=diamond?first:last,neighbor=diamond?points.find(p=>p.x!==first.x||p.y!==first.y):points.findLast(p=>p.x!==last.x||p.y!==last.y);
  if(neighbor){
    const dx=neighbor.x-head.x,dy=neighbor.y-head.y,len=Math.hypot(dx,dy),n=Math.min(16,len*.45);
    const point=(a,b=0)=>({x:head.x+(a*dx-b*dy)/len,y:head.y+(a*dy+b*dx)/len});
    if(diamond||triangle)shaft[diamond?0:shaft.length-1]=point(n);
    path(shaft,{'stroke-dasharray':dashed?'7 5':'none'});
    if(diamond)path([head,point(n*.5,n*.32),point(n),point(n*.5,-n*.32),head],fillPaint(item,style==='composition'?color:'none'));
    else if(!['wire','signal','shield'].includes(style)){
      const sides=[point(n,n*.44),head,point(n,-n*.44)];
      if(triangle)sides.push(sides[0]);
      path(sides,triangle?fillPaint(item,style==='call'?color:'none'):{fill:'none'});
    }
  }
  for(const {x,y,ux,uy} of item.bridges||[]){
    const a=[x-5*ux,y-5*uy],b=[x+5*ux,y+5*uy];
    ctx.append(svg('path',{d:'M'+a+' L'+b,stroke:'white','stroke-width':weight+1}));
    ctx.append(svg('path',{d:'M'+a+' Q'+[x-9*uy,y+9*ux]+' '+b,stroke:color}));
  }
  if(style==='balloon'){
    ctx.append(svg('circle',{cx:first.x,cy:first.y,r:12,...fillPaint(item,'white')}));label(first,item.edgeLabels?.[1]||'1',4);return ctx;
  }
  (item.edgeLabels||[]).forEach((v,i)=>label(atFraction({...item,x:0,y:0},[.12,.5,.88][i]),v));
  return ctx;
}
