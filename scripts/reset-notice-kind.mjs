// Only an unqualified assertion in the complete author's own text confirms publication.
export function isPublishedResetCard(text) {
  return /^(?:the\s+)?(?:banked\s+resets?|reset\s+(?:cards?|credits?))\s+(?:is|are)\s+(?:now\s+)?(?:online|live|available)(?:\s+now)?(?:\s+for\s+(?:everyone(?:\s+on\s+Go,?\s+Plus,?\s+Pro,?\s+and\s+Business)?|(?:ChatGPT\s+)?Business\s+(?:teams|users)(?:\s+only)?))?[.!！\s]*$/i.test(String(text || '').trim());
}

export function resetNoticeKind(signal) {
  const body=String(signal?.body || signal?.title || '');
  const parent=signal?.parent?.body || '';
  const credit=['pre_credit','credit_granted'].includes(signal?.category) ||
    /\bbanked\s+resets?\b|\breset\s+(?:cards?|credits?)\b/i.test(body);
  const audience=text=>{
    if (/\b(?:for everyone on|available to|for)\s+(?:ChatGPT\s+)?Go,?\s+Plus,?\s+Pro,?\s+and\s+Business\b/i.test(text)) return 'multi_plan';
    if (/^\s*to all (?:the )?(?:ChatGPT )?Business teams\b|\b(?:only for (?:ChatGPT )?Business|for (?:ChatGPT )?Business (?:teams|users)(?: only)?[.!]?$)/i.test(text)) return 'business_only';
    return null;
  };
  return {kind:credit?'banked_credit':signal?.category && !['pending_review','reset_hint'].includes(signal.category)?'direct_reset':'unconfirmed',
    audience:audience(body) || (!signal?.association && audience(parent)) || 'unspecified'};
}
