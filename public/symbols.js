import {fillPaint,symbolBody} from './paint.js';
import {styledConnector} from './connectors.js';
import {localCoords} from './routes.js';
import {validateOptions} from './analytics.js';
import {svg} from './art.js';
import {chartDrawing,chartWidth,chartHeight} from './charts.js';
import {validateRows} from './chart-data.js';

const symbols=new Map();
const anchors=new Set(['top','left','right','bottom']);
export const categories=['Electrical engineering','Electronics engineering','Mechanical engineering','Flowcharts','UML','Dashboard charts'];
export const catalog=()=>[...symbols.values()];
export const definition=id=>symbols.get(id);
export const knownAnchor=side=>anchors.has(side)||!!localCoords(side)||(/^pin-user-[a-zA-Z0-9_-]{1,22}$/.test(side));
export function installSymbols(entries){
  for(const entry of entries){
    symbols.set(entry.id,entry);
    for(const name of Object.keys(entry.ports))anchors.add('pin-'+name);
  }
}
export async function loadSymbols(){
  const response=await fetch(new URL('./symbols.json',import.meta.url));
  if(!response.ok)throw Error('Could not open the shape library. Reload Chalkline to try again.');
  installSymbols(await response.json());
}
function pins(item){
  const result=[],ids=new Set();
  for(const side of [1,2]){
    const lines=(item.labels[side]||'').trim().split(/\n/).filter(s=>s.trim());
    if(lines.length>24)throw Error('Use at most 24 pins per side.');
    lines.forEach((line,i)=>{
      const [,id,name]=line.trim().match(/^(\S+)(?:\s+(.*))?$/);
      if(!/^[a-zA-Z0-9_-]{1,22}$/.test(id)||ids.has(id))throw Error('Give every pin a unique permanent ID, followed by its display name.');
      ids.add(id);result.push({id,name:name||id,x:side===1?0:100,y:(i+1)*76/(lines.length+1)+2});
    });
  }
  return result;
}
export function symbolPorts(item){
  const spec=definition(item.symbolId);
  if(!spec)return {};
  const ports={};
  const locations=spec.pins?Object.fromEntries(pins(item).map(p=>['user-'+p.id,[p.x,p.y]])):spec.ports;
  for(const [name,[x,y]] of Object.entries(locations)){
    let u=x/100,v=y/80;
    for(let i=0;i<(item.turns||0);i++)[u,v]=[1-v,u];
    ports['pin-'+name]=[u,v];
  }
  return ports;
}
export function rotateSymbol(item){
  return {...item,x:item.x+(item.w-item.h)/2,y:item.y+(item.h-item.w)/2,
    w:item.h,h:item.w,turns:((item.turns||0)+1)%4};
}
export function validateSymbol(item){
  const spec=definition(item.symbolId);
  if(!spec || !Number.isInteger(item.turns??0) || (item.turns??0)<0 || (item.turns??0)>3 ||
    !Array.isArray(item.labels) || item.labels.length!==spec.fields.length ||
    item.labels.some(label=>typeof label!=='string'||label.length>512))throw Error('Invalid library shape or label.');
  if(spec.pins)pins(item);
  if(spec.dynamic==='load'&&item.labels.slice(0,2).some(s=>!s.trim()||!Number.isFinite(Number(s))))throw Error('Enter numeric load intensities.');
  if(spec.chart){
    validateOptions(spec.chart,item.chartOptions,item.chartData);
    if(item.labels[0].length>120)throw Error('Use a chart title of 120 characters or fewer.');
    validateRows(spec.chart,item.chartData);
  }
  else if(item.chartData!==undefined)throw Error('Chart data requires a dashboard chart.');
}
const transforms=['','matrix(0 .8 -1.25 0 100 0)','matrix(-1 0 0 -1 100 80)','matrix(0 -.8 1.25 0 0 80)'];
let measure;
function addLabel(group,value,box){
  if(!value)return;
  measure??=document.createElement('canvas').getContext('2d');
  const [x,y,w,h]=box;
  // Preserve explicit line breaks in compartments. Fit additional lines to the available box.
  const rows=[];
  const size=Math.min(12,h*.86);
  measure.font=size+'px Arial';
  for(const paragraph of value.split('\n')){
    let line='';
    for(const word of paragraph.split(/\s+/)){
      const next=line?line+' '+word:word;
      if(line&&measure.measureText(next).width>w){rows.push(line);line=word;}else line=next;
    }
    rows.push(line);
  }
  const step=Math.min(size*1.18,h/rows.length),font=Math.min(size,step*.88);
  measure.font=font+'px Arial';
  rows.forEach((line,i)=>{
    if(!line)return;
    const node=svg('text',{x:x+w/2,y:y+(h-step*rows.length)/2+step*(i+.5)+font*.34,
      'font-size':font,'text-anchor':'middle','font-family':'Arial, sans-serif',fill:'currentColor'});
    if(measure.measureText(line).width>w){node.setAttribute('textLength',w);node.setAttribute('lengthAdjust','spacingAndGlyphs');}
    node.textContent=line;group.append(node);
  });
}
export function symbolDrawing(item){
  const root=svg('g',{transform:'scale('+item.w/100+' '+item.h/80+')',color:item.color});
  const spec=definition(item.symbolId);
  if(!spec)return root;
  const body=svg('g',item.turns?{transform:transforms[item.turns]}:{});
  if(spec.route){
    const self=spec.route==='self',d=spec.route==='vertical'?[28,53]:[73,29];
    const icon={x:0,y:0,w:self?62:d[0],h:self?40:d[1],points:self?[[0,0],[1,0],[1,1],[0,1]]:[[0,1],[1,0]],connector:self?'call':spec.route,color:item.color,weight:2,edgeLabels:['',spec.routeLabel||(['dimension','horizontal','vertical'].includes(spec.route)?'12':''),'']};
    const line=styledConnector(icon);line.setAttribute('transform','translate(15 14)');body.append(line);root.append(body);return root;
  }
  if(spec.chart){
    const frame=svg('g',{transform:'scale('+100/chartWidth+' '+80/chartHeight+')'});
    frame.append(chartDrawing(spec,item));body.append(frame);root.append(body);return root;
  }
  const solid=spec.fillBody==='solid',styled=item.fillColor!==undefined||item.fillOpacity!==undefined;
  if(styled&&!solid&&item.fillColor&&item.fillColor!=='none'){
    const d=symbolBody(spec);
    body.append(d?svg('path',{d,...fillPaint(item),'fill-rule':'evenodd'}):svg('rect',{width:100,height:80,rx:2,...fillPaint(item)}));
  }
  if(spec.path&&!spec.dynamic)body.append(svg('path',{d:spec.path,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round'}));
  if(spec.filled){
    const paint=solid&&styled?{...fillPaint(item,'currentColor'),stroke:'currentColor','stroke-width':1.5}:{fill:'currentColor'};
    body.append(svg('path',{d:spec.filled,...paint}));
  }
  for(const [x,y,size,label] of spec.glyphs||[]){
    const node=svg('text',{x,y,'font-size':size,'text-anchor':'middle','font-family':'Arial, sans-serif',fill:'currentColor'});
    node.textContent=label;body.append(node);
  }
  if(spec.pins){
    const source=item.labels.some(Boolean)?item:{...item,labels:spec.fields.map(f=>f[1])};
    for(const p of pins(source)){
      const left=p.x===0;
      body.append(svg('line',{x1:p.x,x2:left?17:83,y1:p.y,y2:p.y,stroke:'currentColor','stroke-width':1.4}));
      addLabel(body,p.name,[left?18:58,p.y-3.5,24,7]);
    }
    addLabel(body,item.labels[0],spec.fields[0][2]);
  }else if(spec.dynamic==='load'){
    const [a,b]=item.labels.slice(0,2).map(Number),scale=Math.max(Math.abs(a),Math.abs(b),1);
    const mixed=a*b<0,baseline=mixed?39:(a<0||b<0?12:59),amp=mixed?25:43;
    const d=(x,y)=>x+','+y;
    for(let i=0;i<=8;i++){
      const x=5+90*i/8,val=a+(b-a)*i/8,top=baseline-amp*val/scale,sign=Math.sign(val);
      body.append(svg('path',{d:'M'+d(x,top)+'V'+baseline+(sign?'m-2,'+(-4*sign)+'l2,'+(4*sign)+' 2,'+(-4*sign):''),stroke:'currentColor',fill:'none'}));
    }
    body.append(svg('line',{x1:5,x2:95,y1:baseline-amp*a/scale,y2:baseline-amp*b/scale,stroke:'currentColor'}));
    addLabel(body,a+' → '+b+' '+item.labels[2],[2,65,96,13]);
  }else spec.fields.forEach((field,i)=>addLabel(body,item.labels[i],field[2]));
  root.append(body);return root;
}
