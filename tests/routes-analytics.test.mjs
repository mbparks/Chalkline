import test from 'node:test';
import assert from 'node:assert/strict';
import {vertices,routeGeometry,intersectsBox,nearestSegment,splitRoute} from '../public/routes.js';
import {indexItems,resolved,copies} from '../public/diagram.js';
import {histogram,pivot,filteredChart} from '../public/analytics.js';

const makeWire=pts=>({id:'route',kind:'arrow',connector:'wire',...routeGeometry(pts)});
test('bend stays in board coordinates when a terminal moves',()=>{
  const pts=[{x:30,y:10},{x:150,y:10},{x:150,y:-50}],wire=makeWire(pts);
  wire.anchors={end:{id:'device',side:'left'}};
  const scene=[wire,{id:'device',kind:'rect',x:210,y:20,w:80,h:40}];
  assert.deepEqual(vertices(resolved(wire,indexItems(scene))),[...pts.slice(0,2),{x:210,y:40}]);
  const copy=copies(scene,[wire],()=> 'copy')[0];assert.deepEqual(vertices(copy),[{x:52,y:32},{x:172,y:32},{x:232,y:62}]);
});
test('crossing marquee uses actual polyline segments',()=>{
  const wire=makeWire([{x:0,y:0},{x:90,y:0},{x:90,y:60}]);
  assert.ok(intersectsBox(wire,{x:75,y:25,w:20,h:10}));
  assert.equal(intersectsBox(wire,{x:45,y:25,w:20,h:10}),false);
});
test('split at a segment preserves both original terminal IDs and surrounding bends',()=>{
  const wire=makeWire([{x:0,y:0},{x:90,y:0},{x:90,y:60}]);wire.anchors={start:{id:'a',side:'right'},end:{id:'b',side:'left'}};
  const j={id:'junction'},[a,b]=splitRoute(wire,nearestSegment(wire,{x:89,y:30}),j,()=> 'second');
  assert.deepEqual(a.anchors.start,wire.anchors.start);assert.deepEqual(b.anchors.end,wire.anchors.end);
  assert.deepEqual(a.anchors.end,b.anchors.start);assert.deepEqual(vertices(a).at(-1),{x:90,y:30});assert.equal(a.points.length,3);
});
test('explicit histogram upper boundary, long-form sum and count',()=>{
  assert.deepEqual(histogram([0,1,2,3,4],{edges:'0,2,4'}).map(b=>b.count),[2,3]);
  const facts=[['East','Pumps',10],['East','Pumps',5],['East','Valves',7],['West','Pumps',8]];
  assert.deepEqual(pivot(facts).body,[['East',15,7,22],['West',8,0,8]]);assert.equal(pivot(facts).total.at(-1),30);
  assert.equal(pivot(facts,'Count').total.at(-1),4);
});
test('linked slicer uses exact group and column name and preserves original imported rows',()=>{
  const o={chartOptions:{filterGroup:'Review'},chartData:[['Region','Units'],['East',2],['West',8]]};
  const f={symbolId:'bi-slicer',chartOptions:{filterGroup:'Review',selected:'West'},chartData:[['Region'],['West']]};
  assert.deepEqual(filteredChart(o,[f]).chartData,[o.chartData[0],['West',8]]);assert.equal(o.chartData.length,3);
  assert.equal(filteredChart(o,[{...f,chartOptions:{...f.chartOptions,filterGroup:'Else'}}]),o);
});
