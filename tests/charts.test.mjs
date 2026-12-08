import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readChartText,chartText,validateRows} from '../public/chart-data.js';

const charts=JSON.parse(readFileSync(new URL('../public/symbols.json',import.meta.url))).filter(s=>s.chart).map(s=>s.chart);
const spec=type=>charts.find(c=>c.type===type);
test('all dashboard examples pass validation and round-trip through the data editor',()=>{
  assert.equal(charts.length,28);
  for(const chart of charts){
    validateRows(chart,chart.example);
    assert.deepEqual(readChartText(chartText(chart.example),chart),chart.example,chart.type);
  }
});
test('spreadsheet paste keeps text, escaped quotes, commas, CRLF and missing numeric cells',()=>{
  assert.deepEqual(readChartText('Day\tIdeal\tActual\r\nMon\t8\t7\r\nTue\t4\t\r\n',spec('burndown')),[['Day','Ideal','Actual'],['Mon',8,7],['Tue',4,null]]);
  const table=[['Code','Description'],['0012','Line one, "quoted"\nline two'],['0000','a\tb']];
  assert.deepEqual(readChartText(chartText(table),spec('table')),table);
  assert.deepEqual(readChartText('Day,N\nMon,-3\nTue,0',spec('column')),[['Day','N'],['Mon',-3],['Tue',0]]);
});
test('validation reports invalid shape, type, size or missing observations',()=>{
  for(const [kind,input] of [
    ['pie','Category,Count\nA,-2'],['line','Day,A\na,infinite'],['line','Day,A\na,1,2'],['kpi','Metric,Actual\nJobs,'],
    ['scatter','X,Y\nmissing,2'],['burndown','Day,Ideal,Actual\nTue,-1,'],['table','Name,"Value\nA,B'],
    ['waterfall','Step,Change\nCosts,'],['line','Cat,Count\nx,1e13'],['line','Cat,Count\nx,'],
    ['pie','Label,Share\n'+Array.from({length:9},(_,i)=>i+',1').join('\n')]
  ])assert.throws(()=>readChartText(input,spec(kind)),kind);
  assert.doesNotThrow(()=>readChartText('Group,Value\nA,0\nB,0',spec('donut')));
});
