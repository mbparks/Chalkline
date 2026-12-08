import {fieldRole,dateValue,validateAnalyticRows} from './analytics.js';
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const numberCell=(value,where)=>{
  const text=value.trim();
  if(!text)return null;
  if(!decimal.test(text)||Math.abs(Number(text))>1e12)throw Error(where+' needs a number between −1 trillion and 1 trillion.');
  return Number(text);
};
export function validateRows(chart,rows){
  const [min,max,limit]=chart.limits;
  if(!Array.isArray(rows)||rows.length<2||rows.length>limit+1)throw Error('Use a header and 1–'+limit+' data rows.');
  const header=rows[0],width=header?.length;
  if(!Array.isArray(header)||width<min||width>max)throw Error(min===max?'Use exactly '+min+' columns.':'Use '+min+'–'+max+' columns.');
  if(!header.every(v=>typeof v==='string'&&v.trim()&&v.length<=100))throw Error('Give every column a heading of 1–100 characters.');
  let populated=false;
  for(const [index,row] of rows.slice(1).entries()){
    if(!Array.isArray(row)||row.length!==width)throw Error('Row '+(index+2)+' must have '+width+' columns.');
    row.forEach((v,j)=>{
      if(fieldRole(chart,j,width)!=='number'){
        if(fieldRole(chart,j,width)==='date'&&!Number.isFinite(dateValue(v)))throw Error('Use a valid YYYY-MM-DD date.');
        if(typeof v!=='string'||v.length>160||(chart.type!=='table'&&!v.trim()))throw Error('Check the text in row '+(index+2)+', column '+(j+1)+'.');
      }else{
        const required=(!!chart.roles||j===0||chart.type==='waterfall'||chart.type==='kpi'&&j===1||['pie','donut'].includes(chart.type));
        if(v===null&&!required)return;
        if(!Number.isFinite(v)||Math.abs(v)>1e12)throw Error('Enter a numeric value in row '+(index+2)+', column '+(j+1)+'.');
        if(['pie','donut','burndown'].includes(chart.type)&&v<0)throw Error('Use nonnegative values for this chart.');
        populated=true;
      }
    });
  }
  validateAnalyticRows(chart,rows.slice(1));
  if(!chart.roles&&chart.type!=='table'&&!populated)throw Error('Enter at least one measured value.');
  return rows;
}
// Detect tabs outside quoted cells. Quoted commas, tabs, embedded newlines and
// doubled quotes then follow the same parsing rules for both delimiters.
function delimiterOf(source,allowSemicolon){
  const counts={',':0,'\t':0,';':0};
  let quoted=false;
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(c==='"'){if(quoted&&source[i+1]==='"')i++;else quoted=!quoted;}
    else if(!quoted){
      if(c==='\n'){if(Object.values(counts).some(Boolean))break;continue;}
      if(Object.hasOwn(counts,c))counts[c]++;
    }
  }
  if(counts['\t'])return '\t';
  return allowSemicolon&&counts[';']>counts[',']?';':',';
}
export function parseDelimited(source,{file=false}={}){
  source=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const sep=delimiterOf(source,file),rows=[];let row=[],field='',quoted=false,afterQuote=false;
  function endCell(){row.push(field);field='';afterQuote=false;}
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(quoted){
      if(c!=='"')field+=c;
      else if(source[i+1]==='"'){field+='"';i++;}
      else{quoted=false;afterQuote=true;}
    }else if(c===sep){endCell();}
    else if(c==='\n'){endCell();rows.push(row);row=[];}
    else if(c==='"'&&!field&&!afterQuote)quoted=true;
    else if(c==='"'||afterQuote)throw Error('Check the quotation marks in row '+(rows.length+1)+'.');
    else field+=c;
  }
  if(quoted)throw Error('Close the quoted cell in row '+(rows.length+1)+'.');
  endCell();rows.push(row);
  while(rows.length&&rows.at(-1).length===1&&rows.at(-1)[0]==='')rows.pop();
  return rows;
}
export function readChartText(source,chart){
  if(source.length>90000)throw Error('The pasted table is too large.');
  return chartRows(parseDelimited(source),chart);
}
export function chartRows(rows,chart){
  const typed=rows.map((r,i)=>r.map((v,j)=>i===0||fieldRole(chart,j,r.length)!=='number'?v:numberCell(v,'Row '+(i+1)+', column '+(j+1))));
  return validateRows(chart,typed);
}
export function chartText(rows){
  return rows.map(row=>row.map(value=>{
    const text=String(value??'');
    return /[",\t\r\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;
  }).join(',')).join('\n');
}
