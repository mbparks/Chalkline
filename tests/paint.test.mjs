import test from 'node:test';
import assert from 'node:assert/strict';
import {fillPaint,inkOpacity,symbolBody,validatePaint,withPaint} from '../public/paint.js';

test('legacy pen, marker and shape defaults remain distinct',()=>{
  assert.equal(inkOpacity({kind:'stroke'}),1);
  assert.equal(inkOpacity({kind:'marker'}),.43);
  assert.deepEqual(fillPaint({kind:'rect'}),{fill:'none','fill-opacity':1});
  assert.deepEqual(fillPaint({kind:'symbol'},'#fff'),{fill:'#fff','fill-opacity':1});
});
test('zero opacity and a removed fill are distinct from an omitted style',()=>{
  const o={kind:'rect',color:'#334455',fillColor:'#f0aa22',fillOpacity:.4};
  const clear=withPaint(o,{fillColor:'none',fillOpacity:0});
  assert.deepEqual(fillPaint(clear),{fill:'none','fill-opacity':0});
  assert.equal(clear.color,o.color);
  assert.equal(inkOpacity({kind:'marker',strokeOpacity:0}),0);
  assert.equal(Object.hasOwn(withPaint(clear,{fillColor:undefined}),'fillColor'),false);
  assert.equal(o.fillOpacity,.4);
});
test('body paint excludes open subpaths and symbol compartments',()=>{
  assert.equal(symbolBody({path:'M0 40H24M24 31H76V49H24ZM76 40H100'}),'M24 31H76V49H24Z');
  assert.equal(symbolBody({path:'M0 40H50M50 40L70 20'}),'');
  assert.equal(symbolBody({fillBody:'solid',filled:'M4 34H96V46H4Z'}),'M4 34H96V46H4Z');
});
test('board import checks paint types and bounds, including fully transparent ink',()=>{
  for(const o of [{kind:'rect',fillColor:'#f0aa22',fillOpacity:0},{kind:'marker',strokeOpacity:0},{kind:'symbol',fillColor:'none'},
    {kind:'arrow',connector:'call',fillColor:'#ffeedd'}])assert.doesNotThrow(()=>validatePaint(o));
  for(const o of [{kind:'rect',fillColor:'red'},{kind:'rect',fillOpacity:1.1},{kind:'stroke',strokeOpacity:'0.25'},
    {kind:'symbol',fillOpacity:null},{kind:'image',fillColor:'#ffffff'},{kind:'arrow',connector:'wire',fillOpacity:.4}])assert.throws(()=>validatePaint(o));
});
