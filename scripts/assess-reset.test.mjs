import assert from 'node:assert/strict';
import test from 'node:test';
import {assess} from './assess-reset.mjs';
const at='2026-01-10T12:00:00Z', now='2026-01-10T12:01:00Z';
const post=(text,id='a',other={})=>({author:'fixture',id,url:'https://example.org/n/'+id,at,verified:true,complete:true,text,...other});
const run=(posts,extra={})=>assess({now,plan:'personal',trustedSources:[{origin:'https://example.org',author:'fixture'}],posts,...extra});
test('issued card, no redemption and no duplicate',()=>{
 const p=post('Banked reset is online'),r=run([p]);assert.equal(r.events[0].stage,'issued');assert.deepEqual(r.accountEvents,[]);
 assert.equal(run([p],{handledKeys:[r.candidates[0].key]}).candidates.length,0);
});
test('business announcement and ambiguity do not notify a personal plan',()=>{
 const b=post('To all the ChatGPT Business teams out there. We will offer a banked reset.');
 const r=run([b]);assert.equal(r.events[0].audience,'business_only');assert.equal(r.candidates.length,0);
 for(const text of ['Done','If a banked reset is online','Banked reset is online?'])assert.equal(run([post(text)]).candidates.length,0);
});
test('verified parent is required for bare completion; unrelated authors and truncated sources do not count',()=>{
 const a=post('We will reset the usage limits tomorrow.'),b=post('Done','b',{parentId:'a',at:'2026-01-10T12:00:30Z'});
 assert.equal(run([a,b]).events.at(-1).stage,'completed');
 assert.equal(run([b]).events[0].stage,'hint');
 assert.equal(run([{...a,author:'other'},{...b,complete:false}]).events.length,0);
});
test('two account snapshots required, never mix identities; inventory and actual window are independent',()=>{
 const a={source:'native',fresh:true,profile:'fixture',observedAt:'2026-01-10T11:59:00Z',resetsAt:'2026-01-11T00:00:00Z',windowMinutes:10080,usedPercent:60,bankedCount:0};
 const b={...a,observedAt:at,bankedCount:1};
 assert.deepEqual(run([],{account:b}).accountEvents,[]);
 assert.deepEqual(run([],{previousAccount:a,account:b}).accountEvents,['本账户重置卡数量已增加']);
 assert.deepEqual(run([],{previousAccount:a,account:{...b,profile:'other'}}).accountEvents,[]);
 assert.deepEqual(run([],{previousAccount:a,account:{...b,usedPercent:2,resetsAt:'2026-01-17T12:00:00Z',bankedCount:0}}).accountEvents,['本账户周额度窗口已更新']);
});

test('offline recovery emits only the latest confirmed stage of the same case',()=>{
 const a=post('We will grant a banked reset tomorrow.'),b=post('Banked reset is online','b',{parentId:'a',at:'2026-01-10T12:00:30Z'});
 assert.deepEqual(run([a,b]).candidates.map(c=>c.label),['重置卡已发放']);
});
test('a future update conditioned on issuance cannot announce a completed grant',()=>{
  for(const text of ['We will post an update once the banked reset has been issued.',
    'Once the banked reset has been issued, we will post an update.']){
    const r=run([post(text)]);
    assert.equal(r.events[0].stage,'hint',text);
    assert.deepEqual(r.candidates,[],text);
  }
  assert.equal(run([post('We have issued a banked reset.')]).events[0].stage,'issued');
});
test('a bare completion replying to the original announcement cannot undo cancellation in either output',()=>{
  const a=post('We will grant a banked reset tomorrow.');
  const reply=(text,id,seconds)=>post(text,id,{parentId:a.id,at:'2026-01-10T12:00:'+seconds+'Z'});
  const cancelled=reply('Cancelled.','b','10');
  for(const word of ['Done','All done!','Fully propagated.']){
    const r=run([a,cancelled,reply(word,'c','20')]);
    assert.deepEqual(r.events.map(e=>e.stage),['announced','changed']);
    assert.deepEqual(r.candidates,[]);
  }
  const actual=run([a,cancelled,reply('Banked reset is online','d','30')]);
  assert.equal(actual.events.at(-1).stage,'issued');
  assert.deepEqual(actual.candidates.map(c=>c.label),['重置卡已发放']);
  const business=run([post('Banked reset is online for Business teams only.')]);
  assert.equal(business.events[0].stage,'issued');
  assert.equal(business.events[0].audience,'business_only');
  assert.deepEqual(business.candidates,[]);
});
