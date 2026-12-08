import {fieldRole} from './analytics.js';
import {parseDelimited,chartRows} from './chart-data.js';

export const maxFileBytes=10*1024*1024;
export function columnName(index){
  let name='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;
  return name;
}
function numericValue(text){
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim());
}
function decodeCSV(bytes){
  const u=new Uint8Array(bytes);
  const encoding=u[0]===255&&u[1]===254?'utf-16le':u[0]===254&&u[1]===255?'utf-16be':'utf-8';
  try{return new TextDecoder(encoding,{fatal:true}).decode(u);}
  catch{throw Error('Save the CSV as UTF-8 or UTF-16 and choose it again.');}
}
function usedBounds(visit){
  const used=new Set();let first=Infinity,last=-1;
  visit((r,c)=>{first=Math.min(first,r);last=Math.max(last,r);used.add(c);});
  return {first:last<0?0:first,last,columns:[...used].sort((a,b)=>a-b)};
}
function csvSheet(bytes){
  const rows=parseDelimited(decodeCSV(bytes),{file:true});
  const bounds=usedBounds(add=>rows.forEach((row,r)=>row.forEach((value,c)=>{if(value.trim()!=='')add(r,c);})));
  return {...bounds,cell:(r,c)=>{
    const value=rows[r]?.[c]??'';
    return {label:value,measure:value,number:numericValue(value)};
  }};
}
function excelSheet(sheet,utils){
  const bounds=usedBounds(add=>{
    for(const address of Object.keys(sheet)){
      if(address[0]==='!')continue;
      const cell=sheet[address];if(cell.v==null&&!cell.f||cell.v===''&&!cell.f)continue;
      const {r,c}=utils.decode_cell(address);add(r,c);
    }
  });
  return {...bounds,cell:(r,c)=>{
    const address=utils.encode_cell({r,c}),cell=sheet[address];
    if(!cell)return {label:'',measure:'',number:false};
    const fail=cell.t==='e'?'contains a spreadsheet error.':cell.f&&(cell.v==null||cell.t==='z')?'has a formula without a saved result. Recalculate and save the workbook.':null;
    const raw=cell.v==null?'':String(cell.v),label=String(cell.w??raw);
    const date=cell.t==='n'&&cell.z&&utils.dateFormat?.(cell.z)?utils.decodeDate(cell.v):null;
    const iso=date&&[String(date.y).padStart(4,'0'),String(date.m).padStart(2,'0'),String(date.d).padStart(2,'0')].join('-');
    return {label,date:iso,measure:cell.t==='n'?raw:label,number:cell.t==='n'||numericValue(label),fail:fail?'Cell '+address+' '+fail:null};
  }};
}
export async function openSource(name,bytes){
  if(!bytes.byteLength||bytes.byteLength>maxFileBytes)throw Error('Choose a nonempty CSV or XLSX file up to 10 MiB.');
  if(/\.csv$/i.test(name)){
    const sheet=csvSheet(bytes);return {names:['CSV'],getSheet:()=>sheet};
  }
  if(!/\.xlsx$/i.test(name))throw Error('Choose an .xlsx workbook or .csv file.');
  const signature=new Uint8Array(bytes,0,Math.min(4,bytes.byteLength));
  if(signature[0]!==80||signature[1]!==75)throw Error('Choose an unencrypted .xlsx workbook saved by a spreadsheet app.');
  const xlsx=await import('./vendor/sheetjs/xlsx.mjs');
  let book;
  try{book=xlsx.read(bytes,{type:'array',cellText:true,cellNF:true,cellFormula:true,cellHTML:false,sheetStubs:true});}
  catch{throw Error('The Excel workbook could not be read. Open it in your spreadsheet app and save a fresh .xlsx copy.');}
  const names=book.SheetNames.filter((name,i)=>!book.Workbook?.Sheets?.[i]?.Hidden&&book.Sheets[name]&&(!book.Sheets[name]['!type']||book.Sheets[name]['!type']==='sheet'));
  if(!names.length)throw Error('The workbook contains no visible worksheets.');
  const parsed=new Map();
  return {names,getSheet:name=>{
    if(!names.includes(name))throw Error('Choose a visible worksheet.');
    if(!parsed.has(name))parsed.set(name,excelSheet(book.Sheets[name],{...xlsx.utils,dateFormat:xlsx.SSF.is_date,decodeDate:v=>xlsx.SSF.parse_date_code(v,{date1904:!!book.Workbook?.WBProps?.date1904})}));
    return parsed.get(name);
  }};
}
export function describeColumns(sheet,header,start){
  return sheet.columns.map(index=>{
    const letter=columnName(index);
    const title=header===null?letter:sheet.cell(header,index).label.trim();
    let numeric=0,nonempty=0;
    for(let row=start;row<=Math.min(start+14,sheet.last);row++){
      const cell=sheet.cell(row,index);
      if(cell.label!==''){nonempty++;if(cell.number)numeric++;}
    }
    return {index,letter,title,number:nonempty>0&&numeric===nonempty};
  });
}
export function defaultMapping(columns,chart){
  const [min,max]=chart.limits;
  if(chart.roles){
    const used=new Set();
    const roles=chart.optionalGroup&&columns.length<chart.roles.length?chart.roles.slice(1):chart.roles;
    return roles.map(role=>{
      const col=columns.find(c=>!used.has(c.index)&&(role==='date'||c.number===(role==='number')))||columns.find(c=>!used.has(c.index));
      if(col)used.add(col.index);return col?.index;
    }).filter(n=>n!==undefined);
  }
  let candidates=columns;
  if(chart.type!=='table'&&columns.length){
    const numeric=columns.filter(c=>c.number);
    const first=chart.type==='scatter'?(numeric[0]??columns[0]):columns[0];
    candidates=[first,...numeric.filter(c=>c!==first)];
    for(const col of columns)if(candidates.length<min&&!candidates.includes(col))candidates.push(col);
  }
  return candidates.slice(0,max).map(c=>c.index);
}
export function takeSample(sheet,{header,start,count,columns},chart){
  const [min,max,limit]=chart.limits;
  if(sheet.last<0)throw Error('This worksheet is empty. Choose another sheet.');
  if(header!==null&&(!Number.isInteger(header)||header<0||header>sheet.last))throw Error('Choose a header row inside the worksheet, or leave it blank.');
  if(!Number.isInteger(start)||start<0||start>sheet.last||(header!==null&&start<=header))throw Error('Choose a first data row below the headings and inside the worksheet.');
  if(!Number.isInteger(count)||count<1||count>limit||start+count-1>sheet.last)throw Error('Choose 1–'+Math.min(limit,sheet.last-start+1)+' rows from this starting position.');
  if(!Array.isArray(columns)||columns.length<min||columns.length>max||columns.some(c=>!sheet.columns.includes(c)))throw Error('Choose '+(min===max?min:min+'–'+max)+' source columns for this chart.');
  const headerCells=columns.map(c=>header===null?null:sheet.cell(header,c));
  for(const cell of headerCells)if(cell?.fail)throw Error(cell.fail);
  const headings=headerCells.map((cell,i)=>cell?.label.trim()||columnName(columns[i]));
  const rows=[headings];
  for(let r=start;r<start+count;r++){
    const values=columns.map((c,j)=>{
      const cell=sheet.cell(r,c);if(cell.fail)throw Error(cell.fail);
      const role=fieldRole(chart,j,columns.length);return role==='date'?(cell.date||cell.label):role==='text'?cell.label:cell.measure;
    });
    if(values.some(v=>v.trim()!==''))rows.push(values);
  }
  if(rows.length===1)throw Error('The selected rows contain no data in these columns.');
  return chartRows(rows,chart);
}
