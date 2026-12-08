import {histogram,pivot,quantile,dateValue,selectedValues} from './analytics.js';

export function advancedChart(type,g,header,rows,paint,options,draw){
  const {text,rect,line,add,hint,num,table}=draw;
  const left=43,right=339,top=59,bottom=177,width=right-left,height=bottom-top;
  const note=(value)=>text(g,17,212,value,{size:10,width:327,color:'#53645a'});
  const mark=(tag,attrs,title)=>{const n=add(g,tag,attrs);if(title)hint(n,title);return n;};
  const path=(points,col,attrs={})=>mark('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:col,'stroke-width':2,...attrs});
  const dot=(x,y,r,col,title)=>mark('circle',{cx:x,cy:y,r,fill:col},title);
  const scale=(lo,hi,start,end)=>v=>start+(v-lo)/(hi-lo||1)*(end-start);
  const center=(x,y,label,w=90)=>text(g,x,y,label,{anchor:'middle',width:w,size:10});
  if(type==='boxplot'&&header.length===1||type==='treemap'&&header.length===2){
    rows=rows.map(r=>['All',...r]);header=['Group',...header];
  }
  const groups=new Map();
  for(const [name,...rest] of rows){if(!groups.has(name))groups.set(name,[]);groups.get(name).push(rest);}
  if(type==='slicer'){
    const names=[...groups.keys()],values=selectedValues(options),selected=values.join(', ');
    const states=new Map((options.states||'').split('\n').map(s=>s.split('=').map(v=>v.trim())));
    text(g,18,52,header[0],{weight:700});
    if(options.layout==='Dropdown'){
      rect(g,18,64,320,38,'#edf3ef',{rx:4});text(g,27,87,selected||'All values',{size:15,width:270});center(322,87,'▾');
    }else{
      const tiles=options.layout==='Tiles',n=tiles?12:6;
      names.slice(0,n).forEach((v,i)=>{
        const chosen=values.includes(v),state=chosen?'Selected':(states.get(v)||'Possible'),x=18+(tiles?i%3*108:0),y=60+(tiles?Math.floor(i/3)*29: i*21),w=tiles?102:322;
        hint(rect(g,x,y,w,tiles?25:19,chosen?paint[0]:state==='Excluded'?'#dcdedc':'#f0f4f0',{rx:2}),v+' · '+state);
        text(g,x+7,y+14,(chosen?'✓ ':'')+v,{width:w-(tiles?9:90),color:chosen?'white':'#243a31'});
        if(!tiles)text(g,x+w-4,y+14,state,{anchor:'end',size:9,color:chosen?'white':'#53645a'});
      });
      note((selected?'Selected · '+selected:'All values')+'  ·  '+names.length+' values');
    }
  }else if(type==='histogram'){
    const bins=histogram(rows.map(r=>r[0]),options),x=scale(bins[0].start,bins.at(-1).end,left,right),high=Math.max(...bins.map(b=>b.count),1);
    for(const [i,b] of bins.entries()){
      const h=height*b.count/high;const n=rect(g,x(b.start),bottom-h,Math.max(.2,x(b.end)-x(b.start)-1),h,paint[0]);
      hint(n,'['+num(b.start)+', '+num(b.end)+(i===bins.length-1?']':')')+' · '+b.count);
      if(bins.length<=12)center((x(b.start)+x(b.end))/2,bottom-h-4,b.count);
    }
    line(g,left,bottom,right,bottom);center(left,bottom+14,num(bins[0].start));center(right,bottom+14,num(bins.at(-1).end));note(header[0]+'  ·  n = '+rows.length+'  ·  '+bins.length+' bins');
  }else if(type==='pivot'){
    const {columns,body,total}=pivot(rows,options.aggregate);
    const subset=columns.slice(0,5),trim=r=>[r[0],...r.slice(1,subset.length+1),r.at(-1)];
    let display=body.map(trim);
    if(options.detail==='Expanded')display=body.flatMap(r=>[trim(r),...rows.filter(s=>s[0]===r[0]).map(s=>['↳ '+s[1],...subset.map(c=>c===s[1]?(options.aggregate==='Count'?1:s[2]):''),''])]);
    table(g,[header[0],...subset,'Total'],[...display.slice(0,6),trim(total)],paint,false);
    note((options.aggregate||'Sum')+' of '+header[2]+' · '+rows.length+(rows.length===1?' record':' records')+(columns.length>5||display.length>6?' · showing first groups':''));
  }else if(type==='bullet'||type==='gauge'){
    if(type==='gauge'){
      const [name,value,target,lo,hi]=rows[0],ratio=v=>Math.max(0,Math.min(1,(v-lo)/(hi-lo))),cx=180,cy=159,r=83;
      const point=v=>{const a=Math.PI*(1-ratio(v));return [cx+r*Math.cos(a),cy-r*Math.sin(a)];};
      const arc=(a,b,color,w)=>path(Array.from({length:41},(_,i)=>point(a+(b-a)*i/40)),color,{'stroke-width':w});
      arc(lo,hi,'#e0e9e3',14);
      if(options.warning)arc(Number(options.warning),hi,'#dfbe68',14);
      if(options.critical)arc(Number(options.critical),hi,'#cd795b',14);
      arc(lo,value,paint[0],options.warning||options.critical?5:14);
      const [x,y]=point(target);line(g,cx+(x-cx)*.89,cy+(y-cy)*.89,cx+(x-cx)*1.1,cy+(y-cy)*1.1,'#283a32',{'stroke-width':3});
      center(cx,cy-5,num(value));center(cx,cy+17,name);note(num(lo)+' – '+num(hi)+' · Target '+num(target));
    }else{
      const n=Math.min(rows.length,5),h=Math.min(38,135/n);
      rows.slice(0,n).forEach(([name,actual,target,lo,fair,good,hi],i)=>{
        const x=scale(lo,hi,95,right),yy=55+i*h;
        text(g,15,yy+14,name,{width:78});
        [lo,fair,good].forEach((v,j)=>rect(g,x(v),yy,x([fair,good,hi][j])-x(v),h*.66,['#e1e9e2','#bdcfbf','#97b6a2'][j]));
        const clip=v=>Math.max(lo,Math.min(hi,v));
        rect(g,x(lo),yy+h*.21,x(clip(actual))-x(lo),h*.23,paint[0]);
        line(g,x(clip(target)),yy-2,x(clip(target)),yy+h*.72,'#243a31',{'stroke-width':2});
        text(g,95,yy+h*.95,num(actual)+' / '+num(target),{size:8});
      });note('Actual / target · shaded performance bands'+(n<rows.length?' · first '+n+' metrics':''));
    }
  }else if(type==='funnel'){
    const max=Math.max(...rows.map(r=>r[1]),1),n=Math.min(8,rows.length),h=130/n;
    rows.slice(0,n).forEach(([label,v],i)=>{
      const w=180*v/max,yn=62+i*h;const next=180*(rows[i+1]?.[1]??v)/max;
      mark('polygon',{points:[[135-w/2,yn],[135+w/2,yn],[135+next/2,yn+h-1],[135-next/2,yn+h-1]].map(p=>p.join(',')).join(' '),fill:paint[i%paint.length]},label+' '+v);
      text(g,234,yn+h*.65,label+' '+num(v),{width:109});
    });note('Conversion by stage · '+rows.slice(1,6).map((r,i)=>rows[i][1]?num(100*r[1]/rows[i][1])+'%':'—').join(' / '));
  }else if(type==='treemap'){
    const all=rows.reduce((sum,r)=>sum+r[2],0);
    if(!all){note('No nonzero areas');return;}
    let x=16,idx=0;
    for(const [key,items] of groups){
      const total=items.reduce((s,r)=>s+r[1],0);if(!total)continue;
      const w=328*total/all;let y=66;
      text(g,x+2,58,key,{width:Math.max(1,w-2),weight:700});
      for(const [name,v] of items){const h=131*v/total,n=rect(g,x,y,Math.max(0,w-1),Math.max(0,h-1),paint[idx%paint.length],{'fill-opacity':.23+.42*v/total});hint(n,key+' / '+name+' · '+v);if(h>13&&w>23)text(g,x+4,y+12,name+' '+num(v),{width:w-6});y+=h;}
      x+=w;idx++;
    }note('Area = '+header[2]);
  }else if(type==='pareto'){
    const data=[...groups].map(([k,v])=>[k,v.reduce((s,r)=>s+r[0],0)]).sort((a,b)=>b[1]-a[1]);
    const total=data.reduce((s,r)=>s+r[1],0),max=data[0][1]||1,band=width/data.length;let sum=0;const curve=[];
    data.forEach(([k,v],i)=>{const x=left+band*i,h=height*v/max;hint(rect(g,x,bottom-h,Math.max(.2,band*.8),h,paint[0]),k+' · '+v);sum+=v;curve.push([x+band*.4,bottom-height*(total?sum/total:0)]);if(data.length<11)center(x+band*.4,193,k,band);});
    path(curve,paint[2]);text(g,341,top,'100%',{anchor:'end'});note(header[1]+' · cumulative percentage on right');
  }else if(type==='boxplot'){
    const vals=rows.map(r=>r[1]),lo=Math.min(...vals),hi=Math.max(...vals),y=scale(lo,hi,bottom,top),band=width/groups.size;let i=0;
    for(const [key,data] of groups){const a=data.map(r=>r[0]).sort((x,y)=>x-y),q1=quantile(a,.25),q2=quantile(a,.5),q3=quantile(a,.75),iqr=q3-q1,inner=a.filter(v=>v>=q1-1.5*iqr&&v<=q3+1.5*iqr),x=left+(i+++.5)*band,w=Math.min(35,band*.63);
      line(g,x,y(inner[0]),x,y(inner.at(-1)),paint[0]);for(const n of [inner[0],inner.at(-1)])line(g,x-w/3,y(n),x+w/3,y(n),paint[0]);
      hint(rect(g,x-w/2,y(q3),w,Math.max(1,y(q1)-y(q3)),'#c7dbca',{stroke:paint[0]}),[key,'Q1 '+num(q1),'Median '+num(q2),'Q3 '+num(q3)].join(' · '));line(g,x-w/2,y(q2),x+w/2,y(q2),paint[0],{'stroke-width':2});
      a.filter(v=>v<inner[0]||v>inner.at(-1)).forEach(v=>dot(x,y(v),2,paint[2],num(v)));center(x,194,key,band);
    }note(header[1]+'  ·  '+num(lo)+' – '+num(hi)+'  ·  1.5 IQR whiskers');
  }else if(type==='run'||type==='control'){
    const a=rows.map(r=>r[1]),mean=a.reduce((s,v)=>s+v,0)/a.length,mr=a.slice(1).reduce((s,v,i)=>s+Math.abs(v-a[i]),0)/Math.max(1,a.length-1);
    const limits=type==='run'?[['Median',quantile([...a].sort((x,y)=>x-y),.5)]]:[['CL',mean],...(a.length>1?[['UCL',mean+2.66*mr],['LCL',mean-2.66*mr]]:[])];
    if(type==='control')for(const [k,l] of [['upperSpec','USL'],['lowerSpec','LSL']])if(options[k])limits.push([l,Number(options[k])]);
    const vals=a.concat(limits.map(r=>r[1])),y=scale(Math.min(...vals),Math.max(...vals),bottom,top),x=scale(0,Math.max(1,a.length-1),left,right-22);
    for(const [name,v] of limits){line(g,left,y(v),right-22,y(v),name.endsWith('SL')?paint[2]:'#85978b',{'stroke-dasharray':name.endsWith('SL')?'2 2':'5 3'});text(g,right-19,y(v)+3,name,{size:8});}
    path(a.map((v,i)=>[x(i),y(v)]),paint[0]);a.forEach((v,i)=>dot(x(i),y(v),2,paint[0],rows[i][0]+' · '+v));note(limits.map(([k,v])=>k+' '+num(v)).join('  ·  '));
  }else if(type==='gantt'){
    const day=86400000,lo=Math.min(...rows.map(r=>dateValue(r[1]))),hi=Math.max(...rows.map(r=>dateValue(r[2])+day)),x=scale(lo,hi,107,right),n=Math.min(8,rows.length),h=132/n;
    rows.slice(0,n).forEach(([name,start,end],i)=>{const y=57+i*h;text(g,14,y+h*.67,name,{width:88});hint(rect(g,x(dateValue(start)),y,Math.max(1,x(dateValue(end)+day)-x(dateValue(start))),h*.76,paint[i%paint.length],{rx:2}),start+' – '+end);});
    note(new Date(lo).toISOString().slice(0,10)+' – '+new Date(hi-day).toISOString().slice(0,10)+' · inclusive dates');
  }else if(type==='map'){
    const x=scale(-180,180,16,344),y=scale(-90,90,196,48);
    rect(g,16,48,328,148,'#f0f6fa');
    const coasts=[[[-167,65],[-135,71],[-90,73],[-54,51],[-81,25],[-97,18],[-109,25],[-128,51]],[[-80,12],[-50,4],[-35,-8],[-53,-35],[-68,-55],[-77,-13]],[[-17,35],[10,36],[34,30],[51,12],[34,-30],[18,-35],[5,-5],[-17,15]],[[-10,36],[-9,58],[15,71],[52,72],[90,76],[178,65],[145,47],[128,33],[104,8],[96,18],[77,8],[65,25],[40,32],[25,41]],[[113,-21],[133,-12],[152,-21],[151,-39],[118,-35]],[[-54,60],[-30,70],[-22,82],[-58,82]]];
    coasts.forEach(poly=>mark('polygon',{points:poly.map(([a,b])=>[x(a),y(b)].join(',')).join(' '),fill:'#d8e4da',stroke:'#b4c8ba','stroke-width':.7}));
    for(const lat of [-60,0,60])line(g,16,y(lat),344,y(lat),'#bacbca',{'stroke-dasharray':'2 3'});
    const max=Math.max(1,...rows.map(r=>r[3]));rows.forEach(([name,lat,lon,v])=>dot(x(lon),y(lat),2+5*Math.sqrt(v/max),paint[1],name+' · '+num(v)));note('Longitude / latitude · symbol area represents '+header[3]);
  }else if(type==='tree'){
    const groupKeys=options.branch&&groups.has(options.branch)?[options.branch]:[...groups.keys()];
    const list=groupKeys.slice(0,7),sum=items=>items.reduce((s,r)=>s+r[1],0);
    const all=rows.reduce((s,r)=>s+r[2],0);text(g,17,119,'Total '+num(all),{weight:700,width:75});
    list.forEach((k,i)=>{const y=52+(i+.5)*136/list.length;path([[84,114],[94,114],[94,y],[105,y]],'#9caf9f');text(g,107,y+3,k+' '+num(sum(groups.get(k))),{width:102});
      if(groupKeys.length===1){const kids=new Map();for(const [child,v] of groups.get(k))kids.set(child,(kids.get(child)||0)+v);
        [...kids].slice(0,8).forEach(([name,v],j)=>{const yy=52+(j+.5)*136/Math.min(kids.size,8);path([[210,y],[216,y],[216,yy],[226,yy]],'#9caf9f');text(g,229,yy+3,name+' '+num(v),{width:113});});}});
    note('Drill field · '+header[0]+' → '+header[1]);
  }else return false;
  return true;
}

