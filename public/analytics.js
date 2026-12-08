export function fieldRole(chart,index,width){
  if(chart.optionalGroup&&width===chart.limits[0])return chart.roles[index+1];
  return chart.roles?.[index]??(chart.type==='table'||(!index&&chart.type!=='scatter')?'text':'number');
}
export function dateValue(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
  const t=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?t:NaN;
}
export function validateAnalyticRows(chart,rows){
  const type=chart.type;
  for(const row of rows){
    if(type==='gantt'&&dateValue(row[2])<dateValue(row[1]))throw Error('Finish date precedes start date.');
    if(type==='bullet'&&!(row[3]<row[6]&&row[3]<=row[4]&&row[4]<=row[5]&&row[5]<=row[6]))throw Error('Order the bullet scale and its bands from low to high.');
    if(type==='gauge'&&row[3]>=row[4])throw Error('Maximum must exceed minimum.');
    if(type==='map'&&(Math.abs(row[1])>90||Math.abs(row[2])>180))throw Error('Check the latitude and longitude.');
    if(['map','pareto','funnel','treemap'].includes(type)&&row.at(-1)<0)throw Error('Enter nonnegative values for this chart.');
  }
}
export function histogram(values,options={}){
  const lo=Math.min(...values),hi=Math.max(...values);
  let edges;
  if(options.edges?.trim()){
    edges=options.edges.split(',').map(v=>v.trim()?Number(v):NaN);
    if(edges.length<2||edges.length>65||edges.some((v,i)=>!Number.isFinite(v)||i&&v<=edges[i-1]))throw Error('Use 2–65 strictly increasing numeric bin edges.');
    if(edges[0]>lo||edges.at(-1)<hi)throw Error('Bin edges must cover every observation.');
  }else{
    const width=options.binWidth?Number(options.binWidth):((hi-lo)||1)/Math.max(1,Math.ceil(Math.sqrt(values.length)));
    const n=Math.max(1,Math.ceil((hi-lo)/width));
    if(!Number.isFinite(width)||width<=0||n>64)throw Error('Choose a positive bin width producing at most 64 bins.');
    edges=Array.from({length:n+1},(_,i)=>lo+i*width);
    edges[n]=Math.max(hi,edges[n]);
  }
  const bins=edges.slice(1).map((end,i)=>({start:edges[i],end,count:0}));
  for(const v of values){const i=bins.findIndex((b,j)=>v<b.end||j===bins.length-1);bins[i].count++;}
  return bins;
}
export function pivot(rows,mode='Sum'){
  const columns=[...new Set(rows.map(r=>r[1]))], groups=new Map();
  for(const [key,col,value] of rows){
    if(!groups.has(key))groups.set(key,new Map());
    const cells=groups.get(key);cells.set(col,(cells.get(col)||0)+(mode==='Count'?1:value));
  }
  const totals=columns.map(()=>0);
  const body=[...groups].map(([key,cells])=>{
    const vals=columns.map((c,i)=>{const v=cells.get(c)??0;totals[i]+=v;return v;});
    return [key,...vals,vals.reduce((a,b)=>a+b,0)];
  });
  return {columns,body,total:['Total',...totals,totals.reduce((a,b)=>a+b,0)]};
}
export function quantile(sorted,p){
  const i=(sorted.length-1)*p,a=Math.floor(i);return sorted[a]+(sorted[Math.ceil(i)]-sorted[a])*(i-a);
}
export function selectedValues(options={}){
  return options.selectedValues?JSON.parse(options.selectedValues):(options.selected?[options.selected]:[]);
}
export function filteredChart(item,items){
  const group=item.chartOptions?.filterGroup;
  if(!group||!item.chartData||item.symbolId==='bi-slicer')return item;
  const [header,...rows]=item.chartData;
  const filters=items.filter(o=>o.symbolId==='bi-slicer'&&o.chartOptions?.filterGroup===group&&selectedValues(o.chartOptions).length);
  if(!filters.length)return item;
  const checks=filters.map(f=>[header.indexOf(f.chartData?.[0]?.[0]),selectedValues(f.chartOptions)]).filter(([i])=>i>=0);
  if(!checks.length)return item;
  return {...item,chartData:[header,...rows.filter(r=>checks.every(([i,s])=>s.includes(String(r[i]))))]};
}
export function validateOptions(chart,options,rows){
  if(options===undefined)return;
  if(!options||typeof options!=='object'||Array.isArray(options))throw Error('Invalid chart settings.');
  const common=['filterGroup','format','unit','seriesFormats'];
  const special={slicer:['selected','selectedValues','states'],gauge:['warning','critical'],histogram:['binWidth','edges'],control:['lowerSpec','upperSpec'],tree:['branch']};
  const menus=new Map((chart.options||[]).map(([key,,values])=>[key,values]));
  for(const [key,value] of Object.entries(options)){
    if(typeof value!=='string'||value.length>(key==='selectedValues'?18000:512)||!(common.includes(key)||special[chart.type]?.includes(key)||menus.has(key)))throw Error('Invalid chart setting.');
    if(menus.has(key)&&!menus.get(key).includes(value))throw Error('Choose a listed chart option.');
    if(key==='format'&&!['Number','Currency','Percent','Units'].includes(value))throw Error('Choose a valid number format.');
    if(['lowerSpec','upperSpec'].includes(key)&&value&&!Number.isFinite(Number(value)))throw Error('Enter numeric specification limits.');
  }
  if(options.selectedValues){
    let values;try{values=JSON.parse(options.selectedValues);}catch{throw Error('Invalid filter selection.');}
    if(!Array.isArray(values)||values.length>100||values.some(v=>typeof v!=='string'||v.length>160))throw Error('Invalid filter selection.');
  }
  if(chart.type==='gauge')for(const key of ['warning','critical']){
    const n=options[key];if(n&&(Number(n)<rows[1][3]||Number(n)>rows[1][4]||!Number.isFinite(Number(n))))throw Error('Gauge thresholds must be on its scale.');
  }
  if(options.warning&&options.critical&&Number(options.warning)>Number(options.critical))throw Error('Warning threshold must precede the critical threshold.');
  if(options.lowerSpec&&options.upperSpec&&Number(options.lowerSpec)>Number(options.upperSpec))throw Error('Lower specification must be below upper specification.');
  if(chart.type==='histogram')histogram(rows.slice(1).map(r=>r[0]),options);
}
