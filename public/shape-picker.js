import {catalog,categories,symbolDrawing} from './symbols.js';
import {dialog,el,field,button,run,close} from './dialog.js';
import {svg} from './art.js';

let category='All';
export function chooseShape(pick){
  const panel=dialog('Shape library');
  panel.className='shape-library';
  const search=field(panel,'Search shapes','search');
  search.placeholder='Name or keyword';
  const label=el('label','field','Category'),select=el('select');
  select.setAttribute('aria-label','Category');
  for(const name of ['All',...categories])select.append(new Option(name,name));
  select.value=category;label.append(select);panel.append(label);
  const count=el('div','shape-count');count.setAttribute('role','status');
  const results=el('div','shape-results');panel.append(count,results);
  function render(){
    const terms=search.value.trim().toLowerCase().split(/\s+/);
    const matches=catalog().filter(spec=>{
      const text=[spec.name,spec.category,spec.keywords||''].join(' ').toLowerCase();
      return (category==='All'||spec.category===category)&&terms.every(term=>text.includes(term));
    });
    results.replaceChildren();
    count.textContent=matches.length===0?'No matching shapes.':matches.length+(matches.length===1?' shape':' shapes');
    for(const group of categories){
      const members=matches.filter(spec=>spec.category===group);
      if(!members.length)continue;
      const heading=el('h3','',group),grid=el('div','shape-grid');results.append(heading,grid);
      for(const spec of members){
        const option=button(spec.name,null,()=>{close();pick(spec);},'shape-option');
        const preview=svg('svg',{viewBox:'-4 -4 108 88','aria-hidden':'true'});
        preview.append(symbolDrawing({symbolId:spec.id,w:100,h:80,color:'#24543f',labels:spec.fields.map(field=>spec.chart||spec.dynamic||spec.pins?field[1]:'')}));
        option.prepend(preview);grid.append(option);
      }
    }
    results.scrollTop=0;
  }
  select.onchange=()=>{category=select.value;render();};search.oninput=render;
  render();search.focus();
}

export function editLabels(spec,item,save){
  const panel=dialog(spec.name+' labels'),form=el('form');
  const inputs=spec.fields.map(([name],i)=>{
    const input=field(form,name,'textarea',item.labels[i]);
    input.maxLength=512;input.rows=2;return input;
  });
  const row=el('div','row'),submit=el('button','primary','Save labels');
  submit.type='submit';row.append(submit,button('Cancel',null,close));form.append(row);panel.append(form);
  form.onsubmit=e=>{e.preventDefault();submit.disabled=true;run(async()=>{
    try{await save(inputs.map(input=>input.value.trim()));close();}finally{submit.disabled=false;}
  });};inputs[0]?.focus();
}
