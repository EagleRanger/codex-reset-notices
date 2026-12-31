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
// The question is a known sign-off, not a question about the reset itself.
// An isolated percentage (or a reply about a card) is never sufficient.
const fullReset = /^back to 100\s*%[.!]+(?:\s+what will you do this weekend\?)?(?:\s+https:\/\/t\.co\/\w+)?$/i;
const quotaSubject = /\b(?:(?:codex|weekly|usage) limits?|weekly quota)\b|(?:^|[.!]\s+)reset landing tomorrow\b/i;
function linkedCompletion(post, link) {
  if (!link || post.revoked===true || post.id===link.event.id ||
      !['announced','rollout'].includes(link.event.stage)) return false;
  const age=Date.parse(post.at)-Date.parse(link.event.at);
  if (age<0 || age>72*3600000) return false;
  const text=post.text.trim();
  return bareCompletion.test(text) ||
    (link.event.kind==='direct_reset' && quotaSubject.test(link.post.text.trim()) && fullReset.test(text));
}

// Only main clauses can establish issuance. "Once issued, we will post"
// and "we will post once issued" describe the same future condition.
function creditAssertions(text) {
  return text.split(/[.!;\n]+/).map(sentence=>sentence
    .replace(/^\s*(?:once|when|after|until|as soon as)\b[^,]*(?:,|$)/i,'')
    .split(/\b(?:once|when|after|until|as soon as)\b/i)[0].trim())
    .filter(clause=>resetNoticeKind({body:clause}).kind==='banked_credit');
}

