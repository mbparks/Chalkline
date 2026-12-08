import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openSource,describeColumns,defaultMapping,takeSample,columnName} from '../public/import-source.js';
import {utils,write} from '../public/vendor/sheetjs/xlsx.mjs';

const catalog=JSON.parse(readFileSync(new URL('../public/symbols.json',import.meta.url)));
const chart=type=>catalog.find(s=>s.chart?.type===type).chart;
const utf8=s=>new TextEncoder().encode(s).buffer;

test('CSV quoting, leading zeros, offset headers, and sheet-order-independent column mapping',async()=>{
  const source=await openSource('Report.CSV',utf8('\ufeff\nID,Region,Actual,Target\r\n0003,"North, east",8,10\r\n0011,"Pins ""A""",5,\r\n'));
  const sheet=source.getSheet('CSV');
  assert.equal(sheet.first,1);assert.equal(sheet.last,3);
  const available=describeColumns(sheet,1,2);
  assert.deepEqual(defaultMapping(available,chart('line')),[0,2,3]);
  const range={header:1,start:2,count:2,columns:[0,2,3]};
  assert.deepEqual(takeSample(sheet,range,chart('line')),[['ID','Actual','Target'],['0003',8,10],['0011',5,null]]);
  assert.deepEqual(takeSample(sheet,{...range,columns:[1,2]},chart('table')),[['Region','Actual'],['North, east','8'],['Pins "A"','5']]);
});

test('semicolon and UTF-16 CSV without a header, explicit range, and chart limits',async()=>{
  const bytes=Buffer.from('\ufeffCafé;2\r\nCrème;5\r\n','utf16le');
  const source=await openSource('c.csv',bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const sheet=source.getSheet('CSV');
  const range={header:null,start:0,count:2,columns:[0,1]};
  assert.deepEqual(takeSample(sheet,range,chart('pie')),[['A','B'],['Café',2],['Crème',5]]);
  assert.throws(()=>takeSample(sheet,{...range,count:3},chart('pie')));
  assert.throws(()=>takeSample(sheet,{...range,start:1,count:1,header:1},chart('pie')));
  assert.throws(()=>takeSample(sheet,{...range,columns:[0]},chart('pie')));
  assert.equal(columnName(26),'AA');
});

test('XLSX imports visible sheets, formatted categories, underlying values and cached formulas',async()=>{
  const book=utils.book_new(),sheet=utils.aoa_to_sheet([]);
  utils.sheet_add_aoa(sheet,[['Part','Cost','Planned'],[7,12.5,15],[8,19,20]],{origin:'B3'});
  sheet.B4.z='0000';sheet.B5.z='0000';sheet.C4.z='"$"0.00';sheet.D4.f='C4+2.5';
  utils.book_append_sheet(book,sheet,'Cost');utils.book_append_sheet(book,utils.aoa_to_sheet([['private']]),'Other');
  book.Workbook={Sheets:[{Hidden:0},{Hidden:1}]};
  const bytes=write(book,{type:'array',bookType:'xlsx',bookSST:true});
  const source=await openSource('Data.XLSX',bytes);
  assert.deepEqual(source.names,['Cost']);assert.throws(()=>source.getSheet('Other'));
  const selected=source.getSheet('Cost');
  const range={header:2,start:3,count:2,columns:[1,2,3]};
  assert.deepEqual(takeSample(selected,range,chart('line')),[['Part','Cost','Planned'],['0007',12.5,15],['0008',19,20]]);
  assert.equal(takeSample(selected,range,chart('table'))[1][1],'$12.50');
});

test('unsupported files, malformed quotes and chart-incompatible samples give errors',async()=>{
  await assert.rejects(openSource('wrong.xls',utf8('a,b')));
  await assert.rejects(openSource('wrong.xlsx',utf8('plain text')));
  await assert.rejects(openSource('empty.csv',utf8('')));
  await assert.rejects(openSource('bad.csv',utf8('a,b\n"unterminated,3')));
  const source=await openSource('negative.csv',utf8('Item,N\nA,-3'));
  assert.throws(()=>takeSample(source.getSheet('CSV'),{header:0,start:1,count:1,columns:[0,1]},chart('pie')),/nonnegative/);
});
