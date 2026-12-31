import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {assess} from './assess-reset.mjs';
const f=JSON.parse(await readFile(new URL('../examples/reset-1231-public.json',import.meta.url),'utf8'));
const source={origin:'https://x.com',author:'thsottiaux'}, now='2026-12-31T06:20:16Z';
const post=s=>({id:s.eventId.slice(5),url:s.url,at:s.publishedAt,text:s.body,author:'thsottiaux',verified:true,complete:true});
const firm=post(f.signals.find(s=>s.eventId==='tibo:2138488687654748540')),hint=post(f.signals.find(s=>s.eventId==='tibo:2138509638547222619'));
const run=(posts,extra={})=>assess({now,trustedSources:[source],posts,plan:'pro',...extra});
const make=(at,text,extra={})=>{const id=String((BigInt(Date.parse(at))-1288834974657n)<<22n);return {id,url:source.origin+'/'+source.author+'/status/'+id,at,text,author:source.author,verified:true,complete:true,...extra};};
test('same actual source posts remain distinct events but produce a single portable candidate',()=>{
  const result=run([hint,firm]);assert.equal(result.events.length,2);assert.deepEqual(result.events.map(s=>s.root),[firm.id,hint.id]);
  assert.equal(result.candidates.length,1);assert.equal(result.candidates[0].url,firm.url);
  assert.equal(run([hint,{...firm,historical:true}]).candidates.length,0);
  assert.equal(run([hint,firm],{handledKeys:[result.candidates[0].key]}).candidates.length,0);
  assert.equal(run([hint,firm],{cooldownUntilByKey:{[result.candidates[0].key]:'2026-12-31T07:00:00Z'}}).candidates.length,0);
  assert.equal(run([hint,firm],{cooldownUntilByKey:{[result.candidates[0].key]:'2026-12-31T06:00:00Z'}}).candidates.length,1);
  assert.equal(run([hint]).candidates.length,1,'missing stronger source is no proof');
});
test('new time, scope, cross-Pacific day, multiple independent priors, explicit parent and foreign source remain distinct',()=>{
  for(const text of ['Tomorrow = Reset by 4pm PST','Tomorrow = Reset for Go, Plus, Pro and Business','Tomorrow = Reset again'])
    assert.equal(run([firm,{...hint,text}]).candidates.length,2,text);
  assert.equal(run([firm,{...hint,parentId:'unknown'}]).candidates.length,2);
  const prior=make('2026-12-31T07:59:00Z','We will reset again tomorrow'),later=make('2026-12-31T08:01:00Z','Tomorrow = Reset');
  assert.equal(run([prior,later],{now:'2026-12-31T08:02:00Z'}).candidates.length,2);
  assert.equal(run([firm,hint,make('2026-12-31T04:55:00Z','We will reset again tomorrow')]).candidates.length,3);
  assert.equal(run([firm,{...hint,text:'Tomorrow = Reset for Business teams'}]).events.length,2);
  assert.equal(run([firm,{...hint,author:'other'}]).candidates.length,1);
  const card=make('2026-12-31T05:40:00Z','Reset cards are online'),done=make('2026-12-31T05:41:00Z','Weekly usage limits have been reset.');
  assert.equal(run([firm,hint,card,done]).candidates.length,3);
});
test('real public mirror content without a reset assertion cannot become a completion',()=>{
 const m=f.mirrorFalseLabel;
 // Deliberately feed a structurally verified synthetic object to test text policy.
 const r=run([firm,{id:m.id,url:source.origin+'/'+source.author+'/status/'+m.id,at:m.publishedAt,text:m.mirrorBody,author:source.author,verified:true,complete:true}]);
 assert.equal(r.events.find(e=>e.id===m.id).stage,'hint');assert.equal(r.candidates.length,1);
});
