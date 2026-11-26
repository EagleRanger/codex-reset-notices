// Local, dependency-free classification. All source and delivery adapters belong to the caller.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {isPublishedResetCard,resetNoticeKind} from './reset-notice-kind.mjs';

function sourceOk(post, allow, now) {
  try {
    const url=new URL(post.url);
    return post.verified===true && post.complete===true && typeof post.id==='string' && post.id.length>0 &&
      typeof post.text==='string' && post.text.length>0 && post.text.length<=20000 &&
      url.protocol==='https:' && !url.username && !url.password &&
      allow.some(a=>a.origin===url.origin && a.author===post.author) &&
      Number.isFinite(Date.parse(post.at)) && Date.parse(post.at)<=now;
  } catch { return false; }
}
const bareCompletion = /^(?:done|fully propagated|all done)[.!\s]*$/i;

// Only main clauses can establish issuance. "Once issued, we will post"
// and "we will post once issued" describe the same future condition.
function creditAssertions(text) {
  return text.split(/[.!;\n]+/).map(sentence=>sentence
    .replace(/^\s*(?:once|when|after|until|as soon as)\b[^,]*(?:,|$)/i,'')
    .split(/\b(?:once|when|after|until|as soon as)\b/i)[0].trim())
    .filter(clause=>resetNoticeKind({body:clause}).kind==='banked_credit');
}

function kindOf(post,parent) {
  const text=post.text.trim();
  const pending={kind:'unconfirmed',stage:'hint'};
  if(post.revoked===true || /\b(?:cancelled|canceled|postponed|not happening)\b/i.test(text))return {kind:'unconfirmed',stage:'changed'};
  if(/[?"“”]|\b(?:if|maybe|rumou?r|hypothetical|not|might|could)\b/i.test(text))return pending;
  if(isPublishedResetCard(text))return {kind:'banked_credit',stage:'issued'};
  if(resetNoticeKind({body:text}).kind==='banked_credit') {
    const clauses=creditAssertions(text);
    if(clauses.some(c=>/\b(?:have (?:added|granted|issued)|has been (?:issued|granted)|credits? (?:are|is) now available)\b/i.test(c)))
      return {kind:'banked_credit',stage:'issued'};
    if(clauses.some(c=>/\b(?:activated|rolling out)\b/i.test(c)))return {kind:'banked_credit',stage:'rollout'};
    if(clauses.some(c=>/\b(?:will|adding|offering|we['’]ll)\b/i.test(c)))return {kind:'banked_credit',stage:'announced'};
    return pending;
  }
  if(parent && bareCompletion.test(text) && ['announced','rollout'].includes(parent.stage))
    return {kind:parent.kind,stage:parent.kind==='banked_credit'?'issued':'completed'};
  if (/\b(?:usage limits?|weekly quota|weekly limits?)\b/i.test(text) && /\b(?:have been reset|has been reset|we have reset)\b/i.test(text))return {kind:'direct_reset',stage:'completed'};
  if (/\breset(?:ting)?\b/i.test(text) && /\b(?:we will|we.ll|scheduled|tomorrow)\b/i.test(text))return {kind:'direct_reset',stage:'announced'};
  return pending;
}
const label={
  'banked_credit:issued':'重置卡已发放','banked_credit:rollout':'重置卡陆续发放','banked_credit:announced':'重置卡预告',
  'direct_reset:announced':'直接重置预告','direct_reset:completed':'直接重置完成公告',
  'unconfirmed:hint':'疑似重置 · 待核验','unconfirmed:changed':'预告变更 · 待核验'
};
export function assess(input) {
  const now=input.now==null?Date.now():Date.parse(input.now);
  if(!Number.isFinite(now)||!Array.isArray(input.trustedSources)||!Array.isArray(input.posts))throw Error('Expected trustedSources, posts and a valid observation time');
  const accepted=new Map(), lifecycle=new Map(), events=[], candidates=[], seen=new Set(input.handledKeys||[]);
  for(const p of [...input.posts].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))){
    if(!sourceOk(p,input.trustedSources,now))continue;
    const origin=new URL(p.url).origin;
    const key=id=>JSON.stringify([origin,p.author,id]);
    const parent=accepted.get(key(p.parentId));
    const group=key(parent?.root??p.id);
    const prior=lifecycle.get(group);
    if(parent && prior?.stage==='changed' && bareCompletion.test(p.text.trim()) && p.revoked!==true){
      // Keep the reply chain addressable, while leaving the cancellation
      // authoritative for both visible events and notification candidates.
      accepted.set(key(p.id),prior);
      continue;
    }
    const current=kindOf(p,parent), audience=resetNoticeKind({body:p.text}).audience;
    const e={...current,audience:audience==='unspecified' && parent?parent.audience:audience,id:p.id,
      root:parent?.root??p.id,url:p.url,at:p.at,label:label[current.kind+':'+current.stage]};
    if(e.audience==='business_only')e.label='Business 专属 · '+e.label;
    accepted.set(key(p.id),e);events.push(e);
    if(e.stage==='changed'){lifecycle.set(group,e);continue;}
    if(e.stage==='hint')continue;
    if(!prior || !['issued','completed'].includes(prior.stage) || ['issued','completed'].includes(e.stage))lifecycle.set(group,e);
  }
  for(const [group,e] of lifecycle){
    const [origin,author]=JSON.parse(group);
    const receipt=JSON.stringify([origin,author,e.root,e.kind,e.stage,e.audience]);
    if(!seen.has(receipt) && !['hint','changed'].includes(e.stage) && !(e.audience==='business_only'&&input.plan!=='business')){
      candidates.push({key:receipt,label:e.label,url:e.url});seen.add(receipt);
    }
  }
  const old=input.previousAccount,cur=input.account,accountEvents=[];
  const good=s=>s?.source==='native' && s.fresh===true && typeof s.profile==='string' && s.profile.length>0 &&
    s.windowMinutes===10080 && Number.isFinite(s.usedPercent) && s.usedPercent>=0 && s.usedPercent<=100 &&
    Number.isFinite(Date.parse(s.observedAt)) && Date.parse(s.observedAt)<=now && Date.parse(s.resetsAt)>Date.parse(s.observedAt);
  if(good(old)&&good(cur)&&cur.profile===old.profile&&Date.parse(cur.observedAt)>Date.parse(old.observedAt)&&now-Date.parse(cur.observedAt)<=120000){
    if(Number.isInteger(old.bankedCount)&&Number.isInteger(cur.bankedCount)&&old.bankedCount>=0&&cur.bankedCount>old.bankedCount)accountEvents.push('本账户重置卡数量已增加');
    if(Date.parse(cur.resetsAt)>Date.parse(old.resetsAt)&&cur.usedPercent<old.usedPercent)accountEvents.push('本账户周额度窗口已更新');
  }
  return {events,candidates,accountEvents};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  try{console.log(JSON.stringify(assess(JSON.parse(readFileSync(process.argv[2] || 0,'utf8'))),null,2));}
  catch(err){console.error('重置提醒输入无效：'+err.message);process.exitCode=1;}
}

