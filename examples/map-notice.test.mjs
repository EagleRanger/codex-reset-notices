import test from 'node:test';
import assert from 'node:assert/strict';
import {mapNotice} from './map-notice.mjs';
test('synthetic only',()=>{
 const item={key:'synthetic-stage-1',label:'演示',url:'https://example.org/status'};
 const mock=mapNotice(item,'demo','dummy');
 assert.equal(mock.id,item.key);
 assert.deepEqual(Object.keys(mock),['id','message','recipient','serial']);
 assert.throws(()=>mapNotice(item,'','dummy'));
 assert.throws(()=>mapNotice({...item,url:'file:///fake'},'demo','dummy'));
});
