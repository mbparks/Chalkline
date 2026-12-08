// Run with Node 22+ using: node --test tests/diagram.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {anchorPoint,copies,detach,indexItems,linkedChanges,nearestAnchor,resolved} from '../public/diagram.js';

const a={id:'a',kind:'rect',group:'g',x:10,y:20,w:100,h:80,z:1};
const b={id:'b',kind:'note',group:'g',x:300,y:50,w:60,h:60,z:2};
const arrow={id:'wire',kind:'arrow',x:110,y:60,w:190,h:20,z:3,points:[[0,0],[1,1]],anchors:{start:{id:'a',side:'right'},end:{id:'b',side:'left'}}};
test('moving and resizing objects updates each endpoint independently',()=>{
  const aa={...a,w:170},bb={...b,y:130},view=resolved(arrow,indexItems([aa,bb,arrow]));
  assert.deepEqual(anchorPoint(aa,'right'),{x:180,y:60});
  assert.deepEqual([view.x,view.y,view.w,view.h],[180,60,120,100]);
  assert.deepEqual(arrow.points,[[0,0],[1,1]]);
});
test('deleting a connected target freezes the surviving endpoint at its position',()=>{
  const items=[{...a,x:30},b,arrow];
  const changes=linkedChanges(items,[{key:'a',value:null}]);
  const kept=changes.find(c=>c.key==='wire').value;
  assert.equal(kept.x,130);
  assert.deepEqual(kept.anchors,{end:arrow.anchors.end});
  assert.deepEqual(detach(arrow,indexItems(items)).points,[[0,0],[1,1]]);
});
test('duplicating a connected group remaps objects and links',()=>{
  let i=0;const items=[a,b,arrow],result=copies(items,items,()=>String(++i));
  assert.equal(result[0].group,result[1].group);assert.notEqual(result[0].group,'g');
  assert.deepEqual(result[2].anchors,{start:{id:result[0].id,side:'right'},end:{id:result[1].id,side:'left'}});
  const [single]=copies(items,[arrow],()=>String(++i));
  assert.equal(single.anchors,undefined);assert.equal(single.x,132);
});
test('a locked image accepts a nearby edge connection without capturing interior strokes',()=>{
  const background={...a,kind:'image',locked:true,w:800,h:600};
  assert.equal(nearestAnchor([background],{x:200,y:200},10),null);
  assert.deepEqual(nearestAnchor([background],{x:810,y:320},10),{id:'a',side:'right'});
});

