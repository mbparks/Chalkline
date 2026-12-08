import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {categories,installSymbols,knownAnchor,rotateSymbol,symbolPorts,validateSymbol} from '../public/symbols.js';
import {anchorPoint,copies,indexItems,linkedChanges,nearestAnchor,resolved} from '../public/diagram.js';

const catalog=JSON.parse(readFileSync(new URL('../public/symbols.json',import.meta.url)));
installSymbols(catalog);
const instance=spec=>({id:'one',kind:'symbol',symbolId:spec.id,x:10,y:20,w:spec.size[0],h:spec.size[1],labels:spec.fields.map(f=>f[1]),...(spec.chart?{chartData:spec.chart.example}:{})});
test('every palette shape has a distinct ID, renderable geometry and in-bounds connection sites',()=>{
  assert.equal(new Set(catalog.map(s=>s.id)).size,catalog.length);
  assert.deepEqual(new Set(catalog.map(s=>s.category)),new Set(categories));
  for(const spec of catalog){
    assert.ok(spec.path||spec.filled||spec.chart);
    const item=instance(spec);
    validateSymbol(item);
    assert.ok(Object.keys(spec.ports).length);
    for(const [name,coords] of Object.entries(symbolPorts(item))){
      assert.ok(knownAnchor(name));assert.ok(coords.every(c=>c>=0&&c<=1));
    }
    for(const [, , [x,y,w,h]] of spec.fields)assert.ok(w>0&&h>0&&x>=0&&y>=0&&x+w<=100&&y+h<=80);
  }
});
test('op-amp inputs stay distinct through rotation, resize, copy and disconnection',()=>{
  const op=instance(catalog.find(s=>s.id==='opamp'));
  let item=op;
  for(let turn=0;turn<4;turn++){
    const port=anchorPoint(item,'pin-minus');
    assert.deepEqual(nearestAnchor([item],port,3),{id:item.id,side:'pin-minus'});
    assert.notDeepEqual(port,anchorPoint(item,'pin-plus'));
    item=rotateSymbol(item);
  }
  assert.deepEqual(item,{...op,turns:0});
  const moved={...rotateSymbol(op),x:180,y:200,w:150,h:225};
  const end=anchorPoint(moved,'pin-minus');
  const wire={id:'w',kind:'arrow',connector:'wire',x:0,y:0,w:1,h:1,points:[[0,0],[1,1]],anchors:{end:{id:'one',side:'pin-minus'}}};
  const items=[moved,wire],view=resolved(wire,indexItems(items));
  assert.deepEqual([view.w,view.h],[end.x,end.y]);
  let count=0;const [copy,attached]=copies(items,items,()=>String(++count));
  assert.deepEqual(attached.anchors.end,{id:copy.id,side:'pin-minus'});
  const detached=linkedChanges(items,[{key:'one',value:null}]).find(c=>c.key==='w').value;
  assert.equal(detached.anchors,undefined);assert.equal(detached.w,end.x);assert.equal(detached.h,end.y);
});
test('invalid symbol IDs, compartment lists and rotations are rejected',()=>{
  const item=instance(catalog.find(s=>s.id==='uml-class'));
  for(const fields of [{symbolId:'unlisted'},{labels:['Class']},{labels:['','','x'.repeat(513)]},{turns:1.5}])
    assert.throws(()=>validateSymbol({...item,...fields}));
});
