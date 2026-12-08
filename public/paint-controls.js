import {el,run} from './dialog.js';
import {brushKind,inkOpacity,supportsFill,symbolBody} from './paint.js';
import {definition} from './symbols.js';

function separateOutline(item){
  return item.kind==='note'||!!definition(item.symbolId)?.chart;
}
// Chart series keep their accent when the card border changes.
export function targetPaint(item,patch){
  if(!Object.hasOwn(patch,'lineColor'))return patch;
  return {[separateOutline(item)?'outlineColor':'color']:patch.lineColor};
}
function fillDefault(item){
  if(item.kind==='note')return item.color;
  if(item.kind==='symbol'){
    const spec=definition(item.symbolId);
    if(spec?.chart)return '#ffffff';
    if(spec?.fillBody==='solid')return item.color;
  }
  if(item.connector==='balloon')return '#ffffff';
  if(['call','composition'].includes(item.connector))return item.color;
  return 'none';
}

// Every control edits just one property. A mixed selection keeps all its other values.
export function paintControls(parent,items,{preview,apply,cancel}){
  if(!items.length)return;
  const strip=el('div','paint-controls');
  const all=fn=>items.every(fn);
  const values=fn=>{
    const first=fn(items[0]);return {first,mixed:items.some(o=>fn(o)!==first)};
  };
  function bind(input,patch,readout){
    input.oninput=()=>{readout?.();preview(patch());};
    input.onchange=()=>run(()=>apply(patch(),input.getAttribute('aria-label')));
    input.onblur=cancel;input.addEventListener('pointercancel',cancel);
  }
  function control(name,input,extra){
    input.setAttribute('aria-label',name);
    const label=el('label','paint-control'),caption=el('span','paint-caption',name);
    if(extra)caption.append(extra);
    label.append(caption,input);strip.append(label);
  }
  function slider(name,key,read,min,max,step,unit,factor=1){
    const {first,mixed}=values(read),input=el('input'),out=el('output');
    input.type='range';input.min=Math.min(min,first*factor);input.max=Math.max(max,first*factor);input.step=step;
    input.value=Number((first*factor).toFixed(3));
    out.textContent=mixed?'Mixed':input.value+unit;
    input.setAttribute('aria-valuetext',out.textContent);control(name,input,out);
    bind(input,()=>({[key]:input.valueAsNumber/factor}),()=>{
      out.textContent=input.value+unit;input.setAttribute('aria-valuetext',out.textContent);
    });
  }
  function color(name,key,read,fallback){
    const {first,mixed}=values(read),input=el('input');input.type='color';
    input.value=first==='none'||!first?fallback:first;control(name,input,mixed?el('small','','Mixed'):null);
    bind(input,()=>({[key]:input.value}));return input;
  }
  if(all(o=>brushKind(o.kind))){
    slider(all(o=>o.kind==='marker')?'Highlighter thickness':'Pen thickness','weight',o=>o.weight??3,.5,all(o=>o.kind==='stroke')?32:80,.5,' px');
    slider('Ink opacity','strokeOpacity',inkOpacity,0,100,1,'%',100);
  }
  if(all(o=>brushKind(o.kind)||['rect','ellipse','arrow','symbol','wire','note'].includes(o.kind))){
    color(all(o=>brushKind(o.kind))?'Ink color':'Line color','lineColor',
      o=>separateOutline(o)?o.outlineColor||(o.kind==='note'?null:'#b8c5bc'):o.color,'#243a31');
  }
  if(all(supportsFill)){
    const background=all(o=>{
      const spec=definition(o.symbolId);
      return spec&&(spec.chart||!spec.route&&!symbolBody(spec));
    });
    const fillInput=color(background?'Background color':'Fill color','fillColor',o=>o.fillColor??fillDefault(o),'#b7d6bf');
    const select=el('select');
    const mode=values(o=>o.fillColor===undefined?'default':o.fillColor==='none'?'none':'color');
    const defaultName=all(o=>fillDefault(o)==='none')?'Default (no fill)':'Default';
    for(const [id,name] of [['default',defaultName],['none','No fill'],['color','Color']])select.append(new Option(name,id));
    const noFill=all(o=>(o.fillColor??fillDefault(o))==='none');
    if(noFill)fillInput.parentElement.classList.add('unfilled');
    fillInput.title=noFill?'Choose a color to fill this shape':'Choose a fill color';
    if(mode.mixed){const opt=new Option('Mixed','mixed');opt.disabled=true;select.append(opt);}
    select.value=mode.mixed?'mixed':mode.first;
    select.onchange=()=>run(()=>apply({fillColor:select.value==='default'?undefined:select.value==='none'?'none':fillInput.value},'Fill mode'));
    control('Fill mode',select);
    slider('Fill opacity','fillOpacity',o=>o.fillOpacity??1,0,100,1,'%',100);
  }
  if(strip.childElementCount)parent.append(strip);
}
