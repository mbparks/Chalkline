import test from 'node:test';
import assert from 'node:assert/strict';
import {layersOf, validateLayers, visibleItems, writableLayer} from '../public/layers.js';

const base=layersOf({})[0];
const notes={id:'notes',name:'Markup',order:1,visible:true,locked:false};
const ink={id:'ink',layerId:'notes'}, reference={id:'drawing'};

test('legacy objects open on Base and an upper layer paints above an older or newer base object',()=>{
  assert.deepEqual(visibleItems({items:[reference]}),[reference]);
  const board={layers:[notes,base],items:[ink,reference]};
  assert.deepEqual(visibleItems(board),[reference,ink]);
  assert.equal(writableLayer(board,'notes'),true);
});

test('hidden marks stay in the document and a locked reference remains visible',()=>{
  const board={layers:[{...base,locked:true},{...notes,visible:false}],items:[ink,reference]};
  assert.deepEqual(visibleItems(board),[reference]);
  assert.equal(board.items.length,2);
  assert.equal(writableLayer(board,'base'),false);
  assert.equal(writableLayer(board,'notes'),false);
});

test('reject orphaned objects, duplicate layers, invalid visibility and missing Base',()=>{
  for(const layers of [[base],[base,base,notes],[base,{...notes,visible:0}],[notes]]){
    assert.throws(()=>validateLayers(layers,[ink]));
  }
  validateLayers([base,notes],[ink,reference]);
});
