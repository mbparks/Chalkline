// SVG paint properties are stored independently so changing a fill never fades its border.
const hex=/^#[0-9a-f]{6}$/i;
const shapeKinds=new Set(['rect','ellipse','symbol','note']);
const inkKinds=new Set(['stroke','marker','rect','ellipse']);

export const brushKind=kind=>kind==='stroke'||kind==='marker';
export const supportsFill=o=>shapeKinds.has(o.kind)||o.kind==='arrow'&&['aggregation','composition','generalization','realization','call','balloon'].includes(o.connector);
export const inkOpacity=o=>o.strokeOpacity??(o.kind==='marker'?.43:1);

export function validatePaint(o){
  if(o.fillColor!==undefined&&(!supportsFill(o)||typeof o.fillColor!=='string'||!(o.fillColor==='none'||hex.test(o.fillColor))))throw Error('Invalid fill color.');
  if(o.fillOpacity!==undefined&&(!supportsFill(o)||!Number.isFinite(o.fillOpacity)||o.fillOpacity<0||o.fillOpacity>1))throw Error('Invalid fill opacity.');
  if(o.strokeOpacity!==undefined&&(!inkKinds.has(o.kind)||!Number.isFinite(o.strokeOpacity)||o.strokeOpacity<0||o.strokeOpacity>1))throw Error('Invalid ink opacity.');
  if(o.outlineColor!==undefined&&(!['note','symbol'].includes(o.kind)||typeof o.outlineColor!=='string'||!hex.test(o.outlineColor)))throw Error('Invalid outline color.');
}

export function fillPaint(o,fallback='none'){
  return {fill:o.fillColor??fallback,'fill-opacity':o.fillOpacity??1};
}

export function withPaint(item,patch){
  const result={...item};
  for(const [key,value] of Object.entries(patch)){
    if(value===undefined)delete result[key];else result[key]=value;
  }
  return result;
}

// The isolated closed subpaths can be painted without implicitly closing leads or dividers.
export function symbolBody(spec){
  if(spec.fillBody==='solid')return spec.filled;
  if(spec.fillBody)return spec.fillBody;
  return (spec.path||'').match(/M[^MmZz]*[Zz]/g)?.join(' ')||'';
}
