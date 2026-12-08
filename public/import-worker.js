import {openSource,describeColumns,takeSample} from './import-source.js';

let source;
self.onmessage=async({data})=>{
  const {id,action}=data;
  try{
    let result;
    if(action==='open'){
      source=await openSource(data.name,data.bytes);
      const initial=source.names.find(name=>source.getSheet(name).last>=0)??source.names[0];
      result={names:source.names,initial};
    }else{
      const sheet=source.getSheet(data.sheet);
      if(action==='bounds')result={first:sheet.first,last:sheet.last};
      else if(action==='columns')result=describeColumns(sheet,data.header,data.start);
      else if(action==='sample')result=takeSample(sheet,data.range,data.chart);
      else throw Error('Unknown file operation.');
    }
    self.postMessage({id,result});
  }catch(e){self.postMessage({id,error:e.message||'File import failed.'});}
};
