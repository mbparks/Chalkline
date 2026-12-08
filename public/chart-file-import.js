import {el,button} from './dialog.js';
import {svg} from './art.js';
import {chartDrawing} from './charts.js';
import {defaultMapping,maxFileBytes} from './import-source.js';

function reader(){
  const worker=new Worker(new URL('./import-worker.js',import.meta.url),{type:'module'});
  let sequence=0;
  const pending=new Map();
  function fail(message){
    for(const {reject} of pending.values())reject(Error(message));
    pending.clear();
  }
  worker.onmessage=({data})=>{
    const job=pending.get(data.id);if(!job)return;pending.delete(data.id);
    if(data.error)job.reject(Error(data.error));else job.resolve(data.result);
  };
  worker.onerror=()=>fail('The file reader could not start. Reload Chalkline and try again.');
  return {
    ask(action,args={},transfer=[]){
      const id=++sequence;
      return new Promise((resolve,reject)=>{
        pending.set(id,{resolve,reject});worker.postMessage({id,action,...args},transfer);
      });
    },
    close(){worker.terminate();fail('Import closed.');}
  };
}
function labeled(parent,name,node){
  const label=el('label','field',name);node.setAttribute('aria-label',name);
  label.append(node);parent.append(label);return node;
}
function numberInput(parent,label){
  const input=el('input');input.type='number';input.min=1;input.step=1;
  return labeled(parent,label,input);
}
function columnRole(chart,index,width){
  if(chart.roles)return chart.example[0][index+(chart.optionalGroup&&width===chart.limits[0]?1:0)];
  if(chart.type==='table')return 'Column '+(index+1);
  if(chart.type==='scatter')return index===0?'X values':'Y series '+index;
  if(index===0)return chart.type==='burndown'?'Period':'Category';
  if(chart.type==='burndown')return index===1?'Ideal remaining':'Actual remaining';
  if(chart.type==='combo')return index===1?'Bar values':'Line values';
  if(chart.type==='kpi')return index===1?'Actual':'Target';
  if(chart.type==='waterfall')return 'Change';
  return chart.limits[1]===2?'Values':'Series '+index;
}
export function importChartFile(panel,spec,item,file,onUse){
  const modal=panel.closest('dialog'),heading=modal.querySelector('h2'),previous=heading.textContent;
  const page=el('section','file-import'),filename=el('p','file-name',file.name);
  const settings=el('div','file-settings'),range=el('div','file-range'),mapping=el('div','file-mapping');
  const info=el('p','file-info'),error=el('p','chart-invalid');error.setAttribute('role','alert');
  const preview=svg('svg',{viewBox:'0 0 360 224',role:'img','aria-label':'Imported chart preview'});
  preview.classList.add('chart-preview');preview.setAttribute('hidden','');
  const actions=el('div','row'),apply=button('Use data','check',()=>{
    if(!sample)return;
    const rows=sample;finish(true);onUse(rows);
  },'primary');
  const back=button('Back to editor',null,()=>finish(true));
  apply.disabled=true;actions.append(apply,back);
  page.append(filename,settings,range,mapping,info,error,preview,actions);
  panel.after(page);panel.hidden=true;heading.textContent='Import chart data';back.focus();

  let io=null,dead=false,version=0,sample=null,sheet='',bounds=null,available=[],selected=[];
  const chart=spec.chart,[minCols,maxCols,maxRows]=chart.limits;
  const sheetSelect=labeled(settings,'Worksheet',el('select'));
  const header=numberInput(range,'Header row (optional)'),start=numberInput(range,'First data row'),count=numberInput(range,'Rows to sample');
  settings.hidden=true;range.hidden=true;
  function cancel(e){e.preventDefault();finish(true);}
  function closed(){finish(false);}
  function finish(restore){
    if(dead)return;dead=true;version++;io?.close();
    modal.removeEventListener('cancel',cancel);modal.removeEventListener('close',closed);
    page.remove();panel.hidden=false;
    if(restore&&panel.isConnected){heading.textContent=previous;panel.querySelector('[data-import-file]')?.focus();}
  }
  modal.addEventListener('cancel',cancel);modal.addEventListener('close',closed);
  const active=n=>!dead&&n===version;
  function invalidate(message=''){
    sample=null;apply.disabled=true;preview.replaceChildren();preview.setAttribute('hidden','');
    error.textContent='';info.textContent=message;return ++version;
  }
  function failed(n,e){if(active(n)){error.textContent=e.message;info.textContent='';}}
  function rowSettings(){
    return {header:header.value===''?null:header.valueAsNumber-1,start:start.valueAsNumber-1,count:count.valueAsNumber};
  }
  async function previewSelection(){
    const n=invalidate(),r=rowSettings();
    try{
      const rows=await io.ask('sample',{sheet,chart,range:{...r,columns:selected}});
      if(!active(n))return;
      preview.replaceChildren(chartDrawing(spec,{...item,chartData:rows}));preview.removeAttribute('hidden');
      info.textContent=(rows.length-1)+' data '+(rows.length===2?'row':'rows')+' from worksheet rows '+(r.start+1)+'–'+(r.start+r.count)+' of '+(bounds.last+1)+'.';
      sample=rows;apply.disabled=false;
    }catch(e){failed(n,e);}
  }
  function drawMapping(){
    mapping.replaceChildren();
    const group=el('div','file-columns'),ops=el('div','chart-grid-actions');mapping.append(group,ops);
    selected.forEach((value,i)=>{
      const select=labeled(group,columnRole(chart,i,selected.length),el('select'));
      for(const col of available){
        const label=col.title&&col.title!==col.letter?col.letter+' · '+col.title:col.letter;
        select.append(new Option(label,String(col.index)));
      }
      select.value=String(value);
      select.onchange=()=>{selected[i]=Number(select.value);previewSelection();};
    });
    if(minCols!==maxCols){
      const add=button('Add source column','plus',()=>{
        const next=available.find(col=>!selected.includes(col.index));
        if(next){if(chart.optionalGroup)selected.unshift(next.index);else selected.push(next.index);drawMapping();previewSelection();}
      },'quiet');
      add.disabled=selected.length>=maxCols||!available.some(col=>!selected.includes(col.index));
      const remove=button(chart.optionalGroup?'Remove grouping column':'Remove last source column','minus',()=>{
        if(chart.optionalGroup)selected.shift();else selected.pop();drawMapping();previewSelection();
      },'quiet');
      remove.disabled=selected.length<=minCols;ops.append(add,remove);
    }
  }
  async function loadColumns(reset){
    const n=invalidate(),r=rowSettings();
    try{
      if(!Number.isInteger(r.start)||r.start<0||r.start>bounds.last)throw Error('Choose a first data row inside the worksheet.');
      if(r.header!==null&&(!Number.isInteger(r.header)||r.header<0||r.header>=r.start))throw Error('Choose a header row before the first data row, or leave it blank.');
      const cols=await io.ask('columns',{sheet,header:r.header,start:r.start});
      if(!active(n))return;
      available=cols;
      if(reset||!selected.length)selected=defaultMapping(cols,chart);
      drawMapping();await previewSelection();
    }catch(e){failed(n,e);}
  }
  function adjustCount(){
    const remaining=bounds.last+2-Number(start.value);
    count.max=String(Math.max(1,Math.min(maxRows,remaining)));
    count.value=String(Math.min(Number(count.max),Math.max(1,Number(count.value)||maxRows)));
  }
  async function selectSheet(){
    const n=invalidate('Reading worksheet…');
    sheet=sheetSelect.value;bounds=null;available=[];selected=[];mapping.replaceChildren();range.hidden=true;
    try{
      const result=await io.ask('bounds',{sheet});
      if(!active(n))return;bounds=result;
      if(bounds.last<0)throw Error('This worksheet is empty. Choose another sheet.');
      const single=bounds.first===bounds.last;
      header.value=single?'':String(bounds.first+1);header.max=String(bounds.last+1);
      start.value=String(bounds.first+(single?1:2));start.max=String(bounds.last+1);
      count.value=String(maxRows);adjustCount();range.hidden=false;
      await loadColumns(true);
    }catch(e){failed(n,e);}
  }
  sheetSelect.onchange=selectSheet;
  header.oninput=()=>{
    if(!bounds)return;
    if(header.value==='')start.value=String(bounds.first+1);
    else if(Number.isInteger(header.valueAsNumber))start.value=String(header.valueAsNumber+1);
    adjustCount();loadColumns(false);
  };
  start.oninput=()=>{if(bounds){adjustCount();loadColumns(false);}};
  count.oninput=()=>{if(bounds)loadColumns(false);};
  (async()=>{
    const n=invalidate('Reading file on this device…');
    try{
      if(!file.size||file.size>maxFileBytes)throw Error('Choose a nonempty CSV or XLSX file up to 10 MiB.');
      io=reader();
      const bytes=await file.arrayBuffer();if(!active(n))return;
      const {names,initial}=await io.ask('open',{name:file.name,bytes},[bytes]);if(!active(n))return;
      for(const name of names)sheetSelect.append(new Option(name,name));
      sheetSelect.value=initial;settings.hidden=!/\.xlsx$/i.test(file.name);await selectSheet();
    }catch(e){failed(n,e);}
  })();
}
