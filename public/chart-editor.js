import {validateOptions,selectedValues} from './analytics.js';
import {importChartFile} from './chart-file-import.js';
import {svg} from './art.js';
import {dialog,el,field,button,close,run} from './dialog.js';
import {chartDrawing} from './charts.js';
import {chartText,readChartText} from './chart-data.js';

export function editChart(spec,item,save){
  const panel=dialog('Edit '+spec.name.toLowerCase());panel.className='chart-editor';
  const title=field(panel,'Chart title','text',item.labels[0]);title.maxLength=120;
  const options={...item.chartOptions};
  const settings=el('details','chart-settings');const summary=el('summary','','Display and filtering');settings.append(summary);panel.append(settings);
  const choices=(key,name,list)=>{
    const label=el('label','field',name),select=el('select');
    select.setAttribute('aria-label',name);list.forEach(v=>select.append(new Option(v,v)));select.value=options[key]||list[0];
    select.onchange=()=>{options[key]=select.value;refresh();};label.append(select);settings.append(label);
  };
  const setting=(key,name,multi=false)=>{
    const input=field(settings,name,multi?'textarea':'text',options[key]||'');input.maxLength=512;
    input.oninput=()=>{options[key]=input.value;refresh();};return input;
  };
  for(const args of spec.chart.options||[])choices(...args);
  setting('filterGroup','Shared filter group (optional)');
  const kind=spec.chart.type;
  const listChoice=(key,name)=>{
    const label=el('label','field',name),select=el('select');select.setAttribute('aria-label',name);label.append(select);settings.append(label);
    if(key==='selected'){select.multiple=true;select.size=4;}
    select.onchange=()=>{
      options[key]=select.value;
      if(key==='selected'){
        const values=[...select.selectedOptions].map(o=>o.value).filter(Boolean);
        options.selected=values[0]||'';options.selectedValues=JSON.stringify(values);
      }
      refresh();
    };
    return (rows)=>{const names=[...new Set(rows.slice(1).map(r=>String(r[0])))];
      select.replaceChildren(new Option('All',''),...names.map(v=>new Option(v,v)));
      if(key==='selected'){
        const values=selectedValues(options).filter(v=>names.includes(v));
        options.selected=values[0]||'';options.selectedValues=JSON.stringify(values);
        for(const o of select.options)o.selected=values.length?values.includes(o.value):o.value==='';
      }else{if(!names.includes(options[key]))delete options[key];select.value=options[key]||'';}
    };
  };
  const refreshChoices=kind==='slicer'?listChoice('selected','Selected value'):kind==='tree'?listChoice('branch','Drill into group'):null;
  if(kind==='slicer')setting('states','Qlik states · Value=Possible, Alternative or Excluded, one per line',true);
  if(kind==='histogram'){setting('binWidth','Bin width (blank for automatic)');setting('edges','Explicit bin edges, comma-separated');}
  if(kind==='gauge'){setting('warning','Warning threshold');setting('critical','Critical threshold');}
  if(kind==='control'){setting('lowerSpec','Lower specification limit');setting('upperSpec','Upper specification limit');}
  if(!spec.chart.roles){choices('format','Number format',['Number','Currency','Percent','Units']);setting('unit','Unit suffix');setting('seriesFormats','Series formats · Heading=Currency, Percent, Units or Number',true);}
  const preview=svg('svg',{viewBox:'0 0 360 224',role:'img','aria-label':'Chart preview'});
  preview.classList.add('chart-preview');panel.append(preview);
  const tabs=el('div','chart-tabs');panel.append(tabs);
  const gridBtn=button('Data grid',null,()=>switchMode('grid'),'secondary');
  const pasteBtn=button('Paste CSV or TSV',null,()=>switchMode('paste'),'secondary');
  const picker=el('input');picker.type='file';picker.accept='.xlsx,.csv';picker.hidden=true;
  picker.setAttribute('aria-label','Chart data file');
  const fileBtn=button('Import file…','up',()=>picker.click(),'secondary');
  fileBtn.dataset.importFile='';
  picker.onchange=()=>{
    const file=picker.files[0];picker.value='';
    if(file)importChartFile(panel,spec,{...item,labels:[title.value]},file,rows=>{
      draft=rows.map(row=>row.map(value=>String(value??'')));mode='grid';render();refresh();
    });
  };
  tabs.append(gridBtn,pasteBtn,fileBtn,picker);
  const body=el('div','chart-data-body'),guide=el('p','chart-guide',spec.chart.guide);
  const error=el('p','chart-invalid');error.setAttribute('aria-live','polite');
  panel.append(guide,body,error);
  let saving=false;
  const controls=el('div','row'),submit=button('Save chart','check',async()=>{
    if(saving)return;
    const rows=readChartText(source(),spec.chart);
    validateOptions(spec.chart,options,rows);
    saving=true;submit.disabled=true;
    try{await save({labels:[title.value.trim()],chartData:rows,chartOptions:{...options}});close();}
    finally{saving=false;if(panel.isConnected)refresh();}
  },'primary');
  controls.append(submit,button('Cancel',null,close));panel.append(controls);
  let draft=(item.chartData??spec.chart.example).map(row=>row.map(v=>String(v??'')));
  let mode='grid',paste=null;
  const [minCols,maxCols,maxRows]=spec.chart.limits;
  const source=()=>mode==='paste'?paste.value:chartText(draft);
  function refresh(){
    try{
      const rows=readChartText(source(),spec.chart);
      refreshChoices?.(rows);validateOptions(spec.chart,options,rows);
      preview.replaceChildren(chartDrawing(spec,{...item,labels:[title.value],chartData:rows,chartOptions:options}));
      error.textContent='';submit.disabled=saving;
    }catch(e){
      error.textContent=e.message;submit.disabled=true;
      preview.replaceChildren();
      const note=svg('text',{x:180,y:112,'text-anchor':'middle','font-size':13,fill:'#53645a'});
      note.textContent='Correct the data to preview this chart.';preview.append(note);
    }
  }
  function switchMode(next){
    if(mode===next)return;
    if(mode==='paste'){
      const parsed=readChartText(paste.value,spec.chart);
      draft=parsed.map(row=>row.map(v=>String(v??'')));
    }
    mode=next;render();refresh();
  }
  function renderGrid(){
    const scroll=el('div','chart-grid-scroll'),table=el('table','chart-grid');
    const head=el('thead'),tbody=el('tbody');
    table.setAttribute('aria-label','Chart data');table.append(head,tbody);
    draft.forEach((row,i)=>{
      const tr=el('tr');
      row.forEach((value,j)=>{
        const cell=el(i===0?'th':'td'),input=el('input');
        input.type='text';input.value=value;input.maxLength=i===0?100:160;
        input.setAttribute('aria-label',i===0?'Column '+(j+1)+' heading':'Row '+i+', column '+(j+1));
        input.oninput=()=>{draft[i][j]=input.value;refresh();};cell.append(input);tr.append(cell);
      });
      const action=el(i===0?'th':'td');
      if(i>0){
        const remove=button('Remove row '+i,'close',()=>{draft.splice(i,1);render();refresh();},'flat',true);
        remove.disabled=draft.length<=2;action.append(remove);
      }
      tr.append(action);(i===0?head:tbody).append(tr);
    });
    scroll.append(table);body.append(scroll);
    const ops=el('div','chart-grid-actions');
    if(maxRows>1){
      const row=button('Add row','plus',()=>{
        draft.push(Array(draft[0].length).fill(''));render();refresh();
        body.querySelector('tbody tr:last-child input')?.focus();
      },'quiet');
      row.disabled=draft.length-1>=maxRows;ops.append(row);
    }
    if(minCols<maxCols){
      const col=button('Add column','plus',()=>{
        draft.forEach((r,i)=>spec.chart.optionalGroup?r.unshift(i===0?'Group':'All'):r.push(i===0?'Series '+r.length:''));render();refresh();
        body.querySelector('thead th:nth-last-child(2) input')?.select();
      },'quiet');
      col.disabled=draft[0].length>=maxCols;
      const remove=button(spec.chart.optionalGroup?'Remove grouping column':'Remove last column','minus',()=>{draft.forEach(r=>spec.chart.optionalGroup?r.shift():r.pop());render();refresh();},'quiet');
      remove.disabled=draft[0].length<=minCols;ops.append(col,remove);
    }
    body.append(ops);
  }
  function render(){
    gridBtn.setAttribute('aria-pressed',String(mode==='grid'));pasteBtn.setAttribute('aria-pressed',String(mode==='paste'));
    body.replaceChildren();
    if(mode==='paste'){
      paste=field(body,'Data including column headings','textarea',chartText(draft));
      paste.rows=7;paste.maxLength=90000;paste.spellcheck=false;paste.oninput=refresh;paste.focus();
    }else renderGrid();
  }
  title.oninput=refresh;render();refresh();
}
