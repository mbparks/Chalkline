import {fillPaint} from './paint.js';
import {advancedChart} from './advanced-charts.js';
import {svg} from './art.js';

export const chartWidth=360,chartHeight=224;
const ink='#243a31',muted='#53645a',grid='#dce3dc';
const colors=accent=>[accent,'#3e79a2','#bc683b','#8465a0','#afb052','#3d9295','#a45e7e','#778598'];
const format=new Intl.NumberFormat('en-US',{maximumSignificantDigits:4});
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3});
const num=n=>Math.abs(n)>=10000?compact.format(n):n!==0&&Math.abs(n)<.001?n.toExponential(1):format.format(n);
function add(parent,name,attrs){
  const node=svg(name,attrs);parent.append(node);return node;
}
function rect(parent,x,y,width,height,fill,attrs={}){
  return add(parent,'rect',{x,y,width,height,fill,...attrs});
}
function line(parent,x1,y1,x2,y2,stroke=grid,attrs={}){
  return add(parent,'line',{x1,y1,x2,y2,stroke,...attrs});
}
let measure;
function text(parent,x,y,value,{size=10,color=ink,weight=400,anchor='start',width=Infinity}={}){
  const node=add(parent,'text',{x,y,'font-size':size,fill:color,'font-weight':weight,'text-anchor':anchor});
  let label=String(value).replace(/\s+/g,' ').trim();
  if(Number.isFinite(width)){
    measure??=document.createElement('canvas').getContext('2d');
    measure.font=weight+' '+size+'px Arial';
    if(measure.measureText(label).width>width){
      const chars=Array.from(label);let lo=0,hi=chars.length;
      while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(measure.measureText(chars.slice(0,mid).join('')+'…').width<=width)lo=mid;else hi=mid-1;}
      label=chars.slice(0,lo).join('')+'…';
    }
  }
  node.textContent=label;return node;
}
function hint(node,value){const title=svg('title');title.textContent=value;node.append(title);}
function scale(values,zero=true){
  const nums=values.filter(Number.isFinite);
  let low=Math.min(...nums),high=Math.max(...nums);
  if(!nums.length){low=0;high=1;}
  if(zero){low=Math.min(0,low);high=Math.max(0,high);}
  if(low===high){const pad=low===0?1:Math.abs(low)*.15;high+=pad;if(!zero)low-=pad;}
  const raw=Math.max((high-low)/3,1e-15),base=10**Math.floor(Math.log10(raw));
  const step=([1,2,2.5,5,10].find(n=>n>=raw/base)||10)*base;
  const first=Math.floor(low/step),last=Math.ceil(high/step);
  const min=first*step,max=last*step;
  const ticks=Array.from({length:last-first+1},(_,i)=>(first+i)*step);
  return {ticks,ratio:n=>(n-min)/(max-min||1)};
}
function legend(g,entries,paint,type){
  const slot=328/entries.length;
  entries.forEach((name,i)=>{
    const x=16+i*slot;
    if(type==='burndown'&&i===0)line(g,x,45,x+12,45,paint[i],{'stroke-width':2,'stroke-dasharray':'3 2'});
    else rect(g,x,42,10,6,paint[i],{rx:2});
    text(g,x+15,49,name,{width:slot-20,size:10,color:muted});
  });
}
function gridY(g,scale,y,left,right){
  for(const tick of scale.ticks){
    line(g,left,y(tick),right,y(tick),grid,{'stroke-dasharray':tick===0?'none':'2 3'});
    text(g,left-6,y(tick)+3,num(tick),{anchor:'end',color:muted,size:9,width:left-10});
  }
}
function categoryAxis(g,rows,x,y,width){
  const slots=Math.max(1,Math.min(7,rows.length)),step=Math.ceil(rows.length/slots);
  rows.forEach((row,i)=>{
    if(i%step===0)text(g,x(i),y,row[0],{size:9,color:muted,anchor:'middle',width:Math.min(57,width/slots-2)});
  });
}
function trace(g,rows,series,x,y,baseline,paint,options){
  let run=[];
  function flush(){
    if(!run.length)return;
    const coords=run.map(([px,py])=>px+','+py);
    if(options.area&&run.length>1)add(g,'path',{d:'M'+coords.join(' L')+' L'+run.at(-1)[0]+','+baseline+' L'+run[0][0]+','+baseline+' Z',fill:paint,'fill-opacity':.18});
    if(!options.dotsOnly&&run.length>1)add(g,'path',{d:'M'+coords.join(' L'),fill:'none',stroke:paint,'stroke-width':2.3,'stroke-linejoin':'round','stroke-dasharray':options.dashed?'5 3':'none'});
    for(const [px,py,row] of run){
      const dot=add(g,'circle',{cx:px,cy:py,r:options.dotsOnly?3.8:2.4,fill:paint,stroke:'#fff','stroke-width':.7});
      hint(dot,row[0]+' · '+options.name+' = '+row[series]);
    }
    run=[];
  }
  rows.forEach((row,i)=>{if(row[series]===null){flush();return;}run.push([x(i),y(row[series]),row]);});flush();
}
function cartesian(g,type,header,rows,paint){
  const left=46,right=343,top=64,bottom=181,width=right-left,height=bottom-top;
  const names=header.slice(1),values=rows.flatMap(r=>r.slice(1));
  let domain=values;
  if(type==='stacked')domain=rows.flatMap(r=>[r.slice(1).reduce((s,v)=>s+Math.max(0,v??0),0),r.slice(1).reduce((s,v)=>s+Math.min(0,v??0),0)]);
  const vertical=scale(domain),y=n=>bottom-height*vertical.ratio(n);
  const band=width/rows.length;
  const x=i=>left+band*(i+.5);
  legend(g,names,paint,type);gridY(g,vertical,y,left,right);
  if(type==='scatter'){
    const axis=scale(rows.map(row=>row[0]),false),pos=n=>left+width*axis.ratio(n);
    axis.ticks.forEach(v=>text(g,pos(v),bottom+14,num(v),{size:9,color:muted,anchor:'middle',width:53}));
    names.forEach((name,j)=>trace(g,rows,j+1,i=>pos(rows[i][0]),y,y(0),paint[j],{dotsOnly:true,name}));
  }else{
    categoryAxis(g,rows,x,bottom+15,width);
    if(['column','stacked','combo'].includes(type)){
      const grouped=type==='column',series=type==='combo'?1:names.length,bar=band*.72/(grouped?series:1);
      rows.forEach((row,i)=>{
        let positive=0,negative=0;
        for(let j=0;j<series;j++){
          const v=row[j+1];if(v===null)continue;
          const start=type==='stacked'?(v>=0?positive:negative):0;
          const barX=x(i)-band*.36+(grouped?j*bar:0);
          const mark=rect(g,barX,Math.min(y(start),y(start+v)),Math.max(.5,bar-.5),Math.abs(y(start+v)-y(start)),paint[j]);
          hint(mark,row[0]+' · '+names[j]+' = '+v);
          if(v>=0)positive+=v;else negative+=v;
        }
      });
    }
    if(['line','area','burndown','combo'].includes(type)){
      names.forEach((name,j)=>{
        if(type==='combo'&&j===0)return;
        trace(g,rows,j+1,x,y,y(0),paint[j],{area:type==='area',dashed:type==='burndown'&&j===0,name});
      });
    }
  }
  text(g,(left+right)/2,214,header[0],{anchor:'middle',color:muted,size:10,width:260});
}
function bars(g,header,rows,paint){
  const left=80,right=342,top=60,bottom=193,axis=scale(rows.flatMap(r=>r.slice(1)));
  const x=v=>left+(right-left)*axis.ratio(v),names=header.slice(1),band=(bottom-top)/rows.length;
  legend(g,names,paint,'bar');
  axis.ticks.forEach(v=>{
    line(g,x(v),top,x(v),bottom,grid,{'stroke-dasharray':v===0?'none':'2 3'});
    text(g,x(v),209,num(v),{anchor:'middle',size:9,color:muted,width:52});
  });
  rows.forEach((row,i)=>{
    const center=top+band*(i+.5),h=band*.75/names.length;
    text(g,left-6,center+3,row[0],{anchor:'end',size:Math.min(10,band*.8),width:left-15});
    names.forEach((name,j)=>{
      const v=row[j+1];if(v===null)return;
      const node=rect(g,Math.min(x(0),x(v)),center-band*.375+j*h,Math.abs(x(v)-x(0)),Math.max(.5,h-.5),paint[j]);hint(node,row[0]+' · '+name+' = '+v);
    });
  });
}
function pie(g,type,header,rows,paint){
  const total=rows.reduce((s,r)=>s+r[1],0),cx=93,cy=125,r=64,inner=type==='donut'?37:0;
  const point=(angle,radius)=>[cx+radius*Math.cos(angle),cy+radius*Math.sin(angle)].join(',');
  const nonzero=rows.filter(row=>row[1]>0).length;let angle=-Math.PI/2;
  if(total===0){add(g,'circle',{cx,cy,r,fill:'#edf0ed'});text(g,cx,cy+3,'No nonzero values',{anchor:'middle',size:11,color:muted});}
  rows.forEach((row,i)=>{
    const portion=total?row[1]/total:0,end=angle+2*Math.PI*portion;
    if(portion>0){
      let mark;
      if(nonzero===1)mark=add(g,'circle',{cx,cy,r,fill:paint[i]});
      else{
        const large=portion>.5?1:0;
        mark=add(g,'path',{d:'M'+cx+','+cy+' L'+point(angle,r)+' A'+r+','+r+' 0 '+large+' 1 '+point(end,r)+' Z',fill:paint[i],stroke:'#fff','stroke-width':1});
      }
      hint(mark,row[0]+' = '+row[1]);angle=end;
    }
    const step=Math.min(23,148/rows.length),yy=cy-(rows.length-1)*step/2+i*step;
    rect(g,173,yy-6,9,9,paint[i],{rx:2});text(g,188,yy+2,row[0],{width:105,size:11});
    text(g,342,yy+2,total?num(portion*100)+'%':'—',{anchor:'end',width:46,size:10,color:muted});
  });
  if(inner&&total){add(g,'circle',{cx,cy,r:inner,fill:'#fff'});text(g,cx,cy+4,num(total),{anchor:'middle',weight:700,size:17,width:66});}
  text(g,16,48,header[1],{size:10,color:muted,width:300});
}
function table(g,header,rows,paint,isHeat){
  const count=isHeat?rows.length:Math.min(8,rows.length),width=328/header.length;
  const top=47,body=69,h=Math.min(26,(rows.length>count?127:143)/count);
  rect(g,16,top,328,22,'#edf1ed');
  header.forEach((label,i)=>text(g,20+i*width,top+15,label,{width:width-8,size:10,weight:700}));
  const values=isHeat?rows.flatMap(r=>r.slice(1)).filter(Number.isFinite):[],lo=Math.min(...values),hi=Math.max(...values);
  rows.slice(0,count).forEach((row,i)=>{
    const yy=body+i*h;
    if(i%2)rect(g,16,yy,328,h,'#f6f8f6');
    row.forEach((v,j)=>{
      const colored=isHeat&&j>0&&v!==null;
      const fraction=hi===lo ? .5 : (v-lo)/(hi-lo);
      const opacity=colored ? .12+.75*fraction : 0;
      if(colored)rect(g,16+j*width,yy,width-1,Math.max(1,h-1),paint[0],{'fill-opacity':opacity});
      const background=colored?paint[0]:'#ffffff';
      const rgb=[1,3,5].map(pos=>255+(parseInt(background.slice(pos,pos+2),16)-255)*opacity);
      const luminance=rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
      const bright=luminance[0]*.2126+luminance[1]*.7152+luminance[2]*.0722;
      const node=text(g,20+j*width,yy+h/2+3,v===null?'—':String(v),{width:width-7,size:Math.min(10,h*.75),color:bright<.18?'#fff':ink});
      hint(node,String(v??'No value'));
    });
    line(g,16,yy+h,344,yy+h,'#e7ebe7');
  });
  if(rows.length>count)text(g,16,214,'Showing '+count+' of '+rows.length+' rows',{size:10,color:muted});
}
function kpi(g,header,rows,paint,formatValue){
  const [label,actual,target]=rows.at(-1);
  text(g,20,70,label,{size:14,color:muted,width:318});
  text(g,18,135,formatValue(actual,header[1]),{size:54,weight:700,color:paint[0],width:322});
  text(g,20,157,header[1],{size:10,color:muted,width:315});
  if(target!==undefined&&target!==null){
    line(g,20,173,340,173);text(g,20,197,header[2]+'  '+formatValue(target,header[2]),{size:12,width:180});
    const delta=actual-target;text(g,340,197,'Δ '+(delta>0?'+':'')+num(delta),{anchor:'end',weight:700,size:13,width:128});
  }
}
function sparkline(g,rows,paint){
  if(rows.length<2)return;
  const values=rows.map(r=>r[1]),min=Math.min(...values),max=Math.max(...values);
  const coords=values.map((n,i)=>[204+130*i/(values.length-1),87-26*(n-min)/(max-min||1)]);
  add(g,'polyline',{points:coords.map(p=>p.join(',')).join(' '),fill:'none',stroke:paint[1],'stroke-width':1.7});
  text(g,338,102,'Previous '+num(values.at(-2)),{size:9,anchor:'end'});
}
function stackedBars(g,header,rows,paint){
  const span=rows.flatMap(r=>[r.slice(1).reduce((s,v)=>s+Math.max(0,v||0),0),r.slice(1).reduce((s,v)=>s+Math.min(0,v||0),0)]);
  const axis=scale(span),x=v=>78+260*axis.ratio(v),band=123/rows.length;legend(g,header.slice(1),paint,'bar');
  rows.forEach(([label,...values],i)=>{
    let plus=0,minus=0;const y=62+i*band;
    text(g,73,y+band*.55,label,{anchor:'end',width:65,size:Math.min(9,band)});
    values.forEach((v,j)=>{if(v==null)return;const start=v>=0?plus:minus;if(v>=0)plus+=v;else minus+=v;
      hint(rect(g,Math.min(x(start),x(start+v)),y,Math.abs(x(start+v)-x(start)),band*.77,paint[j]),header[j+1]+' = '+num(v));});
  });axis.ticks.forEach(v=>text(g,x(v),203,num(v),{size:9,anchor:'middle'}));
}
function waterfall(g,header,rows,paint){
  let sum=0;
  const steps=rows.map(([label,delta])=>{const start=sum;sum+=delta;return {label,start,end:sum,delta};});
  steps.push({label:'Total',start:0,end:sum,delta:sum,total:true});
  const domain=scale(steps.flatMap(s=>[s.start,s.end])),top=62,bottom=179,left=45,right=342;
  const y=v=>bottom-(bottom-top)*domain.ratio(v),band=(right-left)/steps.length,x=i=>left+(i+.5)*band;
  legend(g,['Increase','Decrease','Total'],[paint[0],'#ba654d','#617187'],'waterfall');
  gridY(g,domain,y,left,right);
  steps.forEach((step,i)=>{
    if(i<steps.length-1)line(g,x(i)+band*.32,y(step.end),x(i+1)-band*.32,y(step.end),'#8a988e',{'stroke-dasharray':'2 2'});
    const node=rect(g,x(i)-band*.32,Math.min(y(step.start),y(step.end)),band*.64,Math.abs(y(step.end)-y(step.start)),step.total?'#617187':step.delta<0?'#ba654d':paint[0]);
    hint(node,step.label+' = '+step.delta+'; balance '+step.end);
  });
  categoryAxis(g,steps.map(s=>[s.label]),x,195,right-left);
  text(g,194,214,header[1],{anchor:'middle',size:10,color:muted,width:240});
}
export function chartDrawing(spec,item){
  const chart=spec.chart,data=item.chartData??chart.example,[header,...rows]=data;
  const g=svg('g',{'font-family':'Arial, sans-serif','data-chart-type':chart.type}),paint=colors(item.color);
  rect(g,1,1,358,222,'#fff',{rx:8,...fillPaint(item,'#fff'),stroke:item.outlineColor??'#b8c5bc','stroke-width':1.5});
  rect(g,15,15,4,15,paint[0],{rx:2});
  text(g,26,28,item.labels[0],{size:16,weight:700,width:316});
  if(!rows.length){text(g,180,118,'No matching records',{anchor:'middle',size:14});return g;}
  const options=item.chartOptions||{};
  const overrides=Object.fromEntries((options.seriesFormats||'').split('\n').map(s=>s.split('=').map(v=>v.trim())).filter(parts=>parts.length===2));
  const formatValue=(n,name)=>{
    const style=Object.hasOwn(overrides,name)?overrides[name]:options.format;
    if(style==='Currency')return '$'+num(n);
    if(style==='Percent')return num(n*100)+'%';
    if(style==='Units')return num(n)+' '+(options.unit||'');
    return num(n);
  };
  if(advancedChart(chart.type,g,header,rows,paint,options,{text,rect,line,add,hint,num,table}))return g;
  let paintRows=rows,type=chart.type;
  if(['bar','column','stacked'].includes(type)){
    const layout=options.layout||(type==='stacked'?'Stacked':'Grouped');
    if(layout==='100% stacked')paintRows=rows.map(([k,...values])=>{
      const sum=values.reduce((s,n)=>s+Math.abs(n||0),0);return [k,...values.map(n=>n==null?null:sum?100*n/sum:0)];
    });
    if(type==='bar'&&layout!=='Grouped')type='horizontal-stack';
    if(!['bar','horizontal-stack'].includes(type))type=layout==='Grouped'?'column':'stacked';
  }
  const yNames=header.slice(1),formats=yNames.map(h=>Object.hasOwn(overrides,h)?overrides[h]:options.format);
  const showPercent=options.layout==='100% stacked';
  const before=new Set(g.children);
  switch(type){
    case 'horizontal-stack':stackedBars(g,header,paintRows,paint);break;
    case 'bar':bars(g,header,rows,paint);break;
    case 'pie':case 'donut':pie(g,chart.type,header,rows,paint);break;
    case 'table':case 'heatmap':table(g,header,rows,paint,chart.type==='heatmap');break;
    case 'kpi':kpi(g,header,rows,paint,formatValue);sparkline(g,rows,paint);break;
    case 'waterfall':waterfall(g,header,rows,paint);break;
    default:cartesian(g,type,header,paintRows,paint);
  }
  if(showPercent||formats[0]&&formats.every(v=>v===formats[0])){
    const horizontal=type==='bar'||type==='horizontal-stack';
    for(const label of g.querySelectorAll('text')){
      if(before.has(label))continue;
      const axis=horizontal?Number(label.getAttribute('y'))===209||Number(label.getAttribute('y'))===203:label.getAttribute('text-anchor')==='end'&&Number(label.getAttribute('x'))===40;
      if(!axis||!/^[-+.\d,eE]+$/.test(label.textContent))continue;
      const value=Number(label.textContent.replaceAll(',',''));
      if(Number.isFinite(value))label.textContent=showPercent?num(value)+'%':formatValue(value,yNames[0]);
    }
  }
  if(options.format||options.seriesFormats){
    for(const node of g.querySelectorAll('title')){
      const m=node.textContent.match(/^(.*? · )?(.+?) = (-?[\d.eE+-]+)$/);
      if(m)node.textContent=(m[1]||'')+m[2]+' = '+formatValue(Number(m[3]),m[2]);
    }
  }
  return g;
}