function kindOf(post) {
  const text=post.text.trim();
  const pending={kind:'unconfirmed',stage:'hint'};
  if(post.revoked===true || /\b(?:cancelled|canceled|postponed|not happening)\b/i.test(text))return {kind:'unconfirmed',stage:'changed'};
  if(/\b(?:just kidding|only joking|reportedly)\b/i.test(text))return pending;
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
  const cooldown=input.cooldownUntilByKey??{};
  if(typeof cooldown!=='object'||Array.isArray(cooldown))throw Error('Expected cooldownUntilByKey to be a mapping');
  const historical=new Set(), conflictingCopies=new Set();
  for(const p of [...input.posts].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))){
    if(!sourceOk(p,input.trustedSources,now))continue;
    const origin=new URL(p.url).origin;
    const key=id=>JSON.stringify([origin,p.author,id]);
    const id=key(p.id), previous=accepted.get(id)?.post;
    if(p.historical===true)historical.add(id);
    if(previous && (previous.at!==p.at || previous.text!==p.text || previous.parentId!==p.parentId || previous.url!==p.url))
      conflictingCopies.add(id);
    // The same verified post may arrive through both the timeline and a reply scan.
    // Keep actual corrections, but never resurrect a revoked ID from a stale copy.
    if(previous && (previous.revoked===true ||
       (p.revoked!==true && previous.at===p.at && previous.parentId===p.parentId && previous.text===p.text)))continue;
    const link=accepted.get(key(p.parentId)), parent=link?.event;
    // An author can announce another round while replying to the previous one.
    // Keep audience inheritance, but never inherit completion or its send key.
    const again=/^(?:@\w+\s+)*(?:we(?: will|['’]ll) reset again tomorrow|tomorrow,? we (?:will )?reset again)(?:\s+(?:by|before|at|around)\s+(?:EOD|(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)?|noon)\s+(?:PST|PDT|PT|UTC|GMT)))?[.!]*$/i.test(p.text.trim()) && p.revoked!==true;
    const root=again?p.id:(parent?.root??p.id);
    const group=key(root);
    const prior=lifecycle.get(group);
    const linked=linkedCompletion(p,link);
    if(linked && prior?.stage==='changed'){
      // Keep the reply chain addressable, while leaving the cancellation
      // authoritative for both visible events and notification candidates.
      accepted.set(id,{post:p,event:prior});
      continue;
    }
    const current=again?{kind:'direct_reset',stage:'announced'}:linked ? {kind:parent.kind,stage:parent.kind==='banked_credit'?'issued':'completed'} : kindOf(p);
    const audience=resetNoticeKind({body:p.text}).audience;
    const e={...current,audience:audience==='unspecified' && parent?parent.audience:audience,id:p.id,
      root,url:p.url,at:p.at,label:label[current.kind+':'+current.stage]};
    if(again){
      e.relativeDay='tomorrow';
      e.label=/\b(?:by|before|at|around)\b/i.test(p.text)?'下轮重置预告 · 具体时间见原帖':'下轮已预告 · 原文「明天」，时间未定';
    }
    if(e.audience==='business_only')e.label='Business 专属 · '+e.label;
    accepted.set(id,{post:p,event:e});events.push(e);
    if(e.stage==='changed'){lifecycle.set(group,e);continue;}
    if(e.stage==='hint')continue;
    if(!prior || !['issued','completed'].includes(prior.stage) || ['issued','completed'].includes(e.stage))lifecycle.set(group,e);
  }
  // Suppress only a redundant day-only candidate, not its original event or
  // ID. Independent portable CLI has no dependency on the desktop renderer.
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
  const firmDays=new Map(),shortDays=new Map();
  for(const [group,e] of lifecycle){
    if(e.kind!=='direct_reset'||e.stage!=='announced'||e.audience==='business_only')continue;
    const [origin,author]=JSON.parse(group),p=accepted.get(JSON.stringify([origin,author,e.id]))?.post;
    if(conflictingCopies.has(JSON.stringify([origin,author,e.id])) || origin!=='https://x.com'||author!=='thsottiaux'||!p||p.parentId||!/^\d{18,20}$/.test(e.id)||
       e.url!=='https://x.com/thsottiaux/status/'+e.id||Math.abs(Number((BigInt(e.id)>>22n)+1288834974657n)-Date.parse(e.at))>=1000)continue;
    const day=JSON.stringify([origin,author,e.audience,date.format(Date.parse(e.at))]);
    const text=p.text.trim();
    if(/^(?:@\w+\s+)*tomorrow\s*=\s*reset[.!]*$/i.test(text))shortDays.set(group,day);
    else if(/^(?:@\w+\s+)*(?:we(?: will|['’]ll) reset(?: again)? tomorrow|tomorrow,? we (?:will )?reset(?: again)?)[.!]*$/i.test(text)||
        /\bat the time of announcing the last reset of the year,\s*I had already scheduled another one\.\s*See you tomorrow[.!]*$/i.test(text)){
      if(!firmDays.has(day))firmDays.set(day,[]);firmDays.get(day).push(Date.parse(e.at));
    }
  }
  for(const [group,e] of lifecycle){
    const [origin,author]=JSON.parse(group);
    const day=shortDays.get(group);
    if(day&&firmDays.get(day)?.filter(at=>at<Date.parse(e.at)).length===1)continue;
    if(e.stage==='changed'||(e.audience==='business_only'&&input.plan!=='business')||
       historical.has(JSON.stringify([origin,author,e.id])))continue;
    const keyFor=stage=>JSON.stringify([origin,author,e.root,e.kind,stage,e.audience]);
    const receipt=keyFor(e.stage);
    // Partial refreshes must not replay an older stage after its successor.
    const stages=e.kind==='banked_credit'?['announced','rollout','issued']:['announced','completed'];
    const newer=stages.slice(stages.indexOf(e.stage)+1).map(keyFor);
    if(seen.has(receipt)||newer.some(key=>seen.has(key)||Object.hasOwn(cooldown,key)))continue;
    // The caller owns the clock and delivery state. Re-evaluate the current
    // stage before applying any delay, never replay a previously cached message.
    if(Object.hasOwn(cooldown,receipt)){
      const until=cooldown[receipt];
      if(typeof until!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/i.test(until)||!(Date.parse(until)<=now))continue;
    }
    candidates.push({key:receipt,label:e.label,url:e.url});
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

